const { redisClient } = require('../config/redis');
const { CAMPAIGN_CONFIG } = require('../config/pricing');
const { poolSegment, normalizeAgencyId } = require('../utils/tenancy');
const callTrace = require('./callTraceService');
const POOL_SCAN_LIMIT = 50;
const PRESENCE_FRESHNESS_MS = 120 * 1000;
const WRAPUP_MAX_AGE_MS = 10 * 60 * 1000;  // 10 min — WRAP_UP must not last longer
const RINGING_MAX_AGE_MS = 20 * 1000;       // dial timeout (20s) + buffer — stale RINGING cleanup
const PENDING_CALL_TTL_SEC = 35;
const VOICE_READY_KEY_PREFIX = 'agent:voice_ready:';
// Mobile agents receive calls by push (CallKit / FCM), so their socket dies whenever the
// phone locks. Members of this sorted set (score = expiry in epoch ms) are kept present
// by the server-side keeper instead of by socket heartbeats.
const PUSH_PRESENCE_KEY = 'agents:push_presence';
const PUSH_PRESENCE_DEFAULT_SECONDS = 4 * 60 * 60;
const PUSH_PRESENCE_MIN_SECONDS = 5 * 60;
const PUSH_PRESENCE_LIMIT_SECONDS = 12 * 60 * 60;

function pushPresenceMaxSeconds() {
   const raw = Number(process.env.MOBILE_PUSH_PRESENCE_MAX_SECONDS);
   if (!Number.isFinite(raw) || raw <= 0) return PUSH_PRESENCE_DEFAULT_SECONDS;
   return Math.min(PUSH_PRESENCE_LIMIT_SECONDS, Math.max(PUSH_PRESENCE_MIN_SECONDS, Math.floor(raw)));
}

/**
 * AgentManager — Per-Campaign Sorted Set Routing
 *
 * Architecture:
 *   pool:{campaignId}          → Redis Sorted Set  (score = lastCallAt ms; 0 = never had a call)
 *                                 ZRANGE 0 19 returns the 20 agents who waited longest (LRU)
 *   agents:ringing             → Redis Set          (locked agents currently ringing)
 *   agents:busy                → Redis Set          (agents on an active call)
 *   agent:{id}                 → Redis Hash         (campaignId, licensedStates, status, etc.)
 *   agent:heartbeat:{id}       → Redis String / TTL (60s; absence = ghost agent → evict)
 *   activecall:{id}            → Redis Hash         (live call metadata for status callbacks)
 *
 * Routing complexity:
 *   Old design: O(N×2) Redis calls for N total available agents
 *   New design: O(K×2) where K = candidates checked (capped at 20), regardless of total pool size
 *   → 1000 agents = max ~41 Redis calls per routing request (vs 2001 before)
 *
 * Atomic lock:
 *   ZREM returns 1 if the member was present and removed, 0 if already gone.
 *   Only one concurrent routing request can receive a return value of 1 for a given agent.
 *   No double-routing is possible.
 */
class AgentManager {
   constructor() {
      this.routingDiagnostics = {
         totalRequests: 0,
         locksWon: 0,
         raceLost: 0,
         rejectedNoHeartbeat: 0,
         rejectedMissingAgentData: 0,
         rejectedSessionMismatch: 0,
         rejectedWrongStatus: 0,
         rejectedStaleLastSeen: 0,
         ghostEvicted: 0,
         lastCandidates: 0,
         lastEligible: 0,
         updatedAt: new Date().toISOString(),
      };
   }

   // ─── Key helpers ──────────────────────────────────────────────────────────
   poolKey(campaignId, agencyId = null) {
      return `pool:${poolSegment(agencyId)}:${campaignId}`;
   }

   poolKeyForAgentData(data) {
      if (!data?.campaignId) return null;
      return this.poolKey(data.campaignId, data.agencyId ?? null);
   }

   // ─── Silent Pause Helpers ────────────────────────────────────────────────
   async isAgentPaused(agentId) {
      const val = await redisClient.get(`agent:paused:${agentId}`);
      return val === 'true';
   }

   async getPausedAgents() {
      // Upstash disables KEYS when the keyspace is large — use SCAN instead.
      // Prefer SCAN (promise) over scanIterator: the shared redisClient proxy only
      // supports callable command methods, not async iterators.
      // node-redis v5 requires cursor as string | Buffer (not a number).
      const ids = [];
      let cursor = '0';
      do {
         const reply = await redisClient.scan(cursor, {
            MATCH: 'agent:paused:*',
            COUNT: 100,
         });
         const nextCursor = String(reply?.cursor ?? reply?.[0] ?? '0');
         const keys = reply?.keys ?? reply?.[1] ?? [];
         for (const key of keys) {
            const id = String(key || '').split(':').pop();
            if (id) ids.push(id);
         }
         cursor = nextCursor;
      } while (cursor !== '0');
      return ids;
   }

   async setAgentPaused(agentId, paused) {
      if (paused) {
         await redisClient.set(`agent:paused:${agentId}`, 'true');
         // Yank from pool immediately
         const dataStr = await redisClient.hGet('agents:data', agentId);
         if (dataStr) {
            const data = JSON.parse(dataStr);
            await redisClient.zRem(this.poolKeyForAgentData(data) || this.poolKey(data.campaignId, data.agencyId), agentId);
         }
      } else {
         await redisClient.del(`agent:paused:${agentId}`);
         // Put them back in the pool immediately if they are still online and available
         const dataStr = await redisClient.hGet('agents:data', agentId);
         if (dataStr) {
            const data = JSON.parse(dataStr);
            if (data.campaignId && data.status === 'AVAILABLE') {
               await redisClient.zAdd(this.poolKeyForAgentData(data) || this.poolKey(data.campaignId, data.agencyId), { score: Date.now(), value: agentId });
            }
         }
      }
   }

   agentMatchesAgencyFilter(agentAgencyId, filterAgencyId) {
      const agentSeg = poolSegment(agentAgencyId);
      const filterSeg = poolSegment(filterAgencyId);
      return agentSeg === filterSeg;
   }

   markDiagnostic(field, delta = 1) {
      this.routingDiagnostics[field] = Number(this.routingDiagnostics[field] || 0) + delta;
      this.routingDiagnostics.updatedAt = new Date().toISOString();
   }

   getRoutingDiagnostics() {
      return {
         ...this.routingDiagnostics,
      };
   }

   isFreshLastSeen(rawLastSeenAt) {
      const lastSeenAt = Number(rawLastSeenAt || 0);
      if (!Number.isFinite(lastSeenAt) || lastSeenAt <= 0) return false;
      return Date.now() - lastSeenAt <= PRESENCE_FRESHNESS_MS;
   }

   voiceReadyKey(agentId) {
      return `${VOICE_READY_KEY_PREFIX}${agentId}`;
   }

   async setVoiceReady(agentId, sessionId, ttlSec = 120) {
      if (!agentId) return;
      await redisClient.setEx(
         this.voiceReadyKey(agentId),
         ttlSec,
         String(sessionId || 'ready'),
      );
   }

   async clearVoiceReady(agentId) {
      if (!agentId) return;
      await redisClient.del(this.voiceReadyKey(agentId));
   }

   async hasVoiceReady(agentId) {
      if (!agentId) return false;
      return Boolean(await redisClient.get(this.voiceReadyKey(agentId)));
   }

   // ─── Push presence (mobile app) ───────────────────────────────────────────
   /**
    * Marks a registered agent as push-reachable until the expiry. Returns the expiry
    * (epoch ms), or null when the agent is not registered under that session.
    */
   async enablePushPresence(agentId, sessionId = null) {
      if (!agentId) return null;
      const data = await this.getAgentState(agentId);
      if (!data) return null;
      if (sessionId && data.sessionId && String(data.sessionId) !== String(sessionId)) return null;
      const expiresAt = Date.now() + pushPresenceMaxSeconds() * 1000;
      await redisClient.zAdd(PUSH_PRESENCE_KEY, { score: expiresAt, value: agentId });
      return expiresAt;
   }

