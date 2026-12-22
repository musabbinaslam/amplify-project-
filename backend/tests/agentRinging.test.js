const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createFakeRedis, loadWithStubs } = require('./helpers/fakeRedis');
const { dialTimeoutForAgent } = require('../src/utils/mobileApp');

const src = (p) => path.resolve(__dirname, '../src', p);
const inert = () => new Proxy({}, { get: () => () => {} });

const CAMPAIGN = 'fe_inbounds';
const POOL = `pool:platform:${CAMPAIGN}`;
const CALLER = '+15125550100'; // 512 = Texas
const NUMBER = '+18005550199';

function fakeRedis() {
  const redis = createFakeRedis();
  redis.getDel = async (k) => { const v = await redis.get(k); await redis.del(k); return v; };
  redis.scan = async () => ({ cursor: '0', keys: [] }); // no paused agents
  return redis;
}

function loadAgentManager(redis) {
  return loadWithStubs(src('services/agentManager.js'), {
    [src('config/redis.js')]: { redisClient: redis },
    [src('services/callTraceService.js')]: inert(),
  });
}

async function goLive(agentManager, redis, agentId, client = 'web') {
  const sessionId = `${agentId}:s1`;
  await agentManager.registerAgent(agentId, { campaign: CAMPAIGN, sessionId, client, licensedStates: ['TX'] });
  await redis.setEx(`agent:heartbeat:${agentId}`, 35, sessionId);
  await agentManager.setVoiceReady(agentId, sessionId, 35);
}

/** Router locks the agent and Twilio is told to dial them: RESERVED with a pending dial. */
async function lockAndDial(agentManager, callSid, startedAt = new Date().toISOString()) {
  const locked = await agentManager.findAndLockAvailableAgent(CAMPAIGN, 'TX', callSid);
  assert.ok(locked, 'an agent should be available to lock');
  await agentManager.markAgentDialing(locked.id, { callSid, from: CALLER, to: NUMBER, campaignId: CAMPAIGN, startedAt });
  return locked.id;
}

async function snapshot(agentManager, redis, agentId) {
  return {
    status: (await agentManager.getAgentState(agentId))?.status ?? null,
    inPool: (await redis.zScore(POOL, agentId)) != null,
    ringing: await redis.sIsMember('agents:ringing', agentId),
    busy: await redis.sIsMember('agents:busy', agentId),
  };
}

const RINGING = { status: 'RINGING', inPool: false, ringing: true, busy: false };
const IDLE = { status: 'AVAILABLE', inPool: true, ringing: false, busy: false };

function withEnv(vars, fn) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  const apply = (obj) => Object.entries(obj).forEach(([k, v]) => {
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  });
  apply(vars);
  return Promise.resolve().then(fn).finally(() => apply(saved));
}

// ── State transition ────────────────────────────────────────────────────────

test('RESERVED → RINGING keeps the agent locked and leaves the pending dial untouched', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'a1');
  const startedAt = new Date(Date.now() - 3000).toISOString();
  await lockAndDial(agentManager, 'CA1', startedAt);
  assert.equal((await agentManager.getAgentState('a1')).status, 'RESERVED');

  assert.equal(await agentManager.setAgentRinging('a1'), true);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), RINGING);

  // Twilio's callback and the client's socket event both fire for one dial.
  assert.equal(await agentManager.setAgentRinging('a1'), true);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), RINGING);

  // The pending dial is the stale-RINGING sweep's clock and the source for IN_CALL.
  const pending = await agentManager.getPendingCall('a1');
  assert.equal(pending.callSid, 'CA1');
  assert.equal(pending.startedAt, startedAt);
});

test('a ringing agent is not offered a second call', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'a1');
  await lockAndDial(agentManager, 'CA1');
  await agentManager.setAgentRinging('a1');

  assert.equal(await agentManager.checkAvailableAgent(CAMPAIGN, 'TX'), false);
  assert.equal(await agentManager.findAndLockAvailableAgent(CAMPAIGN, 'TX', 'CA2'), null);
  assert.equal(await agentManager.reserveAgentForCall(CAMPAIGN, CALLER, 'TX'), null);
  assert.deepEqual(await agentManager.getListeningAgentIdsForCampaign(CAMPAIGN), []);

  const row = (await agentManager.getOverview()).agents.find((a) => a.id === 'a1');
  assert.equal(row.status, 'RINGING');
  assert.equal(row.pool, 'ringing');
});

