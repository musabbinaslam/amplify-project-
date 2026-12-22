const agentManager = require('../services/agentManager');
const { redisClient } = require('../config/redis');
const { getBalance } = require('../services/walletService');
const { CAMPAIGN_CONFIG } = require('../config/pricing');
const socketRegistry = require('./socketRegistry');
const { isCampaignPaused } = require('../services/notificationService');
const { getUserDoc } = require('../services/userDataService');
const { validateAgentCampaignAccess } = require('../services/campaignAccessService');
const { normalizeAgencyId } = require('../utils/tenancy');
const { authenticateCallSocket, actingUid } = require('./socketAuth');

const HEARTBEAT_TTL_SECONDS = 35;

/** The mobile app asks for push presence: calls reach it by push while its socket is down. */
function wantsPushPresence(payload) {
    return payload?.client === 'mobile' && payload?.presence === 'push';
}

async function broadcastAgentCount(io) {
    if (typeof io.__lastAgentCount === 'undefined') io.__lastAgentCount = null;
    try {
        const count = await agentManager.getTotalAvailableCount();
        if (io.__lastAgentCount === count) return;
        io.__lastAgentCount = count;
        io.emit('stats:agent_count', count || 0);
    } catch {
        if (io.__lastAgentCount === 0) return;
        io.__lastAgentCount = 0;
        io.emit('stats:agent_count', 0);
    }
}