   async clearPushPresence(agentId) {
      if (!agentId) return;
      await redisClient.zRem(PUSH_PRESENCE_KEY, agentId);
   }

   /** Expiry (epoch ms) while the agent is under unexpired push presence, else null. */
   async getPushPresenceExpiry(agentId) {
      if (!agentId) return null;
      const score = await redisClient.zScore(PUSH_PRESENCE_KEY, agentId);
      if (score == null) return null;
      const expiresAt = Number(score);
      return Number.isFinite(expiresAt) && expiresAt > Date.now() ? expiresAt : null;
   }

   /**
    * Server-side heartbeat for one push-presence agent. Returns true when the agent
    * is still covered and was refreshed; false when it is not covered (never was,
    * expired, or its registration is gone), in which case the marker is dropped.
    */
   async refreshPushPresence(agentId, ttlSec = 45) {
      const expiresAt = await this.getPushPresenceExpiry(agentId);
      if (!expiresAt) {
         await this.clearPushPresence(agentId);
         return false;
      }
      const out = await this.touchHeartbeat(agentId, null, ttlSec);
      if (!out?.ok) {
         await this.clearPushPresence(agentId);
         return false;
      }
      await this.setVoiceReady(agentId, out.sessionId, ttlSec);
      return true;
   }

   /**
    * One keeper pass: refresh every unexpired push-presence agent and take the
    * expired ones offline. Returns the ids that were removed.
    */
   async sweepPushPresence(ttlSec = 45) {
      const now = Date.now();
      const expiredIds = await redisClient.zRangeByScore(PUSH_PRESENCE_KEY, 0, now);
      const removed = [];
      for (const agentId of expiredIds || []) {
         await this.clearPushPresence(agentId);
         const state = await this.getAgentState(agentId);
         if (!state) continue;
         // Never pull an agent out from under a live call; the next pass retries.
         if (['IN_CALL', 'RINGING', 'RESERVED'].includes(state.status) || await this.getActiveCall(agentId)) {
            await redisClient.zAdd(PUSH_PRESENCE_KEY, { score: now + 60 * 1000, value: agentId });
            await this.refreshPushPresence(agentId, ttlSec);
            continue;
         }
         await this.removeAgent(agentId, state.sessionId || null);
         removed.push(agentId);
      }
      const liveIds = await redisClient.zRangeByScore(PUSH_PRESENCE_KEY, now + 1, '+inf');
      for (const agentId of liveIds || []) {
         await this.refreshPushPresence(agentId, ttlSec);
      }
      return removed;
   }

   async validateAgentPresence(campaignId, id, options = {}) {
      const routeAgencyId = normalizeAgencyId(options.agencyId);
      const heartbeat = await redisClient.get(`agent:heartbeat:${id}`);
      if (!heartbeat) {
         this.markDiagnostic('rejectedNoHeartbeat');
         return { ok: false, reason: 'no-heartbeat' };
      }
      // Redis voice_ready only (not in-memory socket map — breaks behind load balancers).
      if (options.requireVoiceReady && !(await this.hasVoiceReady(id))) {
         this.markDiagnostic('rejectedVoiceNotReady');
         return { ok: false, reason: 'voice-not-ready' };
      }
      const dataStr = await redisClient.hGet('agents:data', id);
      const data = dataStr ? JSON.parse(dataStr) : null;
      if (!data) {
         this.markDiagnostic('rejectedMissingAgentData');
         return { ok: false, reason: 'missing-agent-data' };
      }
      if (data.campaignId && String(data.campaignId) !== String(campaignId)) {
         return { ok: false, reason: 'campaign-mismatch' };
      }
      if (!this.agentMatchesAgencyFilter(data.agencyId, routeAgencyId)) {
         return { ok: false, reason: 'agency-mismatch' };
      }
      if (options.requireAvailable) {
         // Agent must still be in the pool (not yet locked by another routing request).
         const inPool = await redisClient.zScore(this.poolKey(campaignId, routeAgencyId), id);
         if (inPool == null) {
            this.markDiagnostic('rejectedNotInPool');
            return { ok: false, reason: 'not-in-pool' };
         }
         // Must not be on an active call or already ringing for another call.
         if (await redisClient.sIsMember('agents:busy', id)) {
            this.markDiagnostic('rejectedBusy');
            return { ok: false, reason: 'busy' };
         }
         if (await redisClient.sIsMember('agents:ringing', id)) {
            this.markDiagnostic('rejectedRinging');
            return { ok: false, reason: 'ringing' };
         }
      }
      if (data.sessionId && String(heartbeat) !== String(data.sessionId)) {
         this.markDiagnostic('rejectedSessionMismatch');
         return { ok: false, reason: 'session-mismatch' };
      }
      if (options.requireFresh !== false && !this.isFreshLastSeen(data.lastSeenAt)) {
         this.markDiagnostic('rejectedStaleLastSeen');
         return { ok: false, reason: 'stale-last-seen' };
      }
      return { ok: true, data, heartbeat };
   }

   async touchHeartbeat(agentId, sessionId, ttlSec = 120) {
      const dataStr = await redisClient.hGet('agents:data', agentId);
      const data = dataStr ? JSON.parse(dataStr) : null;
      if (!data) return { ok: false, reason: 'missing-agent-data' };
      if (data.sessionId && sessionId && String(data.sessionId) !== String(sessionId)) {
         return { ok: false, reason: 'session-mismatch' };
      }
      const now = Date.now().toString();
      data.lastSeenAt = now;
      data.lastHeartbeatAt = now;

      await Promise.all([
         redisClient.hSet('agents:data', agentId, JSON.stringify(data)),
         redisClient.setEx(`agent:heartbeat:${agentId}`, ttlSec, data.sessionId || sessionId || 'legacy'),
         redisClient.zAdd('agents:heartbeats', { score: Date.now(), value: agentId })
      ]);
      return { ok: true, sessionId: data.sessionId || sessionId || 'legacy' };
   }

   /**
    * Registers an agent in the correct campaign pool when they go live.
    */
   async registerAgent(agentId, payload) {
      // ── Clear any stale state from a previous session ──────────────────────
      const oldDataStr = await redisClient.hGet('agents:data', agentId);
      const oldData = oldDataStr ? JSON.parse(oldDataStr) : null;
      if (oldData?.campaignId) {
         await redisClient.zRem(this.poolKeyForAgentData(oldData) || this.poolKey(oldData.campaignId, oldData.agencyId), agentId);
      }
      await redisClient.sRem('agents:ringing', agentId);
      await redisClient.sRem('agents:busy', agentId);
      // Also clear any orphaned active-call record from a prior session so the
      // agent never starts a new session already showing as IN_CALL.
      await redisClient.hDel('activecalls:data', agentId);
      await this.clearPushPresence(agentId);

      const campaign = payload.campaign || payload.campaignId || 'fe_transfers';
      const licensedStates = payload.licensedStates || [];
      const sessionId = String(payload.sessionId || `legacy-${Date.now()}`).trim();
      const agencyId = normalizeAgencyId(payload.agencyId);
      const now = Date.now().toString();

      const newAgentData = {
         agentId,
         campaignId: campaign,
         agencyId,
         licensedStates: JSON.stringify(licensedStates),
         status: 'AVAILABLE',
         sessionId,
         client: payload.client === 'mobile' ? 'mobile' : 'web',
         joinedAt: now,
         lastSeenAt: now,
         lastHeartbeatAt: now,
         lastCallAt: '0',   // 0 = never had a call = highest LRU priority
      };

      await redisClient.hSet('agents:data', agentId, JSON.stringify(newAgentData));

      // Score 0 = highest priority (longest wait). Score is updated to Date.now() on each release.
      const isPaused = await this.isAgentPaused(agentId);
      if (!isPaused) {
         await redisClient.zAdd(this.poolKey(campaign, agencyId), { score: 0, value: agentId });
      }

      // Add to global heartbeats tracker for efficient O(1) sweeper lookups
      await redisClient.zAdd('agents:heartbeats', { score: Date.now(), value: agentId });

      console.log(`[Redis] ✅ Agent Registered: ${agentId} | Campaign: ${campaign} | Session: ${sessionId} | States: ${licensedStates.join(', ') || 'ALL'}`);
      return { agentId, campaign, sessionId };
   }