test('AVAILABLE → RINGING pulls the agent out of the pool when a dial is still in flight', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'a1');
  await lockAndDial(agentManager, 'CA1');
  // Going live again mid-dial resets the agent to AVAILABLE and back into the pool,
  // but Twilio is still ringing the same client identity.
  await goLive(agentManager, redis, 'a1');
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), IDLE);

  assert.equal(await agentManager.setAgentRinging('a1'), true);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), RINGING);
  assert.equal(await agentManager.findAndLockAvailableAgent(CAMPAIGN, 'TX', 'CA2'), null);
});

test('no dial in flight: a ring event never takes an idle agent out of the pool', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'a1');

  assert.equal(await agentManager.setAgentRinging('a1'), false);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), IDLE);

  // Late "ringing" callback, delivered after the dial ended and the agent was released.
  await lockAndDial(agentManager, 'CA1');
  await agentManager.setAgentRinging('a1');
  await agentManager.releaseAgent('a1');
  assert.equal(await agentManager.setAgentRinging('a1'), false);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), IDLE);
  assert.equal((await agentManager.findAndLockAvailableAgent(CAMPAIGN, 'TX', 'CA2')).id, 'a1');
});

test('IN_CALL, WRAP_UP and offline agents are left alone', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'a1');
  await lockAndDial(agentManager, 'CA1');
  await agentManager.setAgentRinging('a1');
  assert.equal(await agentManager.confirmCallDelivered('a1', { callSid: 'CA1' }), true);
  const inCall = { status: 'IN_CALL', inPool: false, ringing: false, busy: true };
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), inCall);

  // "ringing" delivered after "answered", even with a leftover pending record.
  await agentManager.markAgentDialing('a1', { callSid: 'CA1' });
  assert.equal(await agentManager.setAgentRinging('a1'), false);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), inCall);

  await agentManager.setAgentWrapUp('a1');
  await agentManager.markAgentDialing('a1', { callSid: 'CA9' });
  assert.equal(await agentManager.setAgentRinging('a1'), false);
  assert.deepEqual(await snapshot(agentManager, redis, 'a1'), { status: 'WRAP_UP', inPool: false, ringing: false, busy: false });

  assert.equal(await agentManager.setAgentRinging('nobody'), false);
  assert.equal(await agentManager.setAgentRinging(''), false);
  assert.equal(await agentManager.getAgentState('nobody'), null);
  assert.equal(await redis.sIsMember('agents:ringing', 'nobody'), false);
});

test('RINGING leaves through the normal exits: answered, or released back to the pool', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'a1');
  await goLive(agentManager, redis, 'a2');

  const first = await lockAndDial(agentManager, 'CA1');
  const second = await lockAndDial(agentManager, 'CA2');
  assert.notEqual(first, second);
  await agentManager.setAgentRinging(first);
  await agentManager.setAgentRinging(second);

  await agentManager.confirmCallDelivered(first, { callSid: 'CA1' });
  assert.deepEqual(await snapshot(agentManager, redis, first), { status: 'IN_CALL', inPool: false, ringing: false, busy: true });

  assert.equal(await agentManager.releaseAgent(second), true);
  assert.deepEqual(await snapshot(agentManager, redis, second), IDLE);
  assert.equal(await agentManager.getPendingCall(second), null);
});

// ── Mobile: longer ring time and push presence ──────────────────────────────

test('mobile agent ringing for the longest allowed dial is not swept; past the threshold it is released', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'mob', 'mobile');
  const agent = await agentManager.getAgentState('mob');
  const maxRingMs = await withEnv({ MOBILE_DIAL_TIMEOUT_SECONDS: '999' }, () => dialTimeoutForAgent(agent) * 1000);
  assert.equal(maxRingMs, 18000);

  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  await lockAndDial(agentManager, 'CA1', ago(maxRingMs));
  await agentManager.setAgentRinging('mob');

  // Still ringing at the very end of the longest mobile dial.
  assert.equal(await agentManager.evictStaleRingingAgents(), 0);
  assert.deepEqual(await snapshot(agentManager, redis, 'mob'), RINGING);

  // Twilio never reported an outcome: the sweep puts the agent back.
  await agentManager.markAgentDialing('mob', { callSid: 'CA1', startedAt: ago(21000) });
  assert.equal(await agentManager.evictStaleRingingAgents(), 1);
  assert.deepEqual(await snapshot(agentManager, redis, 'mob'), IDLE);
  assert.equal(await agentManager.getPendingCall('mob'), null);
});