exports.setupCallSockets = (io) => {
    // Every connection proves who it is with a Firebase ID token (see socketAuth.js).
    // Handlers below act as that user and never as an id taken from a payload.
    io.use(authenticateCallSocket);

    io.on('connection', (socket) => {
        console.log(`🔌 WebRTC Socket Connected: ${socket.id}`);

        socket.on('notification:register', (payload = {}) => {
            const uid = actingUid(socket, payload?.uid, 'notification:register');
            if (!uid) return;
            socket.notificationUid = uid;
            socketRegistry.joinAgent(socket, uid);
        });

        socket.on('notification:unregister', () => {
            if (!socket.notificationUid) return;
            socketRegistry.leaveAgent(socket, socket.notificationUid);
            socket.notificationUid = null;
        });

        socket.on('agent:go_live', async (payload = {}) => {
            const { campaign, sessionId } = payload;
            const identity = actingUid(socket, payload.agentId, 'agent:go_live');
            if (!identity) {
                socket.emit('agent:go_live_error', {
                    code: 'IDENTITY_MISMATCH',
                    message: 'You can only go live as the account you are signed in to. Please sign in again.',
                });
                return;
            }
            const safeSessionId = String(sessionId || `${identity}-${Date.now()}`).trim();

            try {
                const userDoc = await getUserDoc(identity);
                if (userDoc?.flagged) {
                    socket.emit('agent:go_live_error', {
                        code: 'ACCOUNT_FLAGGED',
                        message: userDoc.flagReason
                            || 'Your account has been flagged. Contact admin@callsflow.io.',
                    });
                    return;
                }
                if (userDoc?.personaStatus !== 'verified') {
                    socket.emit('agent:go_live_error', {
                        code: 'PERSONA_UNVERIFIED',
                        message: 'Identity verification is required before taking calls.',
                    });
                    return;
                }

                const accessError = await validateAgentCampaignAccess(userDoc?.agencyId, campaign);
                if (accessError) {
                    socket.emit('agent:go_live_error', {
                        code: 'CAMPAIGN_FORBIDDEN',
                        message: accessError,
                    });
                    return;
                }
            } catch (err) {
                console.warn(`[Agency] Campaign access check failed for ${identity}:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'CAMPAIGN_ACCESS_ERROR',
                    message: 'Could not verify campaign access. Please try again.',
                });
                return;
            }

            try {
                if (await isCampaignPaused(campaign)) {
                    socket.emit('agent:go_live_error', {
                        code: 'CAMPAIGN_PAUSED',
                        message: 'This campaign is temporarily paused by admin. Please select another campaign.',
                    });
                    return;
                }
            } catch (err) {
                console.warn(`[CampaignControls] Failed pause check for ${campaign}:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'CAMPAIGN_PAUSE_CHECK_ERROR',
                    message: 'Could not verify campaign status. Please try again.',
                });
                return;
            }

            // ── Balance Gate ─────────────────────────────────────────────────
            try {
                const balanceCents = await getBalance(identity);
                const campaignPriceCents = CAMPAIGN_CONFIG[campaign] ? CAMPAIGN_CONFIG[campaign].price * 100 : 0;

                if (balanceCents < campaignPriceCents) {
                    console.log(`[Wallet] 🚫 Agent ${identity} blocked from going live — insufficient balance (has $${(balanceCents / 100).toFixed(2)}, needs $${(campaignPriceCents / 100).toFixed(2)})`);
                    socket.emit('agent:go_live_error', {
                        code: 'INSUFFICIENT_BALANCE',
                        message: `Your wallet balance ($${(balanceCents / 100).toFixed(2)}) is insufficient to take calls for this campaign (requires $${(campaignPriceCents / 100).toFixed(2)}). Please add credits before going live.`,
                        balance: balanceCents,
                    });
                    return;
                }
            } catch (err) {
                console.error(`[Wallet] Balance check failed for ${identity} — denying go-live:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'BALANCE_CHECK_ERROR',
                    message: 'Could not verify wallet balance. Please try again.',
                });
                return;
            }

            // Store session on socket — do NOT add to pool yet.
            // The frontend will emit agent:pool_ready AFTER the Twilio Device
            // is fully registered, preventing "Failed" outgoing dials.
            socket.agentId = identity;
            socket.agentSessionId = safeSessionId;
            socket.pushPresence = wantsPushPresence(payload);
            socket.pendingGoLivePayload = { ...payload, agentId: identity, sessionId: safeSessionId };

            // Join agent room so targeted emits work while device is initialising (multi-node safe)
            socketRegistry.joinAgent(socket, identity);

            // Acknowledge session — frontend proceeds to register Twilio Device
            socket.emit('agent:live_pending', {
                status: 'PENDING',
                identity,
                sessionId: safeSessionId,
            });
        });

        // ── Stage 2: Device is registered with Twilio — NOW enter the pool ──
        socket.on('agent:pool_ready', async () => {
            // Claim immediately so concurrent pool_ready emits cannot double-register.
            const payload = socket.pendingGoLivePayload;
            if (!payload || !socket.agentId) {
                // Ignore spurious events (e.g. double-fire)
                return;
            }
            socket.pendingGoLivePayload = null;

            try {
                if (await isCampaignPaused(payload.campaign)) {
                    socket.emit('agent:go_live_error', {
                        code: 'CAMPAIGN_PAUSED',
                        message: 'This campaign was paused by admin. Please select another campaign.',
                    });
                    return;
                }
            } catch (err) {
                console.warn(`[CampaignControls] Failed pool_ready pause check for ${payload.campaign}:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'CAMPAIGN_PAUSE_CHECK_ERROR',
                    message: 'Could not verify campaign status. Please try again.',
                });
                return;
            }

            let userDoc;
            try {
                userDoc = await getUserDoc(socket.agentId);
                if (userDoc?.flagged) {
                    socket.emit('agent:go_live_error', {
                        code: 'ACCOUNT_FLAGGED',
                        message: userDoc.flagReason
                            || 'Your account has been flagged. Contact admin@callsflow.io.',
                    });
                    return;
                }
            } catch (err) {
                console.warn(`[Socket] Flag check failed for ${socket.agentId}:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'FLAG_CHECK_ERROR',
                    message: 'Could not verify account status. Please try again.',
                });
                return;
            }

            // Always trust Firestore membership — never client payload.agencyId.
            const agencyId = normalizeAgencyId(userDoc?.agencyId);
            try {
                const accessError = await validateAgentCampaignAccess(agencyId, payload.campaign);
                if (accessError) {
                    socket.emit('agent:go_live_error', {
                        code: 'CAMPAIGN_FORBIDDEN',
                        message: accessError,
                    });
                    return;
                }
            } catch (err) {
                console.warn(`[Agency] pool_ready campaign access check failed for ${socket.agentId}:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'CAMPAIGN_ACCESS_ERROR',
                    message: 'Could not verify campaign access. Please try again.',
                });
                return;
            }

            // Re-check wallet — balance may have dropped between go_live and device ready.
            try {
                const balanceCents = await getBalance(socket.agentId);
                const campaignPriceCents = CAMPAIGN_CONFIG[payload.campaign]
                    ? CAMPAIGN_CONFIG[payload.campaign].price * 100
                    : 0;
                if (balanceCents < campaignPriceCents) {
                    socket.emit('agent:go_live_error', {
                        code: 'INSUFFICIENT_BALANCE',
                        message: `Your wallet balance ($${(balanceCents / 100).toFixed(2)}) is insufficient to take calls for this campaign (requires $${(campaignPriceCents / 100).toFixed(2)}). Please add credits before going live.`,
                        balance: balanceCents,
                    });
                    return;
                }
            } catch (err) {
                console.error(`[Wallet] pool_ready balance check failed for ${socket.agentId}:`, err.message);
                socket.emit('agent:go_live_error', {
                    code: 'BALANCE_CHECK_ERROR',
                    message: 'Could not verify wallet balance. Please try again.',
                });
                return;
            }

            console.log(`[Socket] Agent ${socket.agentId} pool_ready — agencyId=${agencyId || 'platform'}`);

            const registered = await agentManager.registerAgent(socket.agentId, {
                ...payload,
                agencyId,
            });

            // Update session ID from registrar (may have been normalised)
            socket.agentSessionId = registered?.sessionId || socket.agentSessionId;

            // Set initial heartbeat TTL
            await redisClient.setEx(
                `agent:heartbeat:${socket.agentId}`,
                HEARTBEAT_TTL_SECONDS,
                socket.agentSessionId,
            );
            await agentManager.setVoiceReady(
                socket.agentId,
                socket.agentSessionId,
                HEARTBEAT_TTL_SECONDS,
            );

            let pushPresenceExpiresAt = null;
            if (socket.pushPresence) {
                pushPresenceExpiresAt = await agentManager.enablePushPresence(
                    socket.agentId,
                    socket.agentSessionId,
                );
            }

            socket.emit('agent:live_confirmed', {
                status: 'AVAILABLE',
                identity: socket.agentId,
                sessionId: socket.agentSessionId,
                ...(pushPresenceExpiresAt ? { pushPresenceExpiresAt } : {}),
            });
            await broadcastAgentCount(io);
            console.log(`[Socket] ✅ Agent ${socket.agentId} entered pool after device:registered`);
        });



        // ── Mobile app reconnect: re-attach this socket to a push-presence session ──
        // The phone's socket drops whenever the app is backgrounded; the agent stays
        // in the pool through push presence. On return the app re-attaches here
        // instead of going live again (which would reset its place in the queue).
        socket.on('agent:resume', async (payload = {}) => {
            const agentId = actingUid(socket, payload?.agentId, 'agent:resume');
            const sessionId = String(payload?.sessionId || '').trim();
            const fail = (reason) => socket.emit('agent:resume_failed', { reason });
            if (!agentId) return fail(payload?.agentId ? 'forbidden' : 'invalid');
            if (!sessionId) return fail('invalid');
            try {
                const state = await agentManager.getAgentState(agentId);
                if (!state || String(state.sessionId || '') !== sessionId) return fail('not_live');
                if (!(await agentManager.getPushPresenceExpiry(agentId))) return fail('expired');

                socket.agentId = agentId;
                socket.agentSessionId = sessionId;
                socket.pushPresence = true;
                socket.pendingGoLivePayload = null;
                socketRegistry.joinAgent(socket, agentId);

                await agentManager.touchHeartbeat(agentId, sessionId, HEARTBEAT_TTL_SECONDS);
                await agentManager.setVoiceReady(agentId, sessionId, HEARTBEAT_TTL_SECONDS);
                const pushPresenceExpiresAt = await agentManager.enablePushPresence(agentId, sessionId);

                socket.emit('agent:resumed', {
                    status: state.status || 'AVAILABLE',
                    identity: agentId,
                    sessionId,
                    campaignId: state.campaignId || null,
                    pushPresenceExpiresAt,
                });
            } catch (err) {
                console.warn(`[Socket] agent:resume failed for ${agentId}:`, err.message);
                fail('error');
            }
        });

        const handleCallDelivered = async (payload = {}) => {
            const agentId = actingUid(socket, payload?.agentId || socket.agentId, 'agent:call_accepted');
            if (!agentId) return;
            try {
                await agentManager.confirmCallDelivered(agentId, {
                    callSid: payload.callSid,
                    from: payload.from,
                    to: payload.to,
                    campaignId: payload.campaignId,
                });
            } catch (e) {
                console.warn('[Socket] call delivery confirm failed:', e.message);
            }
        };

        socket.on('agent:call_incoming', async (payload = {}) => {
            const agentId = actingUid(socket, payload?.agentId || socket.agentId, 'agent:call_incoming');
            if (agentId) {
                try {
                    await agentManager.setAgentRinging(agentId);
                } catch (e) {
                    console.warn('[Socket] call incoming set ringing failed:', e.message);
                }
            }
        });

        socket.on('agent:call_accepted', handleCallDelivered);

        socket.on('agent:heartbeat', async (payload) => {
            const identity = actingUid(socket, payload?.agentId || socket.agentId, 'agent:heartbeat');
            const sessionFromClient = String(payload?.sessionId || '').trim();
            if (identity) {
                const out = await agentManager.touchHeartbeat(
                    identity,
                    sessionFromClient || socket.agentSessionId || null,
                    HEARTBEAT_TTL_SECONDS,
                );
                if (!out?.ok && out?.reason === 'session-mismatch') {
                    console.log(`[Presence] Ignoring stale heartbeat for ${identity} (session mismatch)`);
                } else if (out?.ok) {
                    await agentManager.setVoiceReady(
                        identity,
                        out.sessionId || socket.agentSessionId,
                        HEARTBEAT_TTL_SECONDS,
                    );
                    // An open, beating app proves the phone is reachable: push the expiry out.
                    if (socket.pushPresence && socket.agentId === identity) {
                        await agentManager.enablePushPresence(identity, out.sessionId || socket.agentSessionId);
                    }
                }
            }
        });

        socket.on('agent:release', async (payload = {}) => {
            if (socket.agentId) {
                const expectedSession = String(payload?.sessionId || socket.agentSessionId || '').trim() || null;
                // Always clear active-call record before releasing back to the pool.
                // Without this, the agent is re-added as AVAILABLE while activecalls:data
                // still has their entry — next routed call gets dropped immediately.
                await agentManager.clearActiveCall(socket.agentId);
                await agentManager.releaseAgent(socket.agentId, expectedSession);
                await broadcastAgentCount(io);
            }
        });

        // Browser-initiated WRAP_UP: fires the moment the call disconnects on the
        // agent's device — well before the Twilio webhook reaches the server.
        // Removes the agent from the routing pool immediately so no new call can
        // be routed to them while they are filling in the disposition form.
        // The Twilio webhook will call setAgentWrapUp again later (idempotent).
        socket.on('agent:wrap_up', async (payload = {}) => {
            if (socket.agentId) {
                const expectedSession = String(payload?.sessionId || socket.agentSessionId || '').trim() || null;
                const agentState = await agentManager.getAgentState(socket.agentId);
                if (expectedSession && agentState?.sessionId && agentState.sessionId !== expectedSession) {
                    console.log(`[Socket] Ignoring agent:wrap_up for ${socket.agentId} — session mismatch`);
                    return;
                }
                await agentManager.setAgentWrapUp(socket.agentId);
                console.log(`[Socket] ⚡ Agent ${socket.agentId} entered WRAP_UP via browser disconnect (fast path)`);
                await broadcastAgentCount(io);
            }
        });

        // Explicit go-offline (agent clicks "Go Offline" without closing the browser)
        // Removes them from the pool immediately rather than waiting for disconnect/heartbeat expiry
        socket.on('agent:go_offline', async (payload = {}) => {
            if (socket.agentId) {
                const expectedSession = String(payload?.sessionId || socket.agentSessionId || '').trim() || null;
                await agentManager.removeAgent(socket.agentId, expectedSession);
                socket.agentId = null;
                socket.agentSessionId = null;
                socket.pushPresence = false;
                await broadcastAgentCount(io);
                console.log(`[Socket] Agent went offline explicitly`);
                return;
            }
            // Mobile app on a fresh socket (the old one died in the background): it can
            // still end its own push-presence session by naming it exactly.
            const agentId = actingUid(socket, payload?.agentId, 'agent:go_offline');
            const sessionId = String(payload?.sessionId || '').trim();
            if (!agentId || !sessionId) return;
            try {
                const state = await agentManager.getAgentState(agentId);
                if (!state || String(state.sessionId || '') !== sessionId) return;
                if (!(await agentManager.getPushPresenceExpiry(agentId))) return;
                await agentManager.removeAgent(agentId, sessionId);
                await broadcastAgentCount(io);
                console.log(`[Socket] Mobile agent ${agentId} went offline explicitly`);
            } catch (err) {
                console.warn(`[Socket] mobile go_offline failed for ${agentId}:`, err.message);
            }
        });

        socket.on('disconnect', async () => {
            // Rooms are left automatically on disconnect — no leaveAgent needed.
            if (socket.agentId) {
                let keepForPush = false;
                if (socket.pushPresence) {
                    try {
                        const state = await agentManager.getAgentState(socket.agentId);
                        const sameSession = state
                            && String(state.sessionId || '') === String(socket.agentSessionId || '');
                        keepForPush = Boolean(sameSession)
                            && Boolean(await agentManager.getPushPresenceExpiry(socket.agentId));
                    } catch (err) {
                        console.warn(`[Socket] push presence check failed for ${socket.agentId}:`, err.message);
                    }
                }
                if (keepForPush) {
                    console.log(`[Socket] 📱 Agent ${socket.agentId} socket closed — staying live on push presence`);
                } else {
                    await agentManager.removeAgent(socket.agentId, socket.agentSessionId || null);
                }
            }
            socket.notificationUid = null;
            socket.agentSessionId = null;
            await broadcastAgentCount(io);
            console.log(`❌ WebRTC Socket Disconnected: ${socket.id}`);
        });
    });
};