   /**
    * Removes an agent from the pool on disconnect or go-offline.
    */
   async removeAgent(agentId, expectedSessionId = null) {
      // Read the agent's campaign so we can remove from the correct sorted set
      const dataStr = await redisClient.hGet('agents:data', agentId);
      const data = dataStr ? JSON.parse(dataStr) : null;
      if (expectedSessionId && data?.sessionId && String(expectedSessionId) !== String(data.sessionId)) {
         console.log(`[Presence] Ignoring remove for ${agentId} due to session mismatch`);
         return false;
      }
      if (data?.campaignId) {
         await redisClient.zRem(this.poolKeyForAgentData(data) || this.poolKey(data.campaignId, data.agencyId), agentId);
      }
      await redisClient.hDel('agents:data', agentId);
      await redisClient.del(`agent:heartbeat:${agentId}`);
      await this.clearVoiceReady(agentId);
      await redisClient.zRem('agents:heartbeats', agentId);
      await this.clearPushPresence(agentId);
      await redisClient.sRem('agents:ringing', agentId);
      await redisClient.sRem('agents:busy', agentId);
      // Clear any stale active-call record so a logged-out agent
      // does not continue to appear as IN_CALL on the admin dashboard.
      await redisClient.hDel('activecalls:data', agentId);
      console.log(`[Redis] ❌ Agent Offline: ${agentId}`);
      return true;
   }

   /**
    * LRU Routing — O(K×2) Redis calls, K ≤ 20, regardless of total pool size.
    *
    * Steps:
    *  1. ZRANGE pool:{campaign} 0 19   → up to 20 LRU candidates (score ascending = waited longest)
    *  2. Parallel heartbeat + hash fetch for those 20 candidates only
    *  3. Evict ghosts, filter by licensed state
    *  4. ZREM as atomic lock — only the request that gets return value 1 wins the agent
    */
   async findAndLockAvailableAgent(campaignId, callerState = null, parentCallSid = null, options = {}) {
      this.markDiagnostic('totalRequests');
      const routeAgencyId = normalizeAgencyId(options.agencyId);
      // 1. Get up to POOL_SCAN_LIMIT longest-waiting agents from this tenant's campaign pool
      const candidates = await redisClient.zRange(this.poolKey(campaignId, routeAgencyId), 0, POOL_SCAN_LIMIT - 1);
      this.routingDiagnostics.lastCandidates = candidates.length;

      console.log(`[Router] 🔍 Campaign "${campaignId}" agency=${poolSegment(routeAgencyId)} state=${callerState || 'ANY'} — ${candidates.length} LRU candidates: [${candidates.join(', ')}]`);
      if (candidates.length === 0) return null;

      let rejectedAgents = [];
      if (parentCallSid) {
         rejectedAgents = await redisClient.sMembers(`call:rejected:${parentCallSid}`);
      }

      // 2. Parallel heartbeat + data fetch (max 20×2 = 40 Redis calls)
      // GHOST_REASONS: remove from pool AND data. SKIP_REASONS: skip this call only, keep in pool.
      const GHOST_REASONS = new Set(['no-heartbeat', 'session-mismatch', 'missing-agent-data']);
      const agentDataList = (await Promise.all(
         candidates.map(async (id) => {
            if (rejectedAgents.includes(id)) {
               console.log(`[Router] ⏭️ Skipping agent ${id} — already rejected/missed this call (${parentCallSid})`);
               return null;
            }

            const presence = await this.validateAgentPresence(campaignId, id, {
               requireAvailable: true,
               requireFresh: true,
               requireVoiceReady: true,
               agencyId: routeAgencyId,
            });
            if (!presence.ok) {
               const [hb, vr, poolScore, isBusy, isRinging] = await Promise.all([
                  redisClient.get(`agent:heartbeat:${id}`),
                  redisClient.get(this.voiceReadyKey(id)),
                  redisClient.zScore(this.poolKey(campaignId, routeAgencyId), id),
                  redisClient.sIsMember('agents:busy', id),
                  redisClient.sIsMember('agents:ringing', id),
               ]).catch(() => [null, null, null, false, false]);
               console.log(`[Router] ⛔ Rejected (${presence.reason}): ${id} | hb=${Boolean(hb)} vr=${Boolean(vr)} pool=${poolScore} busy=${isBusy} ringing=${isRinging}`);
               if (GHOST_REASONS.has(presence.reason)) {
                  // True ghost — evict from pool and clean up data entirely.
                  await redisClient.zRem(this.poolKey(campaignId, routeAgencyId), id);
                  await redisClient.hDel('agents:data', id);
                  this.markDiagnostic('ghostEvicted');
               }
               // All other reasons (busy, ringing, not-in-pool, campaign-mismatch, stale) —
               // skip for this routing attempt but do NOT remove from pool.
               return null;
            }
            return { id, ...presence.data };
         })
      )).filter(Boolean);

      if (agentDataList.length === 0) return null;

      // 3. Filter by licensed state (if a caller state is provided)
      let eligible = agentDataList;
      if (callerState) {
         const stateKey = String(callerState).trim().toUpperCase();
         eligible = agentDataList.filter((agent) => {
            try {
               const states = JSON.parse(agent.licensedStates || '[]');
               // Empty array = licensed in all states (no restriction)
               return states.length === 0 || states.includes(stateKey);
            } catch {
               return true; // Parse failure → don't block routing
            }
         });

         if (eligible.length === 0) {
            console.log(`[Router] No agents licensed in "${callerState}" for campaign "${campaignId}"`);
            return null;
         }
      }

      // Candidates are already in LRU order from ZRANGE (lowest score = waited longest = first)
      this.routingDiagnostics.lastEligible = eligible.length;
      console.log(`[Router] ${eligible.length} eligible agents. LRU candidates: ${eligible.map(a => a.id).join(', ')}`);

      // 4. Atomic lock: ZREM returns 1 if we successfully removed the agent (we own the lock),
      //    0 if another concurrent request already took them (race condition safe)
      for (const agent of eligible) {
         const locked = await redisClient.zRem(this.poolKey(campaignId, routeAgencyId), agent.id);
         if (locked === 1) {
            await redisClient.sAdd('agents:ringing', agent.id);

            // Initialize the ringing timestamp immediately so the heartbeat cron
            // doesn't instantly evict the agent before Twilio places the dial
            await redisClient.setEx(
               `agent:pendingcall:${agent.id}`,
               RINGING_MAX_AGE_MS / 1000,
               JSON.stringify({ startedAt: new Date().toISOString() })
            );

            const rawAgentStr = await redisClient.hGet('agents:data', agent.id);
            if (rawAgentStr) {
               const agentObj = JSON.parse(rawAgentStr);
               agentObj.status = 'RESERVED';
               await redisClient.hSet('agents:data', agent.id, JSON.stringify(agentObj));
            }
            this.markDiagnostic('locksWon');
            console.log(`[Router] 🔒 Locked agent ${agent.id} for campaign "${campaignId}"`);
            return agent;
         }
         // Another concurrent request got there first — try next in LRU order
         this.markDiagnostic('raceLost');
         console.log(`[Router] ⚡ Race: agent ${agent.id} already taken, trying next...`);
      }

      console.log(
         `[Router] ❌ No lock for "${campaignId}" state=${callerState || 'ANY'} — ${agentDataList.length} in pool, ${eligible.length} eligible after filters`,
      );
      return null;
   }

