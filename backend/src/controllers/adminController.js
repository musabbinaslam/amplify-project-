const agentManager = require('../services/agentManager');
const { getRedisKeyPrefix } = require('../config/redis');
const { CAMPAIGN_CONFIG } = require('../config/pricing');
const phoneRouteService = require('../services/phoneRouteService');
const socketRegistry = require('../sockets/socketRegistry');
const {
  broadcastNotificationToAllUsers,
  setMaintenanceState,
  getMaintenanceState,
  listBroadcasts,
  updateBroadcast,
  revokeBroadcast,
  maintenanceDocRef,
  getCampaignControls: getCampaignControlsState,
  setCampaignPaused,
  notifyAgent,
} = require('../services/notificationService');
const admin = require('../config/firebaseAdmin');
const { getDb } = require('../config/firestoreDb');
const { mergeUserDoc, getUserDoc } = require('../services/userDataService');
const callLogService = require('../services/callLogService');
const { flagAgentAccount } = require('../services/agentFlagService');
const { generateExcelReport, streamPingExcelReport } = require('../services/excelExportService');
const { cached, invalidateNamespace, stableKey } = require('../utils/readCache');

const ANALYTICS_CACHE_TTL_SEC = 30;
const COACHING_CACHE_TTL_SEC = 120;
const READ_CONCURRENCY = 10;

function getCampaigns(campaignControls = null) {
  const pausedMap = campaignControls?.campaigns || {};
  return Object.entries(CAMPAIGN_CONFIG).map(([id, cfg]) => ({
    id,
    label: cfg.label,
    buffer: cfg.buffer,
    price: cfg.price,
    allowRefunds: cfg.allowRefunds,
    isRaw: cfg.isRaw === true,
    acaTransferEnabled: typeof cfg.acaTransferEnabled === 'boolean'
      ? cfg.acaTransferEnabled
      : id === 'aca_transfers',
    paused: Boolean(pausedMap[id]?.paused),
    pauseReason: pausedMap[id]?.reason || '',
  }));
}

/**
 * POST /admin/campaigns
 * Upsert (create or update) a campaign in the live system/pricing Firestore doc.
 * The onSnapshot listener in pricing.js immediately applies the change in-memory.
 */
const upsertCampaign = async (req, res) => {
  try {
    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database unavailable' });

    const { id, label, buffer, price, allowRefunds, isRaw, acaTransferEnabled } = req.body || {};

    // ── Validation ────────────────────────────────────────────────────────────
    if (!id || typeof id !== 'string' || !/^[a-z0-9_]+$/.test(id.trim())) {
      return res.status(400).json({ error: 'Invalid campaign ID. Use lowercase letters, numbers, and underscores only.' });
    }
    if (!label || typeof label !== 'string' || !label.trim()) {
      return res.status(400).json({ error: 'Label is required.' });
    }
    const bufferNum = Number(buffer);
    if (!Number.isFinite(bufferNum) || bufferNum < 0) {
      return res.status(400).json({ error: 'Buffer must be a non-negative number (seconds).' });
    }
    const priceNum = Number(price);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      return res.status(400).json({ error: 'Price must be a non-negative number.' });
    }

    const campaignId = id.trim().toLowerCase();
    const allowRefundsBool = typeof allowRefunds === 'boolean' ? allowRefunds : true;
    const isRawBool = typeof isRaw === 'boolean' ? isRaw : false;
    const acaTransferEnabledBool = typeof acaTransferEnabled === 'boolean'
      ? acaTransferEnabled
      : campaignId === 'aca_transfers';

    const isNew = !Object.prototype.hasOwnProperty.call(CAMPAIGN_CONFIG, campaignId);

    const ref = db.collection('system').doc('pricing');
    await ref.set(
      {
        campaigns: {
          [campaignId]: {
            label: label.trim(),
            buffer: bufferNum,
            price: priceNum,
            allowRefunds: allowRefundsBool,
            isRaw: isRawBool,
            acaTransferEnabled: acaTransferEnabledBool,
          },
        },
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedBy: req.user?.uid || null,
      },
      { merge: true }
    );

    console.log(`[Admin] Campaign "${campaignId}" ${isNew ? 'created' : 'updated'} by ${req.user?.uid}`);
    res.json({ success: true, isNew, campaign: { id: campaignId, label: label.trim(), buffer: bufferNum, price: priceNum, allowRefunds: allowRefundsBool, isRaw: isRawBool, acaTransferEnabled: acaTransferEnabledBool } });
  } catch (err) {
    console.error('[Admin] upsertCampaign error:', err.message);
    res.status(500).json({ error: 'Failed to save campaign' });
  }
};

/**
 * DELETE /admin/campaigns/:campaignId
 * Permanently removes a campaign from Firestore (system/pricing) and
 * campaign controls (system/campaignControls), then deletes it from the
 * in-memory CAMPAIGN_CONFIG so the change takes effect immediately.
 */