test('mobile agent ringing on a locked phone survives the push-presence sweep', async () => {
  const redis = fakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'mob', 'mobile');
  await agentManager.enablePushPresence('mob', 'mob:s1');
  await lockAndDial(agentManager, 'CA1');
  await agentManager.setAgentRinging('mob');

  // Locked phone: no socket heartbeats, and push presence runs out mid-ring.
  await redis.del('agent:heartbeat:mob');
  await agentManager.clearVoiceReady('mob');
  await redis.zAdd('agents:push_presence', { score: Date.now() - 1000, value: 'mob' });

  assert.deepEqual(await agentManager.sweepPushPresence(), []);
  assert.deepEqual(await snapshot(agentManager, redis, 'mob'), RINGING);
  assert.ok(await agentManager.getPushPresenceExpiry('mob'));
  assert.equal(await redis.get('agent:heartbeat:mob'), 'mob:s1');

  // The keeper's heartbeat rewrites the agent record; it must not undo RINGING.
  await agentManager.sweepPushPresence();
  assert.deepEqual(await snapshot(agentManager, redis, 'mob'), RINGING);

  // Answering from the lock screen still works.
  assert.equal(await agentManager.confirmCallDelivered('mob', { callSid: 'CA1' }), true);
  assert.equal((await agentManager.getAgentState('mob')).status, 'IN_CALL');
});

// ── Call sites ──────────────────────────────────────────────────────────────

function loadSockets(redis) {
  const agentManager = loadAgentManager(redis);
  const { setupCallSockets } = loadWithStubs(src('sockets/callSockets.js'), {
    [src('config/redis.js')]: { redisClient: redis },
    [src('services/agentManager.js')]: agentManager,
    [src('services/walletService.js')]: { getBalance: async () => 100000 },
    [src('config/pricing.js')]: { CAMPAIGN_CONFIG: { [CAMPAIGN]: { price: 25, buffer: 10 } } },
    [src('sockets/socketRegistry.js')]: { joinAgent() {}, leaveAgent() {}, emitToAgent: async () => {} },
    [src('services/notificationService.js')]: { isCampaignPaused: async () => false },
    [src('services/userDataService.js')]: { getUserDoc: async () => ({ personaStatus: 'verified' }) },
    [src('services/campaignAccessService.js')]: { validateAgentCampaignAccess: async () => null },
  });
  const listeners = [];
  setupCallSockets({ on: (event, cb) => { if (event === 'connection') listeners.push(cb); }, emit: () => true });
  let n = 0;
  const connect = () => {
    const handlers = new Map();
    const socket = { id: `sock${++n}`, on: (event, cb) => handlers.set(event, cb), emit() {} };
    listeners.forEach((cb) => cb(socket));
    return { socket, fire: (event, payload) => handlers.get(event)(payload) };
  };
  return { agentManager, connect };
}

test('agent:call_incoming marks the dialed agent RINGING and cannot touch an idle one', async () => {
  const redis = fakeRedis();
  const { agentManager, connect } = loadSockets(redis);
  const mobile = connect();
  await mobile.fire('agent:go_live', {
    agentId: 'mob', campaign: CAMPAIGN, sessionId: 'mob:s1', licensedStates: [], client: 'mobile', presence: 'push',
  });
  await mobile.fire('agent:pool_ready');
  await goLive(agentManager, redis, 'idle');

  // Another socket names an agent nobody is dialing.
  const stranger = connect();
  await stranger.fire('agent:call_incoming', { agentId: 'idle', callSid: 'CAx' });
  assert.deepEqual(await snapshot(agentManager, redis, 'idle'), IDLE);

  await redis.zAdd(POOL, { score: Date.now() + 1000, value: 'idle' }); // "mob" has waited longest
  assert.equal(await lockAndDial(agentManager, 'CA1'), 'mob');
  await mobile.fire('agent:call_incoming', { agentId: 'mob', sessionId: 'mob:s1', callSid: 'CAchild', from: CALLER });
  assert.deepEqual(await snapshot(agentManager, redis, 'mob'), RINGING);

  await mobile.fire('agent:call_accepted', { agentId: 'mob', sessionId: 'mob:s1', callSid: 'CAchild', from: CALLER });
  assert.equal((await agentManager.getAgentState('mob')).status, 'IN_CALL');
});