   /**
    * CAPACITY PING: Check if any agent is available for a given campaign/state.
    * Used by Ringba/Trackdrive before dialing. Does NOT lock anyone.
    */
   async checkAvailableAgent(campaignId, callerState = null, options = {}) {
      const routeAgencyId = normalizeAgencyId(options.agencyId);
      const candidates = await redisClient.zRange(this.poolKey(campaignId, routeAgencyId), 0, 9);
      if (candidates.length === 0) return false;

      // OPTIMIZATION: Run all Redis checks in parallel instead of a slow loop
      const results = await Promise.all(candidates.map(async (id) => {
         const presence = await this.validateAgentPresence(campaignId, id, {
            requireAvailable: true,
            requireFresh: true,
            requireVoiceReady: true,
            agencyId: routeAgencyId,
         });
         if (!presence.ok) return false;
         const data = presence.data;

         if (!callerState) return true;
         try {
            const states = JSON.parse(data.licensedStates || '[]');
            if (states.length === 0 || states.includes(callerState.toUpperCase())) return true;
         } catch {
            return true;
         }
         return false;
      }));

      // If any of the parallel checks returned true, we have an available agent
      return results.some(isAvailable => isAvailable);
   }

   /**
    * CONFIRMATION RESERVE: Atomically lock an agent at Ringba confirmation time.
    *
    * Called by the /api/public/confirm endpoint — the moment Ringba decides to dial
    * but BEFORE Twilio places the call. The agent is pulled from the pool (ZREM) and
    * a short-lived reservation is stored in Redis keyed by the caller's phone number.
    *
    * When the real inbound call arrives seconds later, consumeReservation() picks up
    * the pre-locked agent so routing is instant and deterministic.
    *
    * TTL is intentionally short (30 s) — long enough to cover network + dial delay,
    * short enough that an abandoned confirmation can't strand an agent indefinitely.
    * The existing stale-ringing cleanup handles releasing the agent from agents:ringing
    * if the call never arrives.
    *
    * @param {string} campaignId
    * @param {string|null} callerPhone  Raw phone string from Ringba (any format)
    * @param {string|null} callerState  2-letter state code or null
    * @param {object} options           { agencyId }
    * @returns {object|null}            Locked agent data or null if none available
    */
   async reserveAgentForCall(campaignId, callerPhone = null, callerState = null, options = {}) {
      // Atomically lock an agent using the existing LRU router (ZREM is the lock)
      const agent = await this.findAndLockAvailableAgent(campaignId, callerState, null, options);
      if (!agent) return null;

      // Normalise the phone to last-10 digits so +17025551212 and 7025551212 both key identically
      const phoneKey = callerPhone
         ? String(callerPhone).replace(/\D/g, '').slice(-10)
         : null;

      if (phoneKey) {
         const RESERVATION_TTL_SECONDS = 20;
         await redisClient.setEx(
            `confirm:reservation:${phoneKey}`,
            RESERVATION_TTL_SECONDS,
            `${agent.id}|${campaignId}`,
         );
         console.log(`[Confirm] 🔒 Reserved agent ${agent.id} for phone ${phoneKey} (TTL ${RESERVATION_TTL_SECONDS}s)`);
      } else {
         // No phone provided — reservation can't be keyed, but agent is still locked
         console.warn(`[Confirm] ⚠️  Agent ${agent.id} locked without phone key — confirm-to-call matching disabled`);
      }

      return agent;
   }

   /**
    * CONFIRMATION CONSUME: Retrieve and delete a pre-existing reservation.
    *
    * Called by the inbound Twilio webhook handler. If a reservation exists for the
    * caller's phone number the agent is already locked in agents:ringing — we just
    * need to return the agentId so the handler can route directly without running
    * findAndLockAvailableAgent again (which would find nothing, since the agent is
    * already out of the pool).
    *
    * @param {string} callerPhone  Raw phone string from Twilio (e.g. +17025551212)
    * @returns {{ agentId: string, campaignId: string }|null}
    */
   async consumeReservation(callerPhone) {
      if (!callerPhone) return null;
      const phoneKey = String(callerPhone).replace(/\D/g, '').slice(-10);
      const raw = await redisClient.getDel(`confirm:reservation:${phoneKey}`);
      if (!raw) return null;
      const [agentId, campaignId] = raw.split('|');
      if (!agentId) return null;
      console.log(`[Confirm] ✅ Consumed reservation for phone ${phoneKey} → agent ${agentId}`);
      return { agentId, campaignId };
   }

   /**
    * Release an agent back to the available pool after a call ends.
    * They are added back with score = Date.now() → they go to the BACK of the LRU queue.
    */
   async clearPendingCall(agentId, callSid = null) {
      if (!agentId) return;
      await redisClient.del(`agent:pendingcall:${agentId}`);
   }

   /**
    * Called when Twilio starts dialing a client — agent stays RINGING (not IN_CALL/busy).
    * Prevents "busy with no ring" when the browser never receives the Twilio leg.
    */
   async markAgentDialing(agentId, payload = {}) {
      if (!agentId) return;
      const callSid = String(payload.callSid || '').trim();
      const pending = {
         callSid,
         from: String(payload.from || ''),
         to: String(payload.to || ''),
         campaignId: String(payload.campaignId || ''),
         agencyId: payload.agencyId || null,
         startedAt: String(payload.startedAt || new Date().toISOString()),
         retryCount: Number(payload.retryCount || 0),
      };
      await redisClient.setEx(
         `agent:pendingcall:${agentId}`,
         PENDING_CALL_TTL_SEC,
         JSON.stringify(pending),
      );
      if (callSid) {
         // Long-lived route and dialed tracking so webhooks and logging always find the agent
         await redisClient.setEx(`call:route:${callSid}`, 7200, agentId);
         await redisClient.sAdd(`call:dialed_agents:${callSid}`, agentId);
         await redisClient.expire(`call:dialed_agents:${callSid}`, 7200);
         await redisClient.setEx(`call:info:${callSid}`, 7200, JSON.stringify({
            from: pending.from,
            to: pending.to,
            campaignId: pending.campaignId,
            agencyId: pending.agencyId,
            agentId,
            startedAt: pending.startedAt,
         }));
      }
   }

   /**
    * RESERVED / AVAILABLE → RINGING: the agent's device is ringing for the dial in flight.
    *
    * Two signals arrive for the same dial and either may come first or alone: Twilio's
    * dial-status `ringing` callback, and the client's own `agent:call_incoming` (a locked
    * phone woken by push has no socket, so only Twilio reports it). Idempotent.
    *
    * Only acts while a dial is in flight for this agent, i.e. `agent:pendingcall:{id}`
    * exists (written when the router locks the agent, rewritten by markAgentDialing).
    * That record is also the clock the stale-RINGING sweep reads, so a ringing agent
    * always has one and no second timestamp is kept. Without the check, a ring event
    * that arrives after the agent was released (Twilio callbacks are not ordered), or a
    * socket event naming someone else's id, would pull an idle agent out of the pool.
    *
    * AVAILABLE is accepted because agents:data.status can lag the sets (heartbeats
    * rewrite the whole record) and because going live again mid-dial puts the agent
    * back in the pool while their device still rings. Either way the agent leaves the
    * pool here, so a ringing agent is never offered a second call.
    *
    * @returns {Promise<boolean>} true when the agent is RINGING after the call
    */
   async setAgentRinging(agentId) {
      if (!agentId) return false;
      const canRing = (state) => ['RESERVED', 'AVAILABLE', 'RINGING'].includes(state?.status);

      const data = await this.getAgentState(agentId);
      if (!canRing(data)) return false; // offline, IN_CALL or WRAP_UP

      // Set membership is the ground truth for "on a call"; status may be stale.
      if (await redisClient.sIsMember('agents:busy', agentId)) return false;
      if (await this.getActiveCall(agentId)) return false;
      if (!(await this.getPendingCall(agentId))) return false;

      // Ringing first, then out of the pool: the router skips anyone in agents:ringing,
      // so there is no moment at which the agent is routable.
      await redisClient.sAdd('agents:ringing', agentId);
      if (data.campaignId) {
         await redisClient.zRem(this.poolKeyForAgentData(data) || this.poolKey(data.campaignId, data.agencyId), agentId);
      }
      if (data.status === 'RINGING') return true;

      // Re-read before writing: the call may have been answered or released meanwhile.
      const fresh = await this.getAgentState(agentId);
      if (!canRing(fresh)) return false;
      if (fresh.status !== 'RINGING') {
         fresh.status = 'RINGING';
         await redisClient.hSet('agents:data', agentId, JSON.stringify(fresh));
         console.log(`[Router] 🔔 Agent ${agentId} is RINGING`);
      }
      return true;
   }