const deleteCampaign = async (req, res) => {
  try {
    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database unavailable' });

    const { campaignId } = req.params;
    const id = String(campaignId || '').trim().toLowerCase();
    if (!id) return res.status(400).json({ error: 'campaignId is required' });

    if (!Object.prototype.hasOwnProperty.call(CAMPAIGN_CONFIG, id)) {
      return res.status(404).json({ error: `Campaign "${id}" not found` });
    }

    // 1. Remove from Firestore system/pricing
    const pricingRef = db.collection('system').doc('pricing');
    await pricingRef.update({
      [`campaigns.${id}`]: admin.firestore.FieldValue.delete(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedBy: req.user?.uid || null,
    });

    // 2. Remove from Firestore system/campaignControls (best-effort)
    try {
      const controlsRef = db.collection('system').doc('campaignControls');
      await controlsRef.update({
        [`campaigns.${id}`]: admin.firestore.FieldValue.delete(),
      });
    } catch (_) { /* doc may not exist — safe to ignore */ }

    // 3. Remove from in-memory CAMPAIGN_CONFIG immediately
    delete CAMPAIGN_CONFIG[id];

    console.log(`[Admin] Campaign "${id}" deleted by ${req.user?.uid}`);
    res.json({ success: true, deleted: id });
  } catch (err) {
    console.error('[Admin] deleteCampaign error:', err.message);
    res.status(500).json({ error: 'Failed to delete campaign' });
  }
};

const patchAdminCallLogDisposition = async (req, res) => {
  const { uid, callLogId } = req.params;
  const { disposition } = req.body;
  if (!uid || !callLogId || typeof disposition !== 'string') {
    return res.status(400).json({ error: 'uid, callLogId, and disposition are required' });
  }

  try {
    const success = await callLogService.updateCallLogById(uid, callLogId, { disposition });
    if (!success) {
      return res.status(404).json({ error: 'Call log not found or failed to update' });
    }
    console.log(`[Admin] Call log ${callLogId} for user ${uid} disposition updated to ${disposition} by ${req.user?.uid || 'admin'}`);
    res.json({ success: true, message: 'Disposition updated' });
  } catch (err) {
    console.error('[Admin] patchAdminCallLogDisposition:', err.message);
    res.status(500).json({ error: 'Failed to update disposition' });
  }
};

function validateTz(tz) {
  if (!tz || typeof tz !== 'string') return null;
  try { Intl.DateTimeFormat(undefined, { timeZone: tz }); return tz; } catch { return null; }
}

function dateStrToUtcInTz(dateStr, endOfDay, tz) {
  if (!tz) {
    return new Date(`${dateStr}${endOfDay ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`);
  }
  const midday = new Date(`${dateStr}T12:00:00Z`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(midday).map((p) => [p.type, Number(p.value)]),
  );
  const offsetMs = (parts.hour * 3600 + parts.minute * 60 + parts.second - 12 * 3600) * 1000;
  const base = endOfDay
    ? new Date(`${dateStr}T23:59:59.999Z`)
    : new Date(`${dateStr}T00:00:00.000Z`);
  return new Date(base.getTime() - offsetMs);
}

function parseRange(query) {
  const tz = validateTz(query.tz);
  const now = new Date();
  const end = query.to ? dateStrToUtcInTz(query.to, true, tz) : now;
  const from = query.from
    ? dateStrToUtcInTz(query.from, false, tz)
    : new Date(end.getTime() - (6 * 24 * 60 * 60 * 1000));
  if (Number.isNaN(from.getTime()) || Number.isNaN(end.getTime()) || from > end) {
    throw new Error('Invalid date range');
  }
  return { from, end, tz };
}

function dayKey(isoLike, tz) {
  const d = new Date(isoLike);
  if (Number.isNaN(d.getTime())) return null;
  if (!tz) return d.toISOString().slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

function getCallCreatedAt(log) {
  if (typeof log.createdAt === 'string') return log.createdAt;
  if (log.createdAt?.toDate) return log.createdAt.toDate().toISOString();
  if (typeof log.timestamp === 'string') return log.timestamp;
  return null;
}

function mapRecentLogRow(r, extra = {}) {
  return {
    id: r.id,
    createdAt: r.createdAt,
    agentId: r.agentId,
    callSid: r.callSid || null,
    campaign: r.campaignLabel || r.campaign,
    duration: r.duration,
    status: r.status,
    isBillable: r.isBillable,
    cost: r.cost,
    disposition: r.disposition,
    recordingUrl: r.recordingUrl || null,
    recordingSid: r.recordingSid || null,
    refunded: Boolean(r.refunded),
    refundReason: r.refundReason || null,
    contestId: r.contestId || null,
    contestStatus: r.contestStatus || null,
    from: r.from || r.customerPhone || null,
    ...extra,
  };
}

function normalizeCall(doc) {
  const data = doc.data() || {};
  const createdAt = getCallCreatedAt(data);
  return {
    id: doc.id,
    agentId: data.agentId || null,
    callSid: data.callSid || null,
    campaign: data.campaign || 'unknown',
    campaignLabel: data.campaignLabel || data.campaign || 'unknown',
    status: data.status || 'unknown',
    duration: Number(data.duration || 0),
    isBillable: Boolean(data.isBillable),
    cost: Number(data.cost || 0),
    disposition: data.disposition || null,
    recordingUrl: data.recordingUrl || null,
    recordingSid: data.recordingSid || null,
    qaAudioReview: data.qaAudioReview
      ? {
          status: data.qaAudioReview.status || null,
          summary: data.qaAudioReview.summary || '',
          violations: Array.isArray(data.qaAudioReview.violations) ? data.qaAudioReview.violations : [],
        }
      : null,
    refunded: Boolean(data.refunded),
    refundReason: data.refundReason || null,
    contestId: data.contestId || null,
    contestStatus: data.contestStatus || null,
    from: data.from || null,
    createdAt,
  };
}

const CALL_ROW_FIELDS = [
  'agentId', 'callSid', 'campaign', 'campaignLabel', 'status', 'duration', 'isBillable', 'cost',
  'disposition', 'recordingUrl', 'recordingSid', 'qaAudioReview.status', 'qaAudioReview.summary',
  'qaAudioReview.violations', 'refunded', 'refundReason', 'contestId', 'contestStatus', 'from',
  'createdAt', 'timestamp',
];
const RANGE_PAGE_SIZE = 2000;
const RANGE_MAX_ROWS = 50000;
let rangeIndexMissing = false;

/**
 * All call logs created in [from, end] across every agent, via one paged
 * collection-group query (needs the callLogs.createdAt collection-group index).
 */
async function readLogsInRangeGroup(db, from, end) {
  const out = [];
  let last = null;
  while (out.length < RANGE_MAX_ROWS) {
    let q = db.collectionGroup('callLogs')
      .where('createdAt', '>=', from)
      .where('createdAt', '<=', end)
      .orderBy('createdAt', 'desc')
      .select(...CALL_ROW_FIELDS)
      .limit(RANGE_PAGE_SIZE);
    if (last) q = q.startAfter(last);
    // eslint-disable-next-line no-await-in-loop
    const snap = await q.get();
    snap.docs.forEach((doc) => {
      const row = normalizeCall(doc);
      if (!row.agentId) row.agentId = doc.ref.parent.parent?.id || null;
      if (row.createdAt) out.push(row);
    });
    if (snap.size < RANGE_PAGE_SIZE) break;
    last = snap.docs[snap.docs.length - 1];
  }
  if (out.length >= RANGE_MAX_ROWS) {
    console.warn(`[Admin] readLogsInRange hit ${RANGE_MAX_ROWS} row cap for ${from.toISOString()}..${end.toISOString()}`);
  }
  return out;
}

async function readLogsInRangeFanOut(db, from, end) {
  const fromMs = from.getTime();
  const endMs = end.getTime();
  const usersSnap = await db.collection('users').select().get();
  const out = [];
  const docs = usersSnap.docs || [];
  let cursor = 0;

  async function worker() {
    while (cursor < docs.length) {
      const idx = cursor;
      cursor += 1;
      const userDoc = docs[idx];
      // eslint-disable-next-line no-await-in-loop
      const callsSnap = await userDoc.ref
        .collection('callLogs')
        .orderBy('createdAt', 'desc')
        .select(...CALL_ROW_FIELDS)
        .limit(500)
        .get();
      callsSnap.docs.forEach((doc) => {
        const row = normalizeCall(doc);
        if (!row.agentId) row.agentId = userDoc.id;
        if (!row.createdAt) return;
        const t = new Date(row.createdAt).getTime();
        if (Number.isNaN(t)) return;
        if (t >= fromMs && t <= endMs) out.push(row);
      });
    }
  }

  const workers = Array.from(
    { length: Math.min(READ_CONCURRENCY, Math.max(1, docs.length)) },
    () => worker(),
  );
  await Promise.all(workers);

  return out;
}

async function readLogsInRange(from, end) {
  if (!admin) throw new Error('Database service unavailable');
  const db = getDb();
  if (!rangeIndexMissing) {
    try {
      return await readLogsInRangeGroup(db, from, end);
    } catch (err) {
      if (err?.code !== 9 && !/index/i.test(err?.message || '')) throw err;
      rangeIndexMissing = true;
      console.warn('[Admin] callLogs createdAt collection-group index missing; using per-user fan-out. Deploy firestore.indexes.json.');
    }
  }
  return readLogsInRangeFanOut(db, from, end);
}

function aggregateAnalytics(rows, from, end, tz) {
  const byDayMap = new Map();
  const byCampaign = new Map();
  const byAgent = new Map();
  let totalCalls = 0;
  let answeredCalls = 0;
  let missedCalls = 0;
  let billableCalls = 0;
  let totalDuration = 0;
  let totalCost = 0;

  rows.forEach((r) => {
    const dKey = dayKey(r.createdAt, tz);
    if (dKey) {
      if (!byDayMap.has(dKey)) {
        byDayMap.set(dKey, {
          day: dKey,
          totalCalls: 0,
          answeredCalls: 0,
          missedCalls: 0,
          billableCalls: 0,
          totalDuration: 0,
          totalCost: 0,
        });
      }
      const d = byDayMap.get(dKey);
      d.totalCalls += 1;
      if (r.status === 'completed') d.answeredCalls += 1;
      else d.missedCalls += 1;
      if (r.isBillable) d.billableCalls += 1;
      d.totalDuration += r.duration;
      d.totalCost += r.cost;
    }

    totalCalls += 1;
    if (r.status === 'completed') answeredCalls += 1;
    else missedCalls += 1;
    if (r.isBillable) billableCalls += 1;
    totalDuration += r.duration;
    totalCost += r.cost;

    const campaignId = r.campaign || 'unknown';
    if (!byCampaign.has(campaignId)) {
      byCampaign.set(campaignId, {
        campaign: campaignId,
        campaignLabel: r.campaignLabel || campaignId,
        calls: 0,
        answeredCalls: 0,
        billableCalls: 0,
        totalDuration: 0,
        totalCost: 0,
      });
    }
    const c = byCampaign.get(campaignId);
    c.calls += 1;
    if (r.status === 'completed') c.answeredCalls += 1;
    if (r.isBillable) c.billableCalls += 1;
    c.totalDuration += r.duration;
    c.totalCost += r.cost;

    const agentId = r.agentId || 'unknown';
    if (!byAgent.has(agentId)) {
      byAgent.set(agentId, {
        agentId,
        calls: 0,
        answeredCalls: 0,
        billableCalls: 0,
        totalDuration: 0,
        totalCost: 0,
      });
    }
    const a = byAgent.get(agentId);
    a.calls += 1;
    if (r.status === 'completed') a.answeredCalls += 1;
    if (r.isBillable) a.billableCalls += 1;
    a.totalDuration += r.duration;
    a.totalCost += r.cost;
  });

  const byDay = [...byDayMap.values()].sort((a, b) => a.day.localeCompare(b.day));
  const campaigns = [...byCampaign.values()]
    .map((r) => ({
      ...r,
      answerRate: r.calls ? Number((r.answeredCalls / r.calls).toFixed(4)) : 0,
      billableRate: r.calls ? Number((r.billableCalls / r.calls).toFixed(4)) : 0,
      avgHandleTime: r.calls ? Math.round(r.totalDuration / r.calls) : 0,
    }))
    .sort((a, b) => b.calls - a.calls);
  const agents = [...byAgent.values()]
    .map((r) => ({
      ...r,
      answerRate: r.calls ? Number((r.answeredCalls / r.calls).toFixed(4)) : 0,
      billableRate: r.calls ? Number((r.billableCalls / r.calls).toFixed(4)) : 0,
      avgHandleTime: r.calls ? Math.round(r.totalDuration / r.calls) : 0,
    }))
    .sort((a, b) => b.calls - a.calls);

  return {
    from: from.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    summary: {
      totalCalls,
      answeredCalls,
      missedCalls,
      billableCalls,
      totalDuration,
      totalCost,
      answerRate: totalCalls ? Number((answeredCalls / totalCalls).toFixed(4)) : 0,
      billableRate: totalCalls ? Number((billableCalls / totalCalls).toFixed(4)) : 0,
    },
    byDay,
    campaigns,
    agents,
  };
}

function cacheKey(from, end) {
  return `${from.toISOString().slice(0, 10)}|${end.toISOString().slice(0, 10)}`;
}

function enumerateDayKeys(from, end) {
  const keys = [];
  const cur = new Date(`${from.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const endKey = end.toISOString().slice(0, 10);
  while (cur.toISOString().slice(0, 10) <= endKey) {
    keys.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return keys;
}

function ratio(a, b) {
  return b ? Number((a / b).toFixed(4)) : 0;
}

const USER_META_FIELDS = [
  'fullName', 'displayName', 'name', 'agentName', 'firstName', 'lastName', 'email',
  'phoneNumber', 'phone', 'onboarding.phone', 'wallet.balance', 'flagged', 'flagReason', 'agencyId',
];

async function buildUserMetaMap(agentIds = []) {
  const ids = [...new Set((agentIds || []).filter(Boolean))];
  if (!ids.length) return new Map();
  const db = getDb();
  const refs = ids.map((id) => db.collection('users').doc(id));
  const snaps = await db.getAll(...refs, { fieldMask: USER_META_FIELDS });
  const map = new Map();
  snaps.forEach((snap) => {
    if (!snap.exists) return;
    const data = snap.data() || {};
    const firstLast = [data.firstName, data.lastName].filter(Boolean).join(' ').trim();
    const candidate =
      data.fullName ||
      data.displayName ||
      data.name ||
      data.agentName ||
      firstLast ||
      data.email ||
      null;
    const phone = data.phoneNumber || data.phone || data.onboarding?.phone || null;
    // Wallet balance is stored in CENTS at users/{uid}.wallet.balance.
    // null = no wallet doc found; 0 = real zero balance.
    const balanceCents = typeof data.wallet?.balance === 'number' ? data.wallet.balance : null;
    const flagged = data.flagged === true;
    const flagReason = data.flagReason || null;

    if (candidate || phone || balanceCents !== null || flagged) {
      map.set(snap.id, { name: candidate, phone, balanceCents, flagged, flagReason, agencyId: data.agencyId });
    }
  });
  const missing = ids.filter((id) => {
    const entry = map.get(id);
    return !entry || !entry.name || !entry.phone;
  });
  if (missing.length) {
    const authInfo = await fetchAuthInfo(missing);
    authInfo.forEach((u, uid) => {
      if (u.notFound) return;
      const existing = map.get(uid) || {};
      map.set(uid, {
        ...existing,
        name: existing.name || u.displayName || u.email || null,
        phone: existing.phone || u.phoneNumber || null,
        balanceCents: existing.balanceCents ?? null,
      });
    });
    missing.forEach((uid) => {
      const existing = map.get(uid) || {};
      if (!existing.name) existing.name = uid;
      map.set(uid, existing);
    });
  }
  return map;
}

function aggregateFromDailyDocs(docs, from, end) {
  const byDay = [];
  const campaignsMap = new Map();
  const agentsMap = new Map();
  const summary = {
    totalCalls: 0,
    answeredCalls: 0,
    missedCalls: 0,
    billableCalls: 0,
    totalDuration: 0,
    totalCost: 0,
    answerRate: 0,
    billableRate: 0,
  };

  docs.forEach((d) => {
    const data = d.data() || {};
    const day = data.day || d.id;
    const s = data.summary || {};
    const row = {
      day,
      totalCalls: Number(s.totalCalls || 0),
      answeredCalls: Number(s.answeredCalls || 0),
      missedCalls: Number(s.missedCalls || 0),
      billableCalls: Number(s.billableCalls || 0),
      totalDuration: Number(s.totalDuration || 0),
      totalCost: Number(s.totalCost || 0),
    };
    byDay.push(row);
    summary.totalCalls += row.totalCalls;
    summary.answeredCalls += row.answeredCalls;
    summary.missedCalls += row.missedCalls;
    summary.billableCalls += row.billableCalls;
    summary.totalDuration += row.totalDuration;
    summary.totalCost += row.totalCost;

    Object.entries(data.campaigns || {}).forEach(([campaignId, val]) => {
      const prev = campaignsMap.get(campaignId) || {
        campaign: campaignId,
        campaignLabel: val?.campaignLabel || campaignId,
        calls: 0,
        answeredCalls: 0,
        billableCalls: 0,
        totalDuration: 0,
        totalCost: 0,
      };
      prev.calls += Number(val?.calls || 0);
      prev.answeredCalls += Number(val?.answeredCalls || 0);
      prev.billableCalls += Number(val?.billableCalls || 0);
      prev.totalDuration += Number(val?.totalDuration || 0);
      prev.totalCost += Number(val?.totalCost || 0);
      campaignsMap.set(campaignId, prev);
    });
    Object.entries(data.agents || {}).forEach(([agentId, val]) => {
      const prev = agentsMap.get(agentId) || {
        agentId,
        calls: 0,
        answeredCalls: 0,
        billableCalls: 0,
        totalDuration: 0,
        totalCost: 0,
      };
      prev.calls += Number(val?.calls || 0);
      prev.answeredCalls += Number(val?.answeredCalls || 0);
      prev.billableCalls += Number(val?.billableCalls || 0);
      prev.totalDuration += Number(val?.totalDuration || 0);
      prev.totalCost += Number(val?.totalCost || 0);
      agentsMap.set(agentId, prev);
    });
  });

  summary.answerRate = ratio(summary.answeredCalls, summary.totalCalls);
  summary.billableRate = ratio(summary.billableCalls, summary.totalCalls);

  const campaigns = [...campaignsMap.values()]
    .map((r) => ({
      ...r,
      answerRate: ratio(r.answeredCalls, r.calls),
      billableRate: ratio(r.billableCalls, r.calls),
      avgHandleTime: r.calls ? Math.round(r.totalDuration / r.calls) : 0,
    }))
    .sort((a, b) => b.calls - a.calls);

  const agents = [...agentsMap.values()]
    .map((r) => ({
      ...r,
      answerRate: ratio(r.answeredCalls, r.calls),
      billableRate: ratio(r.billableCalls, r.calls),
      avgHandleTime: r.calls ? Math.round(r.totalDuration / r.calls) : 0,
    }))
    .sort((a, b) => b.calls - a.calls);

  return {
    from: from.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
    summary,
    byDay: byDay.sort((a, b) => a.day.localeCompare(b.day)),
    campaigns,
    agents,
    meta: {
      generatedAt: new Date().toISOString(),
      source: 'adminMetrics.daily',
      window: { from: from.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
    },
  };
}

function getMetricEntryById(bucket = {}, id = '') {
  const target = String(id || '').trim().toLowerCase();
  if (!target) return null;
  const direct = bucket[id];
  if (direct) return direct;
  const foundKey = Object.keys(bucket).find((k) => String(k).toLowerCase() === target);
  return foundKey ? bucket[foundKey] : null;
}

function buildDrilldownFromDailyDocs(type, id, docs = []) {
  const byDay = [];
  const outcomes = { completed: 0, missed: 0, billable: 0 };
  docs
    .sort((a, b) => String(a.id || '').localeCompare(String(b.id || '')))
    .forEach((d) => {
      const data = d.data() || {};
      const day = data.day || d.id;
      const bucket = type === 'campaign' ? (data.campaigns || {}) : (data.agents || {});
      const entry = getMetricEntryById(bucket, id);
      if (!entry) return;
      const calls = Number(entry.calls || 0);
      const answered = Number(entry.answeredCalls || 0);
      const billable = Number(entry.billableCalls || 0);
      if (calls <= 0) return;
      byDay.push({
        day,
        calls,
        answerRate: ratio(answered, calls),
        billableRate: ratio(billable, calls),
      });
      outcomes.completed += answered;
      outcomes.missed += Math.max(0, calls - answered);
      outcomes.billable += billable;
    });
  const totalCalls = byDay.reduce((acc, row) => acc + row.calls, 0);
  return {
    summary: {
      calls: totalCalls,
      answerRate: ratio(outcomes.completed, totalCalls),
      billableRate: ratio(outcomes.billable, totalCalls),
    },
    outcomes,
    trend: byDay,
    rowCount: totalCalls,
  };
}

async function readAllCoachingRows() {
  if (!admin) throw new Error('Database service unavailable');
  const db = getDb();
  const planSnaps = await db.collectionGroup('aiCoachingPlan').get();
  const plansByUid = new Map();
  planSnaps.docs.forEach((d) => {
    const userRef = d.ref.parent.parent;
    if (d.id === 'current' && userRef && userRef.parent.id === 'users') plansByUid.set(userRef.id, d);
  });
  const docs = plansByUid.size
    ? await db.getAll(...[...plansByUid.keys()].map((uid) => db.collection('users').doc(uid)), {
      fieldMask: ['fullName', 'name', 'email'],
    }).then((snaps) => snaps.filter((d) => d.exists))
    : [];
  const rows = [];
  let cursor = 0;

  function metricTs(data = {}) {
    if (data.updatedAt?.toDate) return data.updatedAt.toDate().getTime();
    if (typeof data.dayKey === 'string') return new Date(`${data.dayKey}T23:59:59.999Z`).getTime();
    return 0;
  }

  async function worker() {
    while (cursor < docs.length) {
      const idx = cursor;
      cursor += 1;
      const userDoc = docs[idx];
      // eslint-disable-next-line no-await-in-loop
      const planSnap = plansByUid.get(userDoc.id);
      if (!planSnap) continue;
      // eslint-disable-next-line no-await-in-loop
      const [tasksSnap, metricsSnap] = await Promise.all([
        userDoc.ref.collection('aiCoachingPlan').doc('current').collection('tasks').get(),
        userDoc.ref.collection('aiCoachingPlan').doc('current').collection('metrics').limit(14).get(),
      ]);
      const userData = userDoc.data() || {};
      const plan = planSnap.data() || {};
      const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
      const totalTasks = tasks.length;
      const completedTasks = tasks.filter((t) => t.status === 'completed').length;
      const completionRate = totalTasks ? completedTasks / totalTasks : 0;
      const metrics = metricsSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() || {}) }))
        .sort((a, b) => metricTs(b) - metricTs(a));
      const recent = metrics.slice(0, 7).map((m) => Number(m.overallScore || 0));
      const prior = metrics.slice(7, 14).map((m) => Number(m.overallScore || 0));
      const recentAvg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
      const priorAvg = prior.length ? prior.reduce((a, b) => a + b, 0) / prior.length : recentAvg;
      const scoreDelta = Math.round(recentAvg - priorAvg);
      const risk = completionRate < 0.4 && recentAvg < 70 ? 'high' : completionRate < 0.65 ? 'medium' : 'low';
      const riskReasons = [];
      if (completionRate < 0.4) riskReasons.push('Low task completion');
      if (recentAvg < 70) riskReasons.push('Low recent coaching score');
      if (scoreDelta < 0) riskReasons.push('Negative trend vs prior period');
      if (!riskReasons.length) riskReasons.push('No acute blockers detected');
      const trendPoints = metrics
        .slice(0, 14)
        .map((m) => ({
          day: String(m.dayKey || '').slice(5),
          score: Number(m.overallScore || 0),
          callCount: Number(m.callCount || 0),
        }))
        .filter((p) => p.day)
        .reverse();
      rows.push({
        uid: userDoc.id,
        name: userData.fullName || userData.name || userData.email || userDoc.id,
        email: userData.email || '',
        status: plan.status || 'active',
        focusAreas: Array.isArray(plan.focusAreas) ? plan.focusAreas : [],
        totalTasks,
        completedTasks,
        completionRate: Number(completionRate.toFixed(4)),
        recentScoreAvg: Math.round(recentAvg),
        scoreDelta,
        risk,
        riskReasons,
        trendPoints,
        updatedAt: plan.updatedAt?.toDate ? plan.updatedAt.toDate().toISOString() : null,
      });
    }
  }
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, Math.max(1, docs.length)) }, () => worker()));
  return rows;
}

async function readCoachingRows(query = {}) {
  const { value: rows } = await cached('coaching', 'rows', COACHING_CACHE_TTL_SEC, readAllCoachingRows);
  const qStatus = String(query.status || '').trim().toLowerCase();
  const qRisk = String(query.risk || '').trim().toLowerCase();
  const qSearch = String(query.search || '').trim().toLowerCase();
  return rows.filter((row) => {
    if (qStatus && qStatus !== 'all' && String(row.status || '').toLowerCase() !== qStatus) return false;
    if (qRisk && qRisk !== 'all' && String(row.risk || '').toLowerCase() !== qRisk) return false;
    if (qSearch && !(`${row.name} ${row.email}`.toLowerCase().includes(qSearch))) return false;
    return true;
  });
}

async function computeAnalyticsBundle(from, end, tz) {
  const db = getDb();
  const keys = enumerateDayKeys(from, end);
  const dayRefs = keys.map((k) => db.collection('adminMetrics').doc('daily').collection('days').doc(k));
  const snaps = await db.getAll(...dayRefs);
  const existing = snaps.filter((s) => s.exists);
  let payload;
  const durationMs = end.getTime() - from.getTime();
  const isShortQuery = durationMs <= 2 * 24 * 3600 * 1000; // <= 48 hours

  // Only use pre-aggregated daily docs if the query aligns with UTC or is a long multi-day trend
  // For "Today" / "Yesterday" queries in local timezones, always read raw logs to prevent boundary leaks.
  if (existing.length > 0 && (!tz || tz === 'UTC' || !isShortQuery)) {
    payload = aggregateFromDailyDocs(existing, from, end);
  } else {
    const rows = await readLogsInRange(from, end);
    payload = {
      ...aggregateAnalytics(rows, from, end, tz),
      meta: {
        generatedAt: new Date().toISOString(),
        source: 'firestore.users.callLogs.fanout',
        window: { from: from.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
      },
    };
  }
  const metaMap = await buildUserMetaMap((payload.agents || []).map((a) => a.agentId));
  return {
    ...payload,
    agents: (payload.agents || []).map((a) => ({
      ...a,
      agentName: metaMap.get(a.agentId)?.name || a.agentId,
      phone: metaMap.get(a.agentId)?.phone || null,
      walletBalanceCents: metaMap.get(a.agentId)?.balanceCents ?? null,
      flagged: metaMap.get(a.agentId)?.flagged || false,
      flagReason: metaMap.get(a.agentId)?.flagReason || null,
    })),
  };
}

async function getAnalyticsBundle(req, res) {
  try {
    const { from, end, tz } = parseRange(req.query || {});
    const { value, hit, ageMs } = await cached(
      'callMetrics',
      `bundle|${cacheKey(from, end)}|${tz || 'UTC'}`,
      ANALYTICS_CACHE_TTL_SEC,
      () => computeAnalyticsBundle(from, end, tz),
    );
    res.json({
      ...value,
      cached: hit,
      meta: {
        ...(value.meta || {}),
        generatedAt: value.meta?.generatedAt || new Date().toISOString(),
        cacheAgeMs: ageMs,
      },
    });
  } catch (err) {
    console.error('[Admin] getAnalyticsBundle:', err.message);
    const status = err.message === 'Invalid date range' ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to load analytics bundle' });
  }
}

const SIGNUP_ANALYTICS_MAX = 5000;

/**
 * GET /api/admin/signup-analytics?from&to&tz
 * New signups in range grouped by onboarding vertical, with the call spend
 * those new agents generated in the same range and a daily trend.
 */
async function getSignupAnalytics(req, res) {
  try {
    const { from, end, tz } = parseRange(req.query || {});
    const { aggregateSignups } = require('../services/signupAnalyticsService');
    const { value, hit, ageMs } = await cached(
      'signupMetrics',
      `signups|${cacheKey(from, end)}|${tz || 'UTC'}`,
      ANALYTICS_CACHE_TTL_SEC,
      async () => {
        const db = getDb();
        if (!db) throw new Error('Database unavailable');
        const snap = await db.collection('users')
          .where('onboarding.completedAt', '>=', from.toISOString())
          .where('onboarding.completedAt', '<=', end.toISOString())
          .select('onboarding.verticals', 'onboarding.completedAt')
          .limit(SIGNUP_ANALYTICS_MAX)
          .get();
        const users = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

        // Reuse the (cached) analytics bundle for per-agent spend in the same range.
        const { value: bundle } = await cached(
          'callMetrics',
          `bundle|${cacheKey(from, end)}|${tz || 'UTC'}`,
          ANALYTICS_CACHE_TTL_SEC,
          () => computeAnalyticsBundle(from, end, tz),
        );
        const spendByAgent = new Map(
          (bundle?.agents || []).map((a) => [a.agentId, Number(a.totalCost) || 0]),
        );

        return {
          ...aggregateSignups({
            users,
            spendByAgent,
            fromKey: dayKey(from, tz),
            toKey: dayKey(end, tz),
            tz,
          }),
          meta: {
            generatedAt: new Date().toISOString(),
            source: 'firestore.users.onboarding',
            truncated: snap.size >= SIGNUP_ANALYTICS_MAX,
          },
        };
      },
    );
    res.json({
      ...value,
      cached: hit,
      meta: { ...(value.meta || {}), cacheAgeMs: ageMs },
    });
  } catch (err) {
    console.error('[Admin] getSignupAnalytics:', err.message);
    const status = err.message === 'Invalid date range' ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to load signup analytics' });
  }
}

async function getOverviewLite(req, res) {
  try {
    const campaignControls = await getCampaignControlsState();
    const db = getDb();
    const usersCountPromise = db
      ? cached('users', 'signupCount', 60, async () => {
        const agg = await db.collection('users').count().get();
        return agg.data().count;
      }).then(({ value }) => ({ size: value })).catch(() => ({ size: 0 }))
      : Promise.resolve({ size: 0 });
    const [overview, activeCalls, usersCountSnap, pausedAgentsArr] = await Promise.all([
      agentManager.getOverview(null),
      agentManager.listActiveCalls(null),
      usersCountPromise,
      agentManager.getPausedAgents(),
    ]);
    const pausedSet = new Set(pausedAgentsArr || []);
    const routingDiagnostics = agentManager.getRoutingDiagnostics
      ? agentManager.getRoutingDiagnostics()
      : null;
    const metaMap = await buildUserMetaMap([
      ...(overview.agents || []).map((a) => a.id),
      ...activeCalls.map((c) => c.agentId),
    ]);
    res.json({
      totalAgents: overview.totalAgents || 0,
      totalSignups: usersCountSnap?.size ?? 0,
      agents: (overview.agents || []).map((a) => ({
        ...a,
        displayName: metaMap.get(a.id)?.name || a.id,
        phone: metaMap.get(a.id)?.phone || null,
        flagged: metaMap.get(a.id)?.flagged || false,
        flagReason: metaMap.get(a.id)?.flagReason || null,
        // Prefer Redis tenant (live presence) over Firestore — overview used to wipe Redis agencyId.
        agencyId: a.agencyId ?? metaMap.get(a.id)?.agencyId ?? null,
        paused: pausedSet.has(a.id),
        status: pausedSet.has(a.id) ? 'PAUSED' : a.status,
      })),
      pool: overview.pool || { available: [], ringing: [], busy: [] },
      byCampaign: overview.byCampaign || {},
      campaigns: getCampaigns(campaignControls),
      live: {
        activeCalls: activeCalls.length,
        generatedAt: new Date().toISOString(),
        source: 'redis.activeCalls',
        rowCount: activeCalls.length,
      },
      meta: {
        generatedAt: new Date().toISOString(),
        source: 'redis.agentPool+activeCalls',
        redisKeyPrefix: getRedisKeyPrefix() || null,
      },
      routingDiagnostics,
      liveCalls: activeCalls.map((row) => ({
        ...row,
        agentName: metaMap.get(row.agentId)?.name || row.agentId,
        phone: metaMap.get(row.agentId)?.phone || null,
        agencyId: row.agencyId ?? metaMap.get(row.agentId)?.agencyId ?? null,
      })),
    });
  } catch (err) {
    console.error('[Admin] getOverviewLite:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load overview lite' });
  }
}

async function listDids(req, res) {
  try {
    const routes = await phoneRouteService.listPhoneRoutes();
    res.json({ dids: routes });
  } catch (err) {
    console.error('[Admin] listDids:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load phone routes' });
  }
}

async function createDid(req, res) {
  try {
    const { phoneE164, campaignId, label, active, agencyId } = req.body || {};
    const row = await phoneRouteService.createPhoneRoute({
      phoneE164,
      campaignId,
      label,
      active,
      agencyId: agencyId || null,
    });
    res.status(201).json(row);
  } catch (err) {
    console.error('[Admin] createDid:', err.message);
    res.status(400).json({ error: err.message || 'Failed to create route' });
  }
}

async function patchDid(req, res) {
  try {
    const { id } = req.params;
    const row = await phoneRouteService.updatePhoneRoute(id, req.body || {});
    res.json(row);
  } catch (err) {
    console.error('[Admin] patchDid:', err.message);
    const status = err.message === 'Route not found' ? 404 : 400;
    res.status(status).json({ error: err.message || 'Failed to update route' });
  }
}

async function deleteDid(req, res) {
  try {
    const { id } = req.params;
    const out = await phoneRouteService.deletePhoneRoute(id);
    res.json(out);
  } catch (err) {
    console.error('[Admin] deleteDid:', err.message);
    const status = err.message === 'Route not found' ? 404 : 400;
    res.status(status).json({ error: err.message || 'Failed to delete route' });
  }
}

async function getLiveCalls(req, res) {
  try {
    const rows = await agentManager.listActiveCalls(null);
    const metaMap = await buildUserMetaMap(rows.map((r) => r.agentId));
    res.json({
      rows: rows.map((r) => ({
        ...r,
        agentName: metaMap.get(r.agentId)?.name || r.agentId,
        phone: metaMap.get(r.agentId)?.phone || null,
      })),
      meta: {
        generatedAt: new Date().toISOString(),
        source: 'redis.activeCalls',
        rowCount: rows.length,
      },
    });
  } catch (err) {
    console.error('[Admin] getLiveCalls:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load live calls' });
  }
}

async function kickAgentOfflineForCampaignPause(agentId) {
  await agentManager.removeAgent(agentId);
  await socketRegistry.emitToAgent(agentId, 'agent:forced_offline', {
    reason: 'campaign_paused',
    message: 'This campaign was paused by an admin. You have been taken offline. Go live on another campaign when ready.',
  });
  await notifyAgent(agentId, {
    type: 'personal',
    title: 'Campaign paused',
    body: 'Your campaign was paused by an admin. You are now offline.',
    priority: 'high',
  });
}

async function forceRemoveAgent(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId || !agentId.trim()) {
      return res.status(400).json({ error: 'agentId is required' });
    }
    const id = agentId.trim();
    // Forcefully remove the agent from the pool and clear all their state
    await agentManager.removeAgent(id);

    // Notify the agent's browser immediately so Take Calls UI goes offline
    await socketRegistry.emitToAgent(id, 'agent:forced_offline', {
      reason: 'admin_removed',
      message: 'An admin removed you from the call pool. Go live again when you are ready to take calls.',
    });

    await notifyAgent(id, {
      type: 'personal',
      title: 'Removed from call pool',
      body: 'An admin removed you from the active pool. You are now offline.',
      priority: 'high',
    });

    const adminUid = req.user?.uid || 'unknown';
    console.log(`[Admin] 🚨 Force-removed agent ${id} by admin ${adminUid}`);
    res.json({ success: true, agentId: id, action: 'removed' });
  } catch (err) {
    console.error('[Admin] forceRemoveAgent:', err.message);
    res.status(500).json({ error: 'Failed to remove agent' });
  }
}

async function getAllUsers(req, res) {
  try {
    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database unavailable' });
    const snap = await db.collection('users').select(
      'fullName', 'displayName', 'name', 'agentName', 'firstName', 'lastName',
      'email', 'role', 'agencyId', 'managedAgents', 'settings.mock',
    ).get();
    const users = [];
    const missing = [];
    snap.docs.forEach((doc) => {
      const data = doc.data() || {};
      const firstLast = [data.firstName, data.lastName].filter(Boolean).join(' ').trim();
      const name =
        data.fullName ||
        data.displayName ||
        data.name ||
        data.agentName ||
        firstLast ||
        firstLast ||
        data.email ||
        null;
      users.push({
        uid: doc.id,
        name,
        email: data.email || null,
        role: data.role || 'agent',
        agencyId: data.agencyId ?? null,
        managedAgents: Array.isArray(data.managedAgents) ? data.managedAgents : [],
        authMissing: false,
        isMock: Boolean(data.settings?.mock),
      });
      if (!name || !data.email) missing.push(doc.id);
    });

    // Backfill display names from Firebase Auth for users with no Firestore name.
    if (missing.length && admin) {
      const byId = new Map(users.map((u) => [u.uid, u]));
      const authInfo = await fetchAuthInfo(missing);
      authInfo.forEach((u, uid) => {
        const entry = byId.get(uid);
        if (!entry) return;
        if (u.notFound) {
          entry.authMissing = true;
          return;
        }
        const authName = u.displayName || u.email || null;
        if (authName && authName !== uid) {
          entry.name = entry.name || authName;
        }
        if (!entry.email && u.email) entry.email = u.email;
      });
    }
    users.forEach((u) => {
      if (u.name === u.uid) u.name = null;
    });
    users.sort((a, b) => String(a.name).localeCompare(String(b.name)));

    res.json({ users });
  } catch (err) {
    console.error('[Admin] getAllUsers:', err.message);
    res.status(500).json({ error: 'Failed to list users' });
  }
}

const AUTH_INFO_TTL_MS = 10 * 60_000;
const authInfoCache = new Map();

/** Firebase Auth profile lookups, cached per uid so directory endpoints don't hit Auth on every request. */
async function fetchAuthInfo(uids = []) {
  const out = new Map();
  const now = Date.now();
  const missing = [];
  uids.forEach((uid) => {
    const hit = authInfoCache.get(uid);
    if (hit && hit.expiresAt > now) out.set(uid, hit.info);
    else missing.push(uid);
  });
  if (!missing.length || !admin) return out;
  for (let i = 0; i < missing.length; i += 100) {
    const chunk = missing.slice(i, i + 100);
    // eslint-disable-next-line no-await-in-loop
    const res = await admin.auth().getUsers(chunk.map((uid) => ({ uid })));
    res.users.forEach((u) => {
      const info = {
        displayName: u.displayName || null,
        email: u.email || null,
        phoneNumber: u.phoneNumber || null,
        creationTime: u.metadata?.creationTime || null,
        notFound: false,
      };
      authInfoCache.set(u.uid, { info, expiresAt: now + AUTH_INFO_TTL_MS });
      out.set(u.uid, info);
    });
    (res.notFound || []).forEach((row) => {
      const info = { notFound: true };
      authInfoCache.set(row.uid, { info, expiresAt: now + AUTH_INFO_TTL_MS });
      out.set(row.uid, info);
    });
  }
  if (authInfoCache.size > 20_000) authInfoCache.clear();
  return out;
}

function resolveUserDisplayName(data = {}, fallbackId = null) {
  const firstLast = [data.firstName, data.lastName].filter(Boolean).join(' ').trim();
  return (
    data.fullName ||
    data.displayName ||
    data.name ||
    data.agentName ||
    firstLast ||
    data.email ||
    fallbackId ||
    null
  );
}

function toIsoMaybe(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value.toDate) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return null;
}

/**
 * GET /admin/agents — every signed-up user with profile + call stats for the date range.
 * Unlike analytics-bundle, agents with zero calls in-range are still returned.
 */
async function listAgentsDirectory(req, res) {
  try {
    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database unavailable' });

    const { from, end, tz } = parseRange(req.query || {});
    const [usersSnap, statsPayload, pausedAgentsArr] = await Promise.all([
      db.collection('users').select(
        'fullName', 'displayName', 'name', 'agentName', 'firstName', 'lastName',
        'email', 'phoneNumber', 'phone', 'onboarding.phone', 'role', 'agencyId',
        'flagged', 'flagReason', 'wallet.balance', 'createdAt', 'createdAtIso', 'settings.mock',
      ).get(),
      cached('callMetrics', `agentStats|${cacheKey(from, end)}|${tz || 'UTC'}`, ANALYTICS_CACHE_TTL_SEC, async () => {
        const keys = enumerateDayKeys(from, end);
        if (!keys.length) {
          return { agents: [] };
        }
        const dayRefs = keys.map((k) => db.collection('adminMetrics').doc('daily').collection('days').doc(k));
        const snaps = await db.getAll(...dayRefs);
        const existing = snaps.filter((s) => s.exists);
        if (existing.length > 0) {
          const agg = aggregateFromDailyDocs(existing, from, end);
          return { agents: agg.agents || [] };
        }
        const rows = await readLogsInRange(from, end);
        const agg = aggregateAnalytics(rows, from, end, tz);
        return { agents: agg.agents || [] };
      }).then(({ value }) => value),
      agentManager.getPausedAgents(),
    ]);

    const pausedAgentsSet = new Set(pausedAgentsArr || []);

    const statsById = new Map(
      (statsPayload.agents || []).map((row) => [row.agentId, row]),
    );

    const agents = [];
    const needAuthBackfill = [];

    usersSnap.docs.forEach((doc) => {
      const data = doc.data() || {};
      const stats = statsById.get(doc.id) || {};
      const name = resolveUserDisplayName(data, null);
      const email = data.email || null;
      const phone = data.phoneNumber || data.phone || data.onboarding?.phone || null;
      const calls = Number(stats.calls || 0);
      const answeredCalls = Number(stats.answeredCalls || 0);
      const billableCalls = Number(stats.billableCalls || 0);
      const totalDuration = Number(stats.totalDuration || 0);
      const totalCost = Number(stats.totalCost || 0);
      agents.push({
        agentId: doc.id,
        agentName: name,
        email,
        phone,
        role: data.role || 'agent',
        agencyId: data.agencyId ?? null,
        flagged: data.flagged === true,
        flagReason: data.flagReason || null,
        paused: pausedAgentsSet.has(doc.id),
        walletBalanceCents: typeof data.wallet?.balance === 'number' ? data.wallet.balance : null,
        createdAt: toIsoMaybe(data.createdAt) || toIsoMaybe(data.createdAtIso) || null,
        isMock: Boolean(data.settings?.mock),
        calls,
        answeredCalls,
        billableCalls,
        totalDuration,
        totalCost,
        answerRate: ratio(answeredCalls, calls),
        billableRate: ratio(billableCalls, calls),
        avgHandleTime: calls ? Math.round(totalDuration / calls) : 0,
      });
      if (!name || !email || !phone) needAuthBackfill.push(doc.id);
    });

    if (needAuthBackfill.length && admin) {
      const byId = new Map(agents.map((a) => [a.agentId, a]));
      const authInfo = await fetchAuthInfo(needAuthBackfill);
      authInfo.forEach((u, uid) => {
        const entry = byId.get(uid);
        if (!entry || u.notFound) return;
        if (!entry.agentName) entry.agentName = u.displayName || u.email || null;
        if (!entry.email && u.email) entry.email = u.email;
        if (!entry.phone && u.phoneNumber) entry.phone = u.phoneNumber;
        if (!entry.createdAt && u.creationTime) {
          entry.createdAt = new Date(u.creationTime).toISOString();
        }
      });
    }

    agents.forEach((a) => {
      if (!a.agentName || a.agentName === a.agentId) a.agentName = a.email || a.agentId;
    });

    // Default high → low by calls, then cost, then name
    agents.sort((a, b) => {
      if (b.calls !== a.calls) return b.calls - a.calls;
      if (b.totalCost !== a.totalCost) return b.totalCost - a.totalCost;
      return String(a.agentName || '').localeCompare(String(b.agentName || ''));
    });

    res.json({
      agents,
      total: agents.length,
      meta: {
        generatedAt: new Date().toISOString(),
        window: {
          from: from.toISOString().slice(0, 10),
          to: end.toISOString().slice(0, 10),
        },
        source: 'firestore.users+adminMetrics',
      },
    });
  } catch (err) {
    console.error('[Admin] listAgentsDirectory:', err.message);
    const status = err.message === 'Invalid date range' ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to list agents' });
  }
}

const managerTeamService = require('../services/managerTeamService');

async function listManagerTeams(req, res) {
  try {
    const managers = await managerTeamService.listManagerTeams(req.query || {});
    res.json({ managers });
  } catch (err) {
    console.error('[Admin] listManagerTeams:', err.message);
    const status = err.message === 'Invalid date range' ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to list manager teams' });
  }
}

async function getManagerTeam(req, res) {
  try {
    const uid = String(req.params.uid || '').trim();
    if (!uid) return res.status(400).json({ error: 'uid is required' });
    const team = await managerTeamService.getManagerTeam(uid, req.query || {});
    if (!team) return res.status(404).json({ error: 'Manager team not found' });
    res.json(team);
  } catch (err) {
    console.error('[Admin] getManagerTeam:', err.message);
    const status = err.message === 'Invalid date range' ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to load manager team' });
  }
}

async function patchManagerSettings(req, res) {
  try {
    const uid = String(req.params.uid || '').trim();
    if (!uid) return res.status(400).json({ error: 'uid is required' });

    const { role, managedAgents, teamName } = req.body || {};
    if (!['agent', 'manager'].includes(role)) {
      return res.status(400).json({ error: "role must be 'agent' or 'manager'" });
    }
    if (managedAgents != null && !Array.isArray(managedAgents)) {
      return res.status(400).json({ error: 'managedAgents must be an array of user UIDs' });
    }
    if (teamName != null && typeof teamName !== 'string') {
      return res.status(400).json({ error: 'teamName must be a string' });
    }

    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database unavailable' });

    const targetRef = db.collection('users').doc(uid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) return res.status(404).json({ error: 'User not found' });

    const existing = targetSnap.data() || {};
    const existingRole = String(existing.role || 'agent');
    const PROTECTED_PLATFORM_ROLES = new Set(['admin', 'qa', 'support']);

    if (PROTECTED_PLATFORM_ROLES.has(existingRole)) {
      return res.status(403).json({
        error: 'Platform admin, QA, and support accounts cannot be assigned as manager team leads or demoted through manager settings.',
      });
    }

    // Sanitize the allowlist: unique, truthy, and exclude self-management.
    const cleanedAgents = role === 'manager'
      ? [...new Set((managedAgents || []).filter((id) => typeof id === 'string' && id.trim() && id !== uid))]
      : [];

    // Validate the allowlist refers to real user docs (prevents typos / stale UIDs).
    if (cleanedAgents.length) {
      const refs = cleanedAgents.map((id) => db.collection('users').doc(id));
      const snaps = await db.getAll(...refs);
      const invalid = snaps.filter((s) => !s.exists).map((s) => s.id);
      if (invalid.length) {
        return res.status(400).json({ error: `Unknown agent UID(s): ${invalid.join(', ')}` });
      }
      const protectedMembers = snaps
        .filter((s) => s.exists && PROTECTED_PLATFORM_ROLES.has(String(s.data()?.role || '')))
        .map((s) => s.id);
      if (protectedMembers.length) {
        return res.status(403).json({
          error: 'Platform admin and QA accounts cannot be added to a manager team.',
        });
      }
    }

    const { FieldValue } = admin.firestore;
    const update = {
      role,
      managedAgents: cleanedAgents,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (role === 'agent') {
      update.teamName = FieldValue.delete();
    } else if (teamName !== undefined) {
      const trimmed = String(teamName || '').trim();
      update.teamName = trimmed ? trimmed.slice(0, 80) : FieldValue.delete();
    }

    await targetRef.set(update, { merge: true });
    invalidateNamespace('callMetrics').catch(() => {});

    const savedTeamName = role === 'manager' && teamName !== undefined
      ? (String(teamName || '').trim().slice(0, 80) || null)
      : undefined;
    const outTeamName = savedTeamName !== undefined
      ? savedTeamName
      : (role === 'manager' ? (targetSnap.data()?.teamName || null) : null);

    console.log(`[Admin] Set role=${role} managedAgents=${cleanedAgents.length} on ${uid} by ${req.user?.uid || 'unknown'}`);
    res.json({
      success: true,
      uid,
      role,
      managedAgents: cleanedAgents,
      teamName: role === 'manager' ? outTeamName : null,
    });
  } catch (err) {
    console.error('[Admin] patchManagerSettings:', err.message);
    res.status(500).json({ error: err.message || 'Failed to update manager settings' });
  }
}

async function toggleAgentPause(req, res) {
  try {
    const { agentId } = req.params;
    const { paused } = req.body || {};
    if (!agentId || !agentId.trim()) {
      return res.status(400).json({ error: 'agentId is required' });
    }
    const id = agentId.trim();
    const isPaused = Boolean(paused);

    await agentManager.setAgentPaused(id, isPaused);

    console.log(`[Admin] ⏯️ Agent ${id} pause toggled to: ${isPaused}`);
    return res.json({ success: true, paused: isPaused });
  } catch (err) {
    console.error('[Admin] toggleAgentPause error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
}

async function flagAgent(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId || !agentId.trim()) {
      return res.status(400).json({ error: 'agentId is required' });
    }
    const id = agentId.trim();
    const reason = String(req.body?.reason || 'Low billable rate — below 30% threshold').trim();

    await flagAgentAccount(id, {
      reason,
      flaggedBy: req.user?.uid || 'admin',
      message: 'Your account has been flagged due to inactivity or a low billable rate. Please contact admin@callsflow.io to resume your activity.',
      notificationBody: `Your account was flagged by an admin: ${reason}`,
    });

    await Promise.all([invalidateNamespace('callMetrics'), invalidateNamespace('coaching')]);

    console.log(`[Admin] 🚩 Flagged agent ${id} by admin ${req.user?.uid}`);
    res.json({ success: true, agentId: id, action: 'flagged' });
  } catch (err) {
    console.error('[Admin] flagAgent:', err.message);
    res.status(500).json({ error: 'Failed to flag agent' });
  }
}

async function resumeAgent(req, res) {
  try {
    const { agentId } = req.params;
    if (!agentId || !agentId.trim()) {
      return res.status(400).json({ error: 'agentId is required' });
    }
    const id = agentId.trim();

    // 1. Clear the flag in Firestore
    await mergeUserDoc(id, {
      flagged: false,
      flaggedAt: null,
      flaggedBy: null,
      flagReason: null,
    });

    // 2. Notify their browser via socket if they are online
    await socketRegistry.emitToAgent(id, 'agent:flag_lifted', {
      message: 'Your account has been resumed. You can now go live!',
    });

    // 4. Invalidate analytics cache
    await Promise.all([invalidateNamespace('callMetrics'), invalidateNamespace('coaching')]);

    console.log(`[Admin] ✅ Resumed agent ${id} by admin ${req.user?.uid}`);
    res.json({ success: true, agentId: id, action: 'resumed' });
  } catch (err) {
    console.error('[Admin] resumeAgent:', err.message);
    res.status(500).json({ error: 'Failed to resume agent' });
  }
}

async function getAnalyticsDrilldown(req, res) {
  try {
    const { from, end, tz } = parseRange(req.query || {});
    const type = String(req.query.type || '').trim().toLowerCase();
    const id = String(req.query.id || '').trim();
    if (!['campaign', 'agent'].includes(type)) {
      return res.status(400).json({ error: 'type must be campaign or agent' });
    }
    if (!id) return res.status(400).json({ error: 'id is required' });

    const db = getDb();
    const dayKeys = enumerateDayKeys(from, end);
    const dayRefs = dayKeys.map((k) => db.collection('adminMetrics').doc('daily').collection('days').doc(k));
    const daySnaps = await db.getAll(...dayRefs);
    const existing = daySnaps.filter((s) => s.exists);
    const durationMs = end.getTime() - from.getTime();
    const isShortQuery = durationMs <= 2 * 24 * 3600 * 1000; // <= 48 hours

    if (existing.length > 0 && (!tz || tz === 'UTC' || !isShortQuery)) {
      const rollup = buildDrilldownFromDailyDocs(type, id, existing);
      if (rollup.summary.calls > 0) {
        // Daily docs don't have individual logs, so we'll just return empty recentLogs here
        // If the admin needs logs, we should probably fetch them from the database
        // But for now, we'll fetch the most recent 50 logs from firestore directly
        const rows = await readLogsInRange(from, end);
        const filtered = rows.filter((r) => (
          type === 'campaign' ? String(r.campaign || '').toLowerCase() === id.toLowerCase() : String(r.agentId || '').toLowerCase() === id.toLowerCase()
        ));
        const recentLogs = filtered
          .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
          .slice(-50)
          .reverse();

        const metaMap = await buildUserMetaMap(recentLogs.map((r) => r.agentId));

        const enrichedLogs = recentLogs.map((r) => mapRecentLogRow(r, {
          agentName: metaMap.get(r.agentId)?.name || r.agentId,
          phone: metaMap.get(r.agentId)?.phone || null,
        }));

        return res.json({
          type,
          id,
          summary: rollup.summary,
          outcomes: rollup.outcomes,
          trend: rollup.trend,
          recentLogs: enrichedLogs,
          meta: {
            generatedAt: new Date().toISOString(),
            source: 'adminMetrics.daily',
            rowCount: rollup.rowCount,
          },
        });
      }
    }

    const rows = await readLogsInRange(from, end);
    const filtered = rows.filter((r) => (
      type === 'campaign' ? String(r.campaign || '').toLowerCase() === id.toLowerCase() : String(r.agentId || '').toLowerCase() === id.toLowerCase()
    ));
    const limited = filtered
      .slice()
      .sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
      .slice(-5000);
    const byDay = new Map();
    const outcomes = { completed: 0, missed: 0, billable: 0 };
    limited.forEach((r) => {
      const key = dayKey(r.createdAt);
      if (!key) return;
      if (!byDay.has(key)) byDay.set(key, { day: key, calls: 0, answered: 0, billable: 0 });
      const d = byDay.get(key);
      d.calls += 1;
      if (r.status === 'completed') {
        d.answered += 1;
        outcomes.completed += 1;
      } else outcomes.missed += 1;
      if (r.isBillable) {
        d.billable += 1;
        outcomes.billable += 1;
      }
    });
    const trend = [...byDay.values()]
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((d) => ({
        day: d.day,
        calls: d.calls,
        answerRate: ratio(d.answered, d.calls),
        billableRate: ratio(d.billable, d.calls),
      }));
    res.json({
      type,
      id,
      summary: {
        calls: limited.length,
        answerRate: ratio(outcomes.completed, limited.length),
        billableRate: ratio(outcomes.billable, limited.length),
      },
      outcomes,
      trend,
      recentLogs: limited.slice(-50).reverse().map((r) => mapRecentLogRow(r)),
      meta: {
        generatedAt: new Date().toISOString(),
        source: 'firestore.users.callLogs.fanout',
        rowCount: limited.length,
      },
    });
  } catch (err) {
    console.error('[Admin] getAnalyticsDrilldown:', err.message);
    const status = err.message === 'Invalid date range' ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to load analytics drilldown' });
  }
}

async function getAiCoachingOverview(req, res) {
  try {
    const rows = await readCoachingRows(req.query || {});
    const statusDistribution = rows.reduce((acc, row) => ({
      ...acc,
      [row.status || 'unknown']: (acc[row.status || 'unknown'] || 0) + 1,
    }), {});
    const competencyTotals = new Map();
    rows.forEach((row) => {
      row.focusAreas.forEach((area) => {
        const keyName = area.competency || area.competencyKey || 'Unknown';
        if (!competencyTotals.has(keyName)) competencyTotals.set(keyName, { competency: keyName, total: 0, completed: 0 });
        const entry = competencyTotals.get(keyName);
        entry.total += 1;
        if (row.completionRate >= 0.7) entry.completed += 1;
      });
    });
    const completionByCompetency = [...competencyTotals.values()].map((row) => ({
      competency: row.competency,
      completionRate: row.total ? Number((row.completed / row.total).toFixed(4)) : 0,
      totalPlans: row.total,
    }));
    const payload = {
      summary: {
        totalAgents: rows.length,
        highRiskAgents: rows.filter((r) => r.risk === 'high').length,
        avgCompletionRate: rows.length
          ? Number((rows.reduce((acc, row) => acc + row.completionRate, 0) / rows.length).toFixed(4))
          : 0,
      },
      statusDistribution,
      completionByCompetency,
      highRiskAgents: rows
        .filter((r) => r.risk === 'high')
        .sort((a, b) => a.recentScoreAvg - b.recentScoreAvg)
        .slice(0, 10),
    };
    res.json(payload);
  } catch (err) {
    console.error('[Admin] getAiCoachingOverview:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load coaching overview' });
  }
}

async function getAiCoachingAgentPlans(req, res) {
  try {
    const rows = await readCoachingRows(req.query || {});
    const payload = {
      rows: rows.sort((a, b) => {
        if (a.risk !== b.risk) return a.risk.localeCompare(b.risk);
        return b.completionRate - a.completionRate;
      }),
    };
    res.json(payload);
  } catch (err) {
    console.error('[Admin] getAiCoachingAgentPlans:', err.message);
    res.status(500).json({ error: err.message || 'Failed to load coaching agent plans' });
  }
}

async function postBroadcastNotification(req, res) {
  try {
    const payload = await broadcastNotificationToAllUsers(
      {
        type: 'admin_broadcast',
        title: req.body?.title,
        body: req.body?.body,
        priority: req.body?.priority,
        expiresAt: req.body?.expiresAt,
      },
      req.user?.uid || 'admin',
      req.user?.uid || null,
    );
    await Promise.all(
      payload.created.map(({ uid, id }) =>
        socketRegistry.emitToAgent(uid, 'notification:new', {
          id,
          broadcastId: payload.broadcastId,
          type: payload.type,
          title: payload.title,
          body: payload.body,
          priority: payload.priority,
          source: 'admin',
          read: false,
          createdAt: payload.createdAt,
          expiresAt: payload.expiresAt || null,
        }),
      ),
    );
    res.status(201).json({
      success: true,
      broadcastId: payload.broadcastId,
      recipientCount: payload.recipientCount,
      createdCount: payload.createdCount,
      message: 'Broadcast sent',
    });
  } catch (err) {
    console.error('[Admin] postBroadcastNotification:', err.message);
    const status = /required|exceeds|must|Invalid|priority/i.test(err.message) ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to send broadcast' });
  }
}

async function postTargetedNotification(req, res) {
  try {
    const { userIds, title, body, priority, expiresAt } = req.body || {};
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: 'No users selected for targeted notification' });
    }
    const { sendTargetedNotification } = require('../services/notificationService');
    const payload = await sendTargetedNotification(
      userIds,
      {
        type: 'admin_broadcast',
        title,
        body,
        priority,
        expiresAt,
      },
      req.user?.uid || 'admin',
      req.user?.uid || null,
    );
    await Promise.all(
      payload.created.map(({ uid, id }) =>
        socketRegistry.emitToAgent(uid, 'notification:new', {
          id,
          broadcastId: payload.broadcastId,
          type: payload.type,
          title: payload.title,
          body: payload.body,
          priority: payload.priority,
          source: 'admin',
          read: false,
          createdAt: payload.createdAt,
          expiresAt: payload.expiresAt || null,
        }),
      ),
    );
    res.status(201).json({
      success: true,
      broadcastId: payload.broadcastId,
      recipientCount: payload.recipientCount,
      createdCount: payload.createdCount,
      message: 'Targeted notification sent',
    });
  } catch (err) {
    console.error('[Admin] postTargetedNotification:', err.message);
    const status = /required|exceeds|must|Invalid|priority|No users/i.test(err.message) ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to send targeted notification' });
  }
}

async function patchMaintenance(req, res) {
  try {
    const maintenance = await setMaintenanceState(req.body || {}, req.user?.uid || null);
    const db = getDb();
    const usersSnap = await db.collection('users').select().limit(20000).get();
    await Promise.all(
      usersSnap.docs.map((doc) =>
        socketRegistry.emitToAgent(doc.id, 'maintenance:update', maintenance),
      ),
    );

    if (maintenance.active) {
      const payload = await broadcastNotificationToAllUsers(
        {
          type: 'maintenance',
          title: maintenance.title || 'Maintenance update',
          body: maintenance.message || 'Maintenance update has been posted.',
          priority: 'high',
          expiresAt: maintenance.endsAt || null,
        },
        req.user?.uid || 'admin',
        req.user?.uid || null,
      );
      await maintenanceDocRef().set({ broadcastId: payload.broadcastId }, { merge: true });
      const linkedMaintenance = await getMaintenanceState();
      await Promise.all(
        payload.created.map(({ uid, id }) =>
          socketRegistry.emitToAgent(uid, 'notification:new', {
            id,
            broadcastId: payload.broadcastId,
            type: payload.type,
            title: payload.title,
            body: payload.body,
            priority: payload.priority,
            source: 'admin',
            read: false,
            createdAt: payload.createdAt,
            expiresAt: payload.expiresAt || null,
          }),
        ),
      );
      await Promise.all(
        usersSnap.docs.map((doc) =>
          socketRegistry.emitToAgent(doc.id, 'maintenance:update', linkedMaintenance),
        ),
      );
      res.json({ maintenance: linkedMaintenance, broadcastId: payload.broadcastId });
      return;
    }
    res.json({ maintenance });
  } catch (err) {
    console.error('[Admin] patchMaintenance:', err.message);
    const status = /required|exceeds|must|valid date/i.test(err.message) ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to update maintenance state' });
  }
}

async function listAllUsersLite(req, res) {
  try {
    const db = getDb();
    const snap = await db.collection('users').select().limit(5000).get();
    const ids = snap.docs.map((d) => d.id);
    const metaMap = await buildUserMetaMap(ids);

    const users = ids.map((id) => {
      const entry = metaMap.get(id) || {};
      const name = entry.name || id;
      return { id, name, email: entry.email || null, phone: entry.phone || null };
    });

    users.sort((a, b) => a.name.localeCompare(b.name));
    res.json({ users });
  } catch (err) {
    console.error('[Admin] listAllUsersLite:', err.message);
    res.status(500).json({ error: 'Failed to list users' });
  }
}

async function getBroadcastNotifications(req, res) {
  try {
    const out = await listBroadcasts({
      limit: req.query?.limit,
      cursor: req.query?.cursor,
    });
    res.json(out);
  } catch (err) {
    console.error('[Admin] getBroadcastNotifications:', err.message);
    res.status(500).json({ error: err.message || 'Failed to list broadcasts' });
  }
}

async function patchBroadcastNotification(req, res) {
  try {
    const out = await updateBroadcast(req.params.id, req.body || {}, req.user?.uid || null);
    const syncPayload = {
      broadcastId: out.row.id,
      type: out.row.type,
      title: out.row.title,
      body: out.row.body,
      priority: out.row.priority,
      expiresAt: out.row.expiresAt || null,
    };
    await Promise.all(
      out.affectedUids.map((uid) =>
        socketRegistry.emitToAgent(uid, 'notification:updated', syncPayload),
      ),
    );
    if (out.maintenance) {
      const db = getDb();
      const usersSnap = await db.collection('users').select().limit(20000).get();
      await Promise.all(
        usersSnap.docs.map((doc) =>
          socketRegistry.emitToAgent(doc.id, 'maintenance:update', out.maintenance),
        ),
      );
    }
    res.json({ row: out.row, updatedCount: out.affectedUids.length });
  } catch (err) {
    console.error('[Admin] patchBroadcastNotification:', err.message);
    const status = /not found/i.test(err.message) ? 404 : (/revoked|required|exceeds|must|Invalid|priority/i.test(err.message) ? 400 : 500);
    res.status(status).json({ error: err.message || 'Failed to update broadcast' });
  }
}

async function deleteBroadcastNotification(req, res) {
  try {
    const out = await revokeBroadcast(req.params.id, req.user?.uid || null);
    await Promise.all(
      out.affectedUids.map((uid) =>
        socketRegistry.emitToAgent(uid, 'notification:removed', { broadcastId: req.params.id }),
      ),
    );
    res.json({ row: out.row, removedCount: out.affectedUids.length });
  } catch (err) {
    console.error('[Admin] deleteBroadcastNotification:', err.message);
    const status = /not found/i.test(err.message) ? 404 : 500;
    res.status(status).json({ error: err.message || 'Failed to revoke broadcast' });
  }
}

async function getMaintenance(req, res) {
  try {
    const maintenance = await getMaintenanceState();
    res.json({ maintenance });
  } catch (err) {
    console.error('[Admin] getMaintenance:', err.message);
    res.status(500).json({ error: err.message || 'Failed to read maintenance state' });
  }
}

async function getCampaignControls(req, res) {
  try {
    const controls = await getCampaignControlsState();
    res.json(controls);
  } catch (err) {
    console.error('[Admin] getCampaignControls:', err.message);
    res.status(500).json({ error: err.message || 'Failed to read campaign controls' });
  }
}

async function patchCampaignControls(req, res) {
  try {
    const { campaignId } = req.params;
    const body = req.body || {};
    const controls = await setCampaignPaused(campaignId, body, req.user?.uid || null);

    if (Boolean(body.paused)) {
      const listeningIds = await agentManager.getListeningAgentIdsForCampaign(campaignId);
      await Promise.all(listeningIds.map((id) => kickAgentOfflineForCampaignPause(id)));
      if (listeningIds.length) {
        console.log(`[Admin] Paused campaign ${campaignId} — kicked ${listeningIds.length} listening agent(s)`);
      }
    }

    res.json(controls);
  } catch (err) {
    console.error('[Admin] patchCampaignControls:', err.message);
    const status = /required|Invalid campaignId/i.test(err.message) ? 400 : 500;
    res.status(status).json({ error: err.message || 'Failed to update campaign controls' });
  }
}

function serviceErrorStatus(err) {
  const map = {
    NOT_FOUND: 404,
    ALREADY_REFUNDED: 409,
    NOT_BILLABLE: 400,
    REASON_TOO_SHORT: 400,
    CONTEST_PENDING: 409,
    CONTEST_EXPIRED: 400,
    PROOF_REQUIRED: 400,
    INVALID_CATEGORY: 400,
    INVALID_STATE: 409,
    UNAVAILABLE: 503,
  };
  return map[err.code] || 500;
}

async function enrichContestsWithAgentNames(contests) {
  if (!contests.length) return contests;
  const metaMap = await buildUserMetaMap(contests.map((c) => c.agentId));
  return contests.map((c) => ({
    ...c,
    agentName: metaMap.get(c.agentId)?.name || c.agentId,
  }));
}

async function listCallContests(req, res) {
  try {
    const callContestService = require('../services/callContestService');
    const status = String(req.query.status || 'pending').trim().toLowerCase();
    const limit = Number(req.query.limit || 50);
    let contests = await callContestService.listContests({ status, limit });
    contests = await enrichContestsWithAgentNames(contests);
    res.json({ contests });
  } catch (err) {
    console.error('[Admin] listCallContests:', err.message);
    res.status(serviceErrorStatus(err)).json({ error: err.message || 'Failed to list contests' });
  }
}

async function approveCallContest(req, res) {
  try {
    const callContestService = require('../services/callContestService');
    const { reason } = req.body || {};
    const result = await callContestService.approveContest(
      req.params.contestId,
      req.user.uid,
      reason,
    );
    res.json(result);
  } catch (err) {
    console.error('[Admin] approveCallContest:', err.message);
    res.status(serviceErrorStatus(err)).json({ error: err.message || 'Failed to approve contest' });
  }
}

async function denyCallContest(req, res) {
  try {
    const callContestService = require('../services/callContestService');
    const { adminNote } = req.body || {};
    const result = await callContestService.denyContest(
      req.params.contestId,
      req.user.uid,
      adminNote,
    );
    res.json(result);
  } catch (err) {
    console.error('[Admin] denyCallContest:', err.message);
    res.status(serviceErrorStatus(err)).json({ error: err.message || 'Failed to deny contest' });
  }
}

async function refundCallHandler(req, res) {
  try {
    const callLogService = require('../services/callLogService');
    const { agentId, callLogId, reason } = req.body || {};
    if (!agentId || !callLogId) {
      return res.status(400).json({ error: 'agentId and callLogId are required' });
    }

    const log = await callLogService.getCallLog(agentId, callLogId);
    if (!log) return res.status(404).json({ error: 'Call log not found' });
    if (log.contestStatus === 'pending') {
      return res.status(409).json({ error: 'Resolve the pending contest before issuing a direct refund' });
    }

    const result = await callLogService.refundCall(agentId, callLogId, {
      reason,
      adminUid: req.user.uid,
      contestId: null,
    });
    res.json(result);
  } catch (err) {
    console.error('[Admin] refundCall:', err.message);
    res.status(serviceErrorStatus(err)).json({ error: err.message || 'Failed to refund call' });
  }
}

async function patchSupportRole(req, res) {
  try {
    const uid = String(req.params.uid || '').trim();
    if (!uid) return res.status(400).json({ error: 'uid is required' });
    const role = String(req.body?.role || '').trim();
    if (!['support', 'agent'].includes(role)) {
      return res.status(400).json({ error: "role must be 'support' or 'agent'" });
    }

    const db = getDb();
    if (!db) return res.status(503).json({ error: 'Database unavailable' });

    const targetRef = db.collection('users').doc(uid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) return res.status(404).json({ error: 'User not found' });

    const existing = targetSnap.data() || {};
    const existingRole = String(existing.role || 'agent');
    if (existingRole === 'admin' || existingRole === 'qa') {
      return res.status(403).json({ error: 'Admin and QA accounts cannot be changed through support-role settings.' });
    }
    if (role === 'agent' && existingRole !== 'support') {
      return res.status(400).json({ error: 'Only support staff can be demoted to agent here.' });
    }
    if (role === 'support' && existingRole === 'support') {
      return res.json({ uid, role: 'support' });
    }

    const { FieldValue } = admin.firestore;
    const patch = {
      role,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (role === 'support') {
      patch.managedAgents = FieldValue.delete();
      patch.teamName = FieldValue.delete();
    }

    await targetRef.set(patch, { merge: true });
    invalidateNamespace('callMetrics').catch(() => {});
    console.log(`[Admin] Set role=${role} on ${uid} by ${req.user?.uid || 'unknown'} (support-role)`);
    res.json({ uid, role });
  } catch (err) {
    console.error('[Admin] patchSupportRole:', err.message);
    res.status(500).json({ error: err.message || 'Failed to update support role' });
  }
}

/** Filename-safe date label for an export window, in the report timezone. */
function exportRangeLabel(from, to, tz) {
  const fmt = (raw) => {
    const d = raw ? new Date(raw) : new Date();
    if (Number.isNaN(d.getTime())) return null;
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: tz || 'America/New_York',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
    } catch {
      return d.toISOString().slice(0, 10);
    }
  };
  const start = fmt(from);
  const end = fmt(to);
  if (!start && !end) return new Date().toISOString().slice(0, 10);
  if (!start || !end || start === end) return start || end;
  return `${start}_to_${end}`;
}

async function exportExcelReport(req, res) {
  try {
    const params = {
      ...(req.query || {}),
      ...(req.body || {}),
    };

    const reportType = String(params.reportType || 'all').toLowerCase();
    const campaign = String(params.campaign || 'all');
    const from = params.from || null;
    const to = params.to || null;
    const agentId = params.agentId || 'all';
    const status = String(params.status || 'all').toLowerCase();
    const tz = String(params.tz || 'America/New_York');
    const adminEmail = req.user?.email || 'admin@callsflow.io';

    const result = await generateExcelReport({
      reportType,
      campaign,
      from,
      to,
      agentId,
      status,
      tz,
      adminEmail,
    });

    const dateStr = exportRangeLabel(from, to, tz);
    const safeCampaign = campaign && campaign !== 'all' ? campaign.replace(/[^a-zA-Z0-9_-]/g, '_') : 'All_Campaigns';
    const filename = `CallsFlow_Export_${reportType}_${safeCampaign}_${dateStr}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    return res.status(200).send(result.buffer);
  } catch (err) {
    console.error('[Admin] exportExcelReport:', err);
    return res.status(500).json({ error: err.message || 'Failed to generate Excel report' });
  }
}

async function exportPingExcelReport(req, res) {
  try {
    const params = {
      ...(req.query || {}),
      ...(req.body  || {}),
    };
    const campaign     = String(params.campaign || 'all');
    const from         = params.from || null;
    const to           = params.to   || null;
    const tz           = String(params.tz || 'America/New_York');
    const resultFilter = String(params.resultFilter || 'all');
    const adminEmail   = req.user?.email || 'admin@callsflow.io';

    const dateStr      = exportRangeLabel(from, to, tz);
    const safeCampaign = campaign && campaign !== 'all'
      ? campaign.replace(/[^a-zA-Z0-9_-]/g, '_')
      : 'All_Campaigns';
    const filterSuffix = resultFilter === 'reject' || resultFilter === 'rejected'
      ? '_Rejected'
      : resultFilter === 'accept' || resultFilter === 'accepted'
        ? '_Accepted'
        : '';
    const filename = `CallsFlow_Pings_${safeCampaign}${filterSuffix}_${dateStr}.xlsx`;

    // Set headers BEFORE streaming starts — cannot set them after first byte is written
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    res.setHeader('Transfer-Encoding', 'chunked');

    // streamPingExcelReport writes Excel rows directly into res as they are generated
    await streamPingExcelReport({ campaign, from, to, tz, resultFilter, adminEmail, outputStream: res });

    // res is ended automatically by workbook.commit() closing the ZIP stream
  } catch (err) {
    console.error('[Admin] exportPingExcelReport:', err);
    // If headers not sent yet we can still return a JSON error
    if (!res.headersSent) {
      return res.status(500).json({ error: err.message || 'Failed to generate ping report' });
    }
    // Headers already sent (streaming started) — just destroy the socket
    res.destroy(err);
  }
}

module.exports = {
  getOverviewLite,
  getAnalyticsBundle,
  getSignupAnalytics,
  getLiveCalls,
  forceRemoveAgent,
  patchAdminCallLogDisposition,
  listAgentsDirectory,
  getAllUsers,
  listManagerTeams,
  getManagerTeam,
  patchManagerSettings,
  toggleAgentPause,
  flagAgent,
  resumeAgent,
  getAnalyticsDrilldown,
  getAiCoachingOverview,
  getAiCoachingAgentPlans,
  listDids,
  createDid,
  patchDid,
  deleteDid,
  postBroadcastNotification,
  postTargetedNotification,
  getBroadcastNotifications,
  patchBroadcastNotification,
  deleteBroadcastNotification,
  patchMaintenance,
  getMaintenance,
  listAllUsersLite,
  getCampaignControls,
  patchCampaignControls,
  upsertCampaign,
  deleteCampaign,
  listCallContests,
  approveCallContest,
  denyCallContest,
  refundCall: refundCallHandler,
  patchSupportRole,
  exportExcelReport,
  exportPingExcelReport,
};