function loadVoice(redis) {
  const agentManager = loadAgentManager(redis);
  const voice = loadWithStubs(src('controllers/voiceController.js'), {
    [src('config/redis.js')]: { redisClient: redis },
    [src('config/twilio.js')]: { twilioClient: { calls: Object.assign(() => ({ update: async () => {} }), { create: async () => {} }) } },
    [src('config/pricing.js')]: { CAMPAIGN_CONFIG: {}, isAcaTransferCampaign: () => false },
    [src('services/agentManager.js')]: agentManager,
    [src('services/notificationService.js')]: { isCampaignPaused: async () => false, notifyAgent: async () => {} },
    [src('services/userDataService.js')]: { getUserDoc: async () => null },
    ...Object.fromEntries([
      'services/callLogService.js', 'services/callContestService.js', 'services/contestProofStorage.js',
      'services/phoneRouteService.js', 'services/integrationService.js', 'services/callTraceService.js',
      'services/callQueueService.js', 'queues/qaQueue.js', 'sockets/socketRegistry.js',
    ].map((p) => [src(p), inert()])),
  });
  const call = async (handler, { query = {}, body = {} }) => {
    const res = { set() {}, send(xml) { this.body = String(xml); }, sendStatus(code) { this.statusCode = code; } };
    await handler({ query, body, headers: { host: 'api.test' }, protocol: 'https', originalUrl: '/api/voice/incoming-call' }, res);
    return res;
  };
  const incoming = (callSid) => call(voice.handleIncomingCall, {
    query: { campaign: CAMPAIGN },
    body: { From: CALLER, To: NUMBER, CallSid: callSid, FromState: 'TX' },
  });
  const dialStatus = (agentId, parentCallSid, event, callStatus) => call(voice.handleDialStatus, {
    query: { campaign: CAMPAIGN, agentId, parentCallSid, retryCount: '0' },
    body: { StatusCallbackEvent: event, CallStatus: callStatus, CallSid: `${parentCallSid}-leg`, From: CALLER, To: `client:${agentId}` },
  });
  return { agentManager, incoming, dialStatus };
}

test('inbound call to a mobile agent: longer dial, RINGING on Twilio\'s callback, no second call, released on no-answer', async () => {
  await withEnv({ MOBILE_DIAL_TIMEOUT_SECONDS: '18', VOICE_WEBHOOK_BASE_URL: undefined, API_BASE_URL: undefined }, async () => {
    const redis = fakeRedis();
    const { agentManager, incoming, dialStatus } = loadVoice(redis);
    await goLive(agentManager, redis, 'mob', 'mobile');
    await agentManager.enablePushPresence('mob', 'mob:s1');

    const first = await incoming('CA1');
    assert.match(first.body, /<Dial[^>]*\btimeout="18"/);
    assert.match(first.body, /<Client[^>]*>mob<\/Client>/);
    assert.equal((await agentManager.getAgentState('mob')).status, 'RESERVED');

    // Phone is locked: no socket, so Twilio's callback is the only ring signal.
    assert.equal((await dialStatus('mob', 'CA1', 'ringing', 'ringing')).statusCode, 200);
    assert.deepEqual(await snapshot(agentManager, redis, 'mob'), RINGING);

    // A second caller is queued instead of being sent to the ringing agent.
    const second = await incoming('CA2');
    assert.doesNotMatch(second.body, /<Client/);
    assert.match(second.body, /<Redirect/);
    assert.deepEqual(await snapshot(agentManager, redis, 'mob'), RINGING);
    assert.equal((await agentManager.getPendingCall('mob')).callSid, 'CA1');

    await dialStatus('mob', 'CA1', 'completed', 'no-answer');
    assert.deepEqual(await snapshot(agentManager, redis, 'mob'), IDLE);

    // Callbacks are not ordered: a late "ringing" must not strand the released agent.
    await dialStatus('mob', 'CA1', 'ringing', 'ringing');
    assert.deepEqual(await snapshot(agentManager, redis, 'mob'), IDLE);
    assert.ok(await agentManager.getPushPresenceExpiry('mob'));
  });
});

test('dial-status ringing then answered moves a web agent RESERVED → RINGING → IN_CALL', async () => {
  const redis = fakeRedis();
  const { agentManager, incoming, dialStatus } = loadVoice(redis);
  await goLive(agentManager, redis, 'web1');

  const res = await incoming('CA1');
  assert.match(res.body, /<Dial[^>]*\btimeout="10"/);
  await dialStatus('web1', 'CA1', 'ringing', 'ringing');
  assert.deepEqual(await snapshot(agentManager, redis, 'web1'), RINGING);

  await dialStatus('web1', 'CA1', 'answered', 'in-progress');
  assert.deepEqual(await snapshot(agentManager, redis, 'web1'), { status: 'IN_CALL', inPool: false, ringing: false, busy: true });
  assert.equal((await agentManager.getActiveCall('web1')).from, CALLER);
});