   /**
    * Browser confirmed Twilio delivered the incoming leg — now mark IN_CALL for dashboards.
    */
   async confirmCallDelivered(agentId, payload = {}) {
      if (!agentId) return false;
      let pending = null;
      try {
         pending = await this.getPendingCall(agentId);
      } catch {
         pending = null;
      }
      if (!pending?.callSid) {
         const active = await this.getActiveCall(agentId);
         if (active?.callSid) {
            console.log(`[Router] call delivery ack for ${agentId} — already IN_CALL (${active.callSid})`);
            return true;
         }
         console.warn(`[Router] Ignoring call delivery for ${agentId} — no pending dial for this agent`);
         return false;
      }
      const clientSid = String(payload.callSid || '').trim();
      // Server stores the parent inbound SID; Twilio Client "incoming" often sends the
      // child leg SID — do not block confirmation on mismatch or agents stay RINGING forever.
      const callSid = String(pending.callSid || clientSid || '').trim();
      if (callSid && clientSid && pending?.callSid && String(pending.callSid) !== clientSid) {
         console.warn(
            `[Router] call_incoming sid note for ${agentId}: parent=${pending.callSid} client=${clientSid} (using parent for routing state)`,
         );
      }
      await this.upsertActiveCall(agentId, {
         callSid,
         parentCallSid: payload.parentCallSid || pending?.parentCallSid || null,
         from: payload.from || pending.from,
         to: payload.to || pending.to,
         campaignId: payload.campaignId || pending.campaignId,
         startedAt: pending.startedAt || new Date().toISOString(),
         state: 'in_call',
      });
      await this.clearPendingCall(agentId, callSid);

      // Store a long-lived mapping of both the agent's leg and the parent leg
      // This survives the active call being cleared when the agent hangs up
      await redisClient.setEx(`call:owner:${callSid}`, 86400, agentId);
      if (payload.parentCallSid) {
         await redisClient.setEx(`call:owner:${payload.parentCallSid}`, 86400, agentId);
      }

      console.log(`[Router] 📲 Call delivered to agent ${agentId} (${callSid || 'no-sid'})`);
      return true;
   }

   async releaseAgent(agentId, expectedSessionId = null) {
      await redisClient.sRem('agents:ringing', agentId);
      await redisClient.sRem('agents:busy', agentId);
      await this.clearPendingCall(agentId);

      const dataStr = await redisClient.hGet('agents:data', agentId);
      const data = dataStr ? JSON.parse(dataStr) : null;
      if (expectedSessionId && data?.sessionId && String(expectedSessionId) !== String(data.sessionId)) {
         console.log(`[Presence] Ignoring release for ${agentId} due to session mismatch`);
         return false;
      }

      // 🛡️ WRAP_UP GUARD: If the agent is filling in their disposition form,
      // absolutely refuse to put them back into the routing pool. The ONLY way
      // to release a WRAP_UP agent is via clearWrapUp() + releaseAgent() from
      // the disposition submit handler (updateCallLog).
      if (data?.status === 'WRAP_UP') {
         console.log(`[Router] 🛡️ releaseAgent BLOCKED for ${agentId} — agent is in WRAP_UP (disposition pending)`);
         return false;
      }

      // Always clear the active-call record atomically before re-entering the pool.
      // This prevents the "AVAILABLE but IN_CALL" split-state that causes dropped calls.
      await redisClient.hDel('activecalls:data', agentId);

      if (data?.campaignId) {
         // Score = current timestamp → this agent goes to back of LRU queue
         const isPaused = await this.isAgentPaused(agentId);
         if (!isPaused) {
            await redisClient.zAdd(this.poolKey(data.campaignId, data.agencyId ?? null), {
               score: Date.now(),
               value: agentId,
            });
         }
      }

      if (data) {
         data.status = 'AVAILABLE';
         data.lastSeenAt = Date.now().toString();
         data.lastCallAt = Date.now().toString();
         await redisClient.hSet('agents:data', agentId, JSON.stringify(data));
      }

      console.log(`[Router] 🔓 Agent ${agentId} released → back to AVAILABLE (end of LRU queue)`);
      return true;
   }

   // ─── Active call tracking (unchanged) ────────────────────────────────────

   async upsertActiveCall(agentId, payload = {}) {
      if (!agentId) return;
      await redisClient.sRem('agents:ringing', agentId);
      await redisClient.sAdd('agents:busy', agentId);

      const rawAgentStr = await redisClient.hGet('agents:data', agentId);
      if (rawAgentStr) {
         const agentObj = JSON.parse(rawAgentStr);
         agentObj.status = 'IN_CALL';
         agentObj.lastSeenAt = Date.now().toString();
         agentObj.lastCallAt = Date.now().toString();
         await redisClient.hSet('agents:data', agentId, JSON.stringify(agentObj));
      }

      let existingData = {};
      const activeDataStr = await redisClient.hGet('activecalls:data', agentId);
      if (activeDataStr) {
         existingData = JSON.parse(activeDataStr);
      }

      const activeCallData = {
         agentId,
         callSid: String(payload.callSid || existingData.callSid || ''),
         parentCallSid: payload.parentCallSid ? String(payload.parentCallSid) : (existingData.parentCallSid || null),
         from: String(payload.from || existingData.from || ''),
         to: String(payload.to || existingData.to || ''),
         campaignId: String(payload.campaignId || existingData.campaignId || ''),
         startedAt: String(payload.startedAt || existingData.startedAt || new Date().toISOString()),
         state: String(payload.state || existingData.state || 'in_call'),
         updatedAt: new Date().toISOString(),
      };
      await redisClient.hSet('activecalls:data', agentId, JSON.stringify(activeCallData));
   }

   async clearActiveCall(agentId) {
      if (!agentId) return;
      const active = await this.getActiveCall(agentId);
      if (active?.from) callTrace.clearLiveSoon(active.from);
      await redisClient.hDel('activecalls:data', agentId);
      await this.clearPendingCall(agentId);
   }

   async setAgentWrapUp(agentId) {
      if (!agentId) return;
      const active = await this.getActiveCall(agentId);
      await redisClient.sRem('agents:ringing', agentId);
      await redisClient.sRem('agents:busy', agentId);

      const rawStr = await redisClient.hGet('agents:data', agentId);
      if (rawStr) {
         const data = JSON.parse(rawStr);
         data.status = 'WRAP_UP';
         data.lastSeenAt = Date.now().toString();
         await redisClient.hSet('agents:data', agentId, JSON.stringify(data));

         // Remove from the campaign routing pool so the router cannot select
         // this agent for a new call while they are filling in their disposition.
         // releaseAgent() (called after disposition submit) will zAdd them back.
         if (data.campaignId) {
            await redisClient.zRem(this.poolKeyForAgentData(data) || this.poolKey(data.campaignId, data.agencyId), agentId);
         }
      }
      console.log(`[Router] 📝 Agent ${agentId} entered WRAP_UP (disposition pending) — removed from routing pool`);
      if (active?.from) {
         callTrace.trace({
            type: 'wrap_up',
            phone: active.from,
            to: active.to,
            campaignId: active.campaignId,
            agentId,
            callSid: active.callSid || active.parentCallSid,
         });
         callTrace.clearLiveSoon(active.from);
      }
   }

   async getActiveCall(agentId) {
      if (!agentId) return null;
      const rawStr = await redisClient.hGet('activecalls:data', agentId);
      return rawStr ? JSON.parse(rawStr) : null;
   }

   async getAgentState(agentId) {
      if (!agentId) return null;
      const rawStr = await redisClient.hGet('agents:data', agentId);
      return rawStr ? JSON.parse(rawStr) : null;
   }

   async listActiveCallAgentIds() {
      const keys = await redisClient.hKeys('activecalls:data');
      return keys || [];
   }

   async findAgentIdByCallSid(callSid) {
      const target = String(callSid || '').trim();
      if (!target) return null;
      const routed = await redisClient.get(`call:route:${target}`);
      if (routed) return routed;
      const activeCalls = await redisClient.hGetAll('activecalls:data');
      for (const [agentId, callStr] of Object.entries(activeCalls || {})) {
         try {
            const row = JSON.parse(callStr);
            if (row?.callSid && String(row.callSid).trim() === target) return agentId;
         } catch { /* ignore */ }
      }
      return null;
   }

   async getPendingCall(agentId) {
      if (!agentId) return null;
      const raw = await redisClient.get(`agent:pendingcall:${agentId}`);
      if (!raw) return null;
      try {
         return JSON.parse(raw);
      } catch {
         return null;
      }
   }

   /**
    * True only if this agent was the Twilio dial target for this parent CallSid.
    * Prevents missed-call logs and IN_CALL state on agents who were never rung.
    */
   async wasDialedForCall(agentId, callSid) {
      const target = String(callSid || '').trim();
      const id = String(agentId || '').trim();
      if (!target || !id) return false;

      const routed = await redisClient.get(`call:route:${target}`);
      if (routed && routed === id) return true;

      const owner = await redisClient.get(`call:owner:${target}`);
      if (owner && owner === id) return true;

      if (await redisClient.sIsMember(`call:dialed_agents:${target}`, id)) return true;

      if (await redisClient.sIsMember(`call:rejected:${target}`, id)) return true;

      const infoRaw = await redisClient.get(`call:info:${target}`);
      if (infoRaw) {
         try {
            const info = JSON.parse(infoRaw);
            if (info?.agentId && String(info.agentId).trim() === id) return true;
         } catch { /* ignore */ }
      }

      const pending = await this.getPendingCall(id);
      if (pending?.callSid && String(pending.callSid).trim() === target) return true;

      const active = await this.getActiveCall(id);
      if (active?.callSid && String(active.callSid).trim() === target) return true;

      return false;
   }

   /**
    * Get stored call info (campaign, numbers, agency) for a CallSid.
    */
   async getCallInfo(callSid) {
      const target = String(callSid || '').trim();
      if (!target) return null;
      try {
         const raw = await redisClient.get(`call:info:${target}`);
         return raw ? JSON.parse(raw) : null;
      } catch {
         return null;
      }
   }

   /**
    * Record that an agent rejected or missed a specific call so the router
    * does not immediately dial them again on the next retry.
    */
   async markAgentRejectedCall(agentId, callSid) {
      if (!agentId || !callSid) return;
      await redisClient.sAdd(`call:rejected:${callSid}`, agentId);
      await redisClient.expire(`call:rejected:${callSid}`, 3600); // 1 hour TTL
   }

   /**
    * Prefer call:route (authoritative dial target) over Twilio query agentId.
    */
   async resolveCallOwner(callSid, queryAgentId = null) {
      const target = String(callSid || '').trim();
      let fromRoute = target ? await redisClient.get(`call:route:${target}`) : null;
      if (!fromRoute && target) {
         fromRoute = await redisClient.get(`call:owner:${target}`);
      }
      if (!fromRoute && target) {
         const infoRaw = await redisClient.get(`call:info:${target}`);
         if (infoRaw) {
            try {
               const info = JSON.parse(infoRaw);
               if (info?.agentId) fromRoute = info.agentId;
            } catch { /* ignore */ }
         }
      }
      const query = String(queryAgentId || '').trim();
      if (fromRoute && query && fromRoute !== query) {
         console.warn(
            `[Router] call owner mismatch: query agentId=${query} call:route/owner=${fromRoute} sid=${target} — using route`,
         );
      }
      return fromRoute || query || null;
   }

   /**
    * Release agents stuck in RINGING for this CallSid who are not the active dial target.
    * Happens when duplicate webhooks lock two agents for one inbound call.
    */
   async releaseStaleRingingForCall(callSid, exceptAgentId = null) {
      const target = String(callSid || '').trim();
      if (!target) return 0;
      const ringingIds = await redisClient.sMembers('agents:ringing');
      if (!ringingIds?.length) return 0;
      let released = 0;
      await Promise.all(ringingIds.map(async (agentId) => {
         if (exceptAgentId && agentId === exceptAgentId) return;
         const onCall = await redisClient.hGet('activecalls:data', agentId);
         if (onCall) return;
         if (await redisClient.sIsMember('agents:busy', agentId)) return;
         // Never release an agent who is filling in their disposition form.
         const staleAgentState = await this.getAgentState(agentId);
         if (staleAgentState?.status === 'WRAP_UP') {
            console.log(`[Router] 🛡️  releaseStaleRinging skipped — agent ${agentId} is in WRAP_UP`);
            return;
         }
         const pending = await this.getPendingCall(agentId);
         const sameCall = pending?.callSid && String(pending.callSid).trim() === target;
         const ghostRinging = !pending;
         if (!sameCall && !ghostRinging) return;
         console.log(`[Router] 🧹 Clearing stale RINGING for ${agentId} (call ${target}, dialed=${exceptAgentId || 'n/a'})`);
         await this.clearActiveCall(agentId);
         const agentState = await this.getAgentState(agentId);
         await this.releaseAgent(agentId, agentState?.sessionId || null);
         released += 1;
      }));
      return released;
   }

   /**
    * Agents stuck in RINGING after Twilio dial timeout / lost webhook cleanup.
    */
   async evictStaleRingingAgents() {
      const ringingIds = await redisClient.sMembers('agents:ringing');
      if (!ringingIds?.length) return 0;
      const now = Date.now();
      let evicted = 0;
      await Promise.all(ringingIds.map(async (agentId) => {
         const pendingRaw = await redisClient.get(`agent:pendingcall:${agentId}`);
         let startedAt = 0;
         if (pendingRaw) {
            try {
               startedAt = new Date(JSON.parse(pendingRaw).startedAt || 0).getTime();
            } catch { /* ignore */ }
         }
         const ageMs = startedAt > 0 ? now - startedAt : RINGING_MAX_AGE_MS + 1;
         if (ageMs < RINGING_MAX_AGE_MS) return;
         const inCall = await redisClient.hGet('activecalls:data', agentId);
         if (inCall) return; // answered — normal path owns cleanup
         const agentState = await this.getAgentState(agentId);
         if (agentState?.status === 'WRAP_UP') {
            console.log(`[Router] 🛡️  evictStaleRinging skipped — agent ${agentId} is in WRAP_UP`);
            return;
         }
         console.log(`[Router] ⏰ Stale RINGING (${Math.round(ageMs / 1000)}s) for ${agentId} — auto-releasing`);
         await this.clearActiveCall(agentId);
         await this.releaseAgent(agentId, agentState?.sessionId || null);
         evicted += 1;
         this.markDiagnostic('ghostEvicted');
      }));
      return evicted;
   }

   async listActiveCalls(agencyIdFilter = null) {
      const [busyIds, keyedIds, allActiveCallsStr, allAgentsStr] = await Promise.all([
         redisClient.sMembers('agents:busy'),
         this.listActiveCallAgentIds(),
         redisClient.hGetAll('activecalls:data'),
         redisClient.hGetAll('agents:data'),
      ]);
      const agentIds = [...new Set([...(busyIds || []), ...(keyedIds || [])])];
      if (!agentIds.length) return [];

      // ── Self-healing: evict agents with no heartbeat unless they're in WRAP_UP ──
      // WRAP_UP agents have submitted their call but are filling disposition — their
      // heartbeat key may have expired (120s TTL) but they are NOT ghosts.
      // Only evict if: no heartbeat AND status is not WRAP_UP.
      const heartbeatChecks = await Promise.all(
         agentIds.map(async (id) => {
            const hb = await redisClient.get(`agent:heartbeat:${id}`);
            if (hb) return { id, alive: true };
            // No heartbeat — check if they're in a legitimate WRAP_UP state
            const agentStr = allAgentsStr[id];
            const agentStatus = agentStr ? JSON.parse(agentStr).status : null;
            const isWrapUp = agentStatus === 'WRAP_UP';
            return { id, alive: isWrapUp }; // treat WRAP_UP as alive even without heartbeat
         })
      );
      const ghostIds = heartbeatChecks.filter((c) => !c.alive).map((c) => c.id);
      if (ghostIds.length > 0) {
         await Promise.all(
            ghostIds.map((id) => Promise.all([
               redisClient.hDel('activecalls:data', id),
               redisClient.sRem('agents:busy', id),
               redisClient.sRem('agents:ringing', id),
               redisClient.hDel('agents:data', id),
            ]))
         );
         console.log(`[listActiveCalls] 🧹 Self-healed ${ghostIds.length} ghost active-call(s): ${ghostIds.join(', ')}`);
      }
      const liveIds = heartbeatChecks.filter((c) => c.alive).map((c) => c.id);

      const rows = liveIds.map((id) => {
         const rowStr = allActiveCallsStr[id];
         const agentStr = allAgentsStr[id];
         if (!rowStr) return null;

         const row = JSON.parse(rowStr);
         const agent = agentStr ? JSON.parse(agentStr) : {};
         // null / '*' = admin global view (every tenant). A concrete agencyId
         // (including platform via normalizeAgencyId → null segment) is scoped.
         // NOTE: do NOT use agentMatchesAgencyFilter(null) here — that means
         // "platform only", which hid all agency live calls on admin overview.
         const scoped =
            agencyIdFilter != null &&
            agencyIdFilter !== '' &&
            agencyIdFilter !== '*';
         if (scoped && !this.agentMatchesAgencyFilter(agent.agencyId, agencyIdFilter)) {
            return null;
         }

         // Always use the agent's real status — but if it is somehow AVAILABLE
         // while the call record exists, override to IN_CALL. An entry in
         // activecalls:data is the authoritative source of truth for call state.
         const rawStatus = agent.status || 'IN_CALL';
         const displayStatus = rawStatus === 'AVAILABLE' ? 'IN_CALL' : rawStatus;

         const startedAtMs = row.startedAt ? new Date(row.startedAt).getTime() : NaN;
         return {
            agentId: id,
            callSid: row.callSid || null,
            from: row.from || null,
            to: row.to || null,
            campaignId: row.campaignId || agent.campaignId || null,
            agencyId: agent.agencyId ?? row.agencyId ?? null,
            startedAt: row.startedAt || null,
            durationSec: Number.isNaN(startedAtMs) ? 0 : Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)),
            status: displayStatus,
            state: row.state || 'in_call',
         };
      });

      return rows.filter(Boolean);
   }

   // ─── Snapshot / overview (aggregates across all campaign pools) ───────────

   async getPoolSnapshot(agencyIdFilter = null) {
      const campaignIds = Object.keys(CAMPAIGN_CONFIG);
      const availableSets = await Promise.all(
         campaignIds.map((cId) => redisClient.zRange(this.poolKey(cId, agencyIdFilter), 0, -1))
      );
      const available = [...new Set(availableSets.flat())];
      const [ringing, busy, allAgentsStr] = await Promise.all([
         redisClient.sMembers('agents:ringing'),
         redisClient.sMembers('agents:busy'),
         redisClient.hGetAll('agents:data'),
      ]);
      const filterId = (ids) => (ids || []).filter((id) => {
         const raw = allAgentsStr[id];
         if (!raw) return poolSegment(null) === poolSegment(agencyIdFilter);
         try {
            const parsed = JSON.parse(raw);
            return this.agentMatchesAgencyFilter(parsed.agencyId, agencyIdFilter);
         } catch {
            return false;
         }
      });
      return {
         available: filterId(available),
         ringing: filterId(ringing),
         busy: filterId(busy),
      };
   }

   /**
    * Total available agent count across tenant campaign pools.
    */
   async getTotalAvailableCount(agencyIdFilter = null) {
      const campaignIds = Object.keys(CAMPAIGN_CONFIG);
      const counts = await Promise.all(
         campaignIds.map((cId) => redisClient.zCard(this.poolKey(cId, agencyIdFilter)))
      );
      return counts.reduce((a, b) => a + (b || 0), 0);
   }

   async getOverview(agencyIdFilter = null) {
      const [pool, allAgentsStr, pausedAgentsArr] = await Promise.all([
         this.getPoolSnapshot(agencyIdFilter),
         redisClient.hGetAll('agents:data'),
         this.getPausedAgents()
      ]);

      const inTenant = (rawStr) => {
         if (!rawStr) return poolSegment(null) === poolSegment(agencyIdFilter);
         try {
            const parsed = JSON.parse(rawStr);
            return this.agentMatchesAgencyFilter(parsed.agencyId, agencyIdFilter);
         } catch {
            return false;
         }
      };

      const idSet = new Set([...pool.available, ...pool.ringing, ...pool.busy, ...(pausedAgentsArr || [])]);

      for (const [id, rawStr] of Object.entries(allAgentsStr || {})) {
         if (!inTenant(rawStr)) continue;
         try {
            const parsed = JSON.parse(rawStr);
            if (parsed.status === 'WRAP_UP') idSet.add(id);
         } catch { /* ignore corrupt entries */ }
      }

      const agents = [];
      const byCampaign = {};

      for (const id of idSet) {
         const rawStr = allAgentsStr[id];
         if (!rawStr) continue;
         
         // If they aren't paused and they fail the tenant check, skip them
         const isPausedAgent = pausedAgentsArr && pausedAgentsArr.includes(id);
         if (!isPausedAgent && !inTenant(rawStr)) continue;

         const raw = JSON.parse(rawStr);

         let licensedStates = [];
         try {
            licensedStates = JSON.parse(raw.licensedStates || '[]');
            if (!Array.isArray(licensedStates)) licensedStates = [];
         } catch {
            licensedStates = [];
         }

         const campaignId = raw.campaignId || 'unknown';

         // WRAP_UP agents are not in any pool set — detect via agents:data.status
         const isWrapUp = raw.status === 'WRAP_UP';
         const poolSlot = pool.available.includes(id)
            ? 'available'
            : pool.busy.includes(id)
               ? 'busy'
               : pool.ringing.includes(id)
                  ? 'ringing'
                  : isWrapUp
                     ? 'wrap_up'
                     : 'unknown';

         // Derive authoritative status from pool membership — agents:data.status
         // can be stale (e.g., still AVAILABLE after a mid-flight state change).
         // Pool set membership is the ground truth; WRAP_UP is read from agents:data.
         const derivedStatus = poolSlot === 'busy'
            ? 'IN_CALL'
            : poolSlot === 'ringing'
               ? (raw.status === 'RESERVED' ? 'RESERVED' : 'RINGING')
               : poolSlot === 'available'
                  ? 'AVAILABLE'
                  : isWrapUp
                     ? 'WRAP_UP'
                     : raw.status || 'UNKNOWN';

         const row = {
            id,
            agentId: raw.agentId || id,
            campaignId,
            agencyId: raw.agencyId ?? null,
            status: derivedStatus,
            licensedStates,
            pool: poolSlot,
         };
         agents.push(row);
         byCampaign[campaignId] = (byCampaign[campaignId] || 0) + 1;
      }

      return { pool, totalAgents: agents.length, agents, byCampaign };
   }

   async evictStaleAgentsFromCampaign(campaignId) {
      const poolKey = this.poolKey(campaignId);
      const candidates = await redisClient.zRange(poolKey, 0, -1);
      let evicted = 0;
      for (const agentId of candidates) {
         // eslint-disable-next-line no-await-in-loop
         const presence = await this.validateAgentPresence(campaignId, agentId, {
            requireAvailable: false,
            requireFresh: true,
         });
         if (presence.ok) continue;
         // eslint-disable-next-line no-await-in-loop
         await redisClient.zRem(poolKey, agentId);
         if (['no-heartbeat', 'session-mismatch', 'missing-agent-data'].includes(presence.reason)) {
            // eslint-disable-next-line no-await-in-loop
            await redisClient.hDel('agents:data', agentId);
         }
         evicted += 1;
         this.markDiagnostic('ghostEvicted');
      }
      return evicted;
   }

   /**
    * Sweeps the activecalls:data hash for orphaned entries — agents that have an
    * active-call record but no live heartbeat key. Also enforces a WRAP_UP timeout.
    * Does NOT force-release live IN_CALL sessions by duration (long real calls
    * keep a heartbeat; capping them confused live talk with ghost state).
    * Called by the server's periodic ghost cleanup job as a catch-all safety net.
    * Returns the number of orphaned entries that were evicted.
    */
   async evictStaleActiveCalls() {
      const now = Date.now();
      const [allCalls, allAgents] = await Promise.all([
         redisClient.hGetAll('activecalls:data'),
         redisClient.hGetAll('agents:data'),
      ]);
      if (!allCalls || !Object.keys(allCalls).length) return 0;

      let evicted = 0;
      await Promise.all(
         Object.keys(allCalls).map(async (agentId) => {
            const hb = await redisClient.get(`agent:heartbeat:${agentId}`);
            const agentStr = allAgents[agentId];
            const agent = agentStr ? JSON.parse(agentStr) : null;
            const agentStatus = agent?.status || null;

            // ── Check 1: WRAP_UP timeout ─────────────────────────────────────
            // WRAP_UP agents don't need a heartbeat — but if they've been in
            // WRAP_UP for more than WRAPUP_MAX_AGE_MS, the browser was likely
            // closed without submitting disposition. Release them.
            if (agentStatus === 'WRAP_UP') {
               const lastSeen = Number(agent?.lastSeenAt || 0);
               const wrapUpAge = now - lastSeen;
               if (wrapUpAge < WRAPUP_MAX_AGE_MS) return; // still within timeout
               console.log(`[evictStaleActiveCalls] ⏰ WRAP_UP timeout (${Math.round(wrapUpAge / 1000)}s) for agent: ${agentId} — force-releasing`);
               // Release back to pool so they can go live again
               await Promise.all([
                  redisClient.hDel('activecalls:data', agentId),
                  redisClient.sRem('agents:busy', agentId),
                  redisClient.sRem('agents:ringing', agentId),
               ]);
               if (agent?.campaignId) {
                  const isPaused = await this.isAgentPaused(agentId);
                  if (!isPaused) {
                     await redisClient.zAdd(this.poolKey(agent.campaignId, agent.agencyId ?? null), { score: Date.now(), value: agentId });
                  }
               }
               if (agent) {
                  agent.status = 'AVAILABLE';
                  agent.lastSeenAt = now.toString();
                  await redisClient.hSet('agents:data', agentId, JSON.stringify(agent));
               }
               evicted += 1;
               this.markDiagnostic('ghostEvicted');
               return;
            }

            // Heartbeat alive → treat as a live session (including long calls).
            // Do not force-release by duration; admin force-release handles edge cases.
            if (hb) return;

            // ── Check 2: No heartbeat + not WRAP_UP → immediate ghost ─────────
            await Promise.all([
               redisClient.hDel('activecalls:data', agentId),
               redisClient.sRem('agents:busy', agentId),
               redisClient.sRem('agents:ringing', agentId),
               redisClient.hDel('agents:data', agentId),
               redisClient.zRem('agents:heartbeats', agentId),
            ]);
            console.log(`[evictStaleActiveCalls] 🧹 Evicted ghost (no heartbeat) from activecalls:data: ${agentId}`);
            evicted += 1;
            this.markDiagnostic('ghostEvicted');
         })
      );
      return evicted;
   }

   /**
    * Admin force-release: immediately clears an agent's call state and puts them
    * back into the available pool (or fully removes them if they have no agent data).
    * Used by the admin dashboard "Force Remove" button to fix ghost states.
    */
   async forceReleaseAgent(agentId) {
      const dataStr = await redisClient.hGet('agents:data', agentId);
      const data = dataStr ? JSON.parse(dataStr) : null;

      await Promise.all([
         redisClient.hDel('activecalls:data', agentId),
         redisClient.sRem('agents:busy', agentId),
         redisClient.sRem('agents:ringing', agentId),
      ]);

      if (data) {
         data.status = 'AVAILABLE';
         data.lastSeenAt = Date.now().toString();
         await redisClient.hSet('agents:data', agentId, JSON.stringify(data));
         if (data.campaignId) {
            const isPaused = await this.isAgentPaused(agentId);
            if (!isPaused) {
               await redisClient.zAdd(this.poolKey(data.campaignId, data.agencyId ?? null), { score: Date.now(), value: agentId });
            }
         }
         console.log(`[Admin] 🔓 Force-released agent ${agentId} → AVAILABLE`);
         return { action: 'released', agentId };
      }

      // No agent data at all — full remove
      await Promise.all([
         redisClient.hDel('agents:data', agentId),
         redisClient.del(`agent:heartbeat:${agentId}`),
         redisClient.zRem('agents:heartbeats', agentId),
      ]);
      console.log(`[Admin] ❌ Force-removed ghost agent ${agentId} (no agent data found)`);
      return { action: 'removed', agentId };
   }

   /**
    * Agent IDs on a campaign who are idle/listening (AVAILABLE only).
    * Skips agents ringing, on a call, in WRAP_UP, or with an active call record.
    */
   async getListeningAgentIdsForCampaign(campaignId) {
      const id = String(campaignId || '').trim();
      if (!id) return [];

      const [allAgentsRaw, ringing, busy, activeCallsRaw] = await Promise.all([
         redisClient.hGetAll('agents:data'),
         redisClient.sMembers('agents:ringing'),
         redisClient.sMembers('agents:busy'),
         redisClient.hGetAll('activecalls:data'),
      ]);
      const ringingSet = new Set(ringing || []);
      const busySet = new Set(busy || []);
      const ids = [];

      for (const [agentId, raw] of Object.entries(allAgentsRaw || {})) {
         try {
            const data = JSON.parse(raw);
            if (data.campaignId !== id) continue;
            if (data.status !== 'AVAILABLE') continue;
            if (ringingSet.has(agentId)) continue;
            if (busySet.has(agentId)) continue;
            if (activeCallsRaw?.[agentId]) continue;
            ids.push(agentId);
         } catch {
            /* ignore malformed agent data */
         }
      }
      return ids;
   }
}

module.exports = new AgentManager();
