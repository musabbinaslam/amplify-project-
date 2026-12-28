const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createFakeRedis, loadWithStubs } = require('./helpers/fakeRedis');

const src = (p) => path.resolve(__dirname, '../src', p);

function loadAgentManager(redis) {
  return loadWithStubs(src('services/agentManager.js'), {
    [src('config/redis.js')]: { redisClient: redis },
    [src('services/callTraceService.js')]: new Proxy({}, { get: () => () => {} }),
  });
}

async function goLive(agentManager, redis, agentId, sessionId, client) {
  await agentManager.registerAgent(agentId, { campaign: 'fe_inbounds', sessionId, client, licensedStates: ['TX'] });
  await redis.setEx(`agent:heartbeat:${agentId}`, 35, sessionId);
  await agentManager.setVoiceReady(agentId, sessionId, 35);
}

test('keeper keeps a push-presence agent routable without socket heartbeats', async () => {
  const redis = createFakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'agentA', 'agentA:s1', 'mobile');
  const expiresAt = await agentManager.enablePushPresence('agentA', 'agentA:s1');
  assert.ok(expiresAt > Date.now());

  // Simulate a locked phone: heartbeat key and voice-ready expire, score goes stale.
  await redis.del('agent:heartbeat:agentA');
  await agentManager.clearVoiceReady('agentA');
  await redis.zAdd('agents:heartbeats', { score: Date.now() - 5 * 60 * 1000, value: 'agentA' });

  const removed = await agentManager.sweepPushPresence();
  assert.deepEqual(removed, []);
  assert.equal(await redis.get('agent:heartbeat:agentA'), 'agentA:s1');
  assert.equal(await agentManager.hasVoiceReady('agentA'), true);
  assert.ok((await redis.zScore('agents:heartbeats', 'agentA')) > Date.now() - 5000);

  const presence = await agentManager.validateAgentPresence('fe_inbounds', 'agentA', {
    requireVoiceReady: true,
    requireAvailable: true,
  });
  assert.equal(presence.ok, true);
  assert.equal(presence.data.client, 'mobile');
});

test('expired push presence takes an idle agent offline but never one on a call', async () => {
  const redis = createFakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'idle', 'idle:s1', 'mobile');
  await goLive(agentManager, redis, 'busy', 'busy:s1', 'mobile');
  await redis.zAdd('agents:push_presence', { score: Date.now() - 1000, value: 'idle' });
  await redis.zAdd('agents:push_presence', { score: Date.now() - 1000, value: 'busy' });
  await agentManager.upsertActiveCall('busy', { callSid: 'CA1', from: '+15550001111', campaignId: 'fe_inbounds' });

  const removed = await agentManager.sweepPushPresence();
  assert.deepEqual(removed, ['idle']);
  assert.equal(await agentManager.getAgentState('idle'), null);
  assert.equal(await redis.zScore('agents:push_presence', 'idle'), null);
  assert.ok(await agentManager.getAgentState('busy'));
  assert.ok(await agentManager.getPushPresenceExpiry('busy'));
});

test('push presence is tied to the session and cleared whenever the agent is removed', async () => {
  const redis = createFakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'agentA', 'agentA:s1', 'mobile');

  assert.equal(await agentManager.enablePushPresence('agentA', 'agentA:other'), null);
  assert.equal(await agentManager.enablePushPresence('ghost', 'ghost:s1'), null);
  assert.ok(await agentManager.enablePushPresence('agentA', 'agentA:s1'));

  await agentManager.removeAgent('agentA', 'agentA:s1');
  assert.equal(await agentManager.getPushPresenceExpiry('agentA'), null);
  assert.equal(await agentManager.refreshPushPresence('agentA'), false);
});

test('going live again (for example on the web dialer) drops the old push presence', async () => {
  const redis = createFakeRedis();
  const agentManager = loadAgentManager(redis);
  await goLive(agentManager, redis, 'agentA', 'agentA:s1', 'mobile');
  await agentManager.enablePushPresence('agentA', 'agentA:s1');
  await goLive(agentManager, redis, 'agentA', 'agentA:s2', 'web');
  assert.equal(await agentManager.getPushPresenceExpiry('agentA'), null);
  assert.equal((await agentManager.getAgentState('agentA')).client, 'web');
  assert.equal(await agentManager.refreshPushPresence('agentA'), false);
});

// ── Socket handlers ─────────────────────────────────────────────────────────

function loadSockets(redis) {
  const agentManager = loadAgentManager(redis);
  const rooms = new Map();
  const socketRegistry = {
    joinAgent: (socket, uid) => rooms.set(socket.id, uid),
    leaveAgent: (socket) => rooms.delete(socket.id),
    emitToAgent: async () => {},
  };
  const { setupCallSockets } = loadWithStubs(src('sockets/callSockets.js'), {
    [src('config/firebaseAdmin.js')]: {
      auth: () => ({ verifyIdToken: async () => ({ uid: 'unused' }) }),
    },
    [src('config/redis.js')]: { redisClient: redis },
    [src('services/agentManager.js')]: agentManager,
    [src('services/walletService.js')]: { getBalance: async () => 100000 },
    [src('config/pricing.js')]: { CAMPAIGN_CONFIG: { fe_inbounds: { price: 25, buffer: 10 } } },
    [src('sockets/socketRegistry.js')]: socketRegistry,
    [src('services/notificationService.js')]: { isCampaignPaused: async () => false },
    [src('services/userDataService.js')]: { getUserDoc: async () => ({ personaStatus: 'verified' }) },
    [src('services/campaignAccessService.js')]: { validateAgentCampaignAccess: async () => null },
  });
  const io = new EventEmitter();
  io.emit = () => true; // broadcasts are not under test
  io.use = () => io;
  const listeners = [];
  io.on = (event, cb) => { if (event === 'connection') listeners.push(cb); return io; };
  setupCallSockets(io);

  let n = 0;
  const connect = (uid) => {
    const handlers = new Map();
    const sent = [];
    const socket = {
      id: `sock${++n}`,
      uid,
      on: (event, cb) => handlers.set(event, cb),
      emit: (event, payload) => sent.push({ event, payload }),
    };
    listeners.forEach((cb) => cb(socket));
    return {
      socket,
      sent,
      fire: (event, payload) => handlers.get(event)(payload),
      last: (event) => [...sent].reverse().find((m) => m.event === event)?.payload,
    };
  };
  return { agentManager, connect };
}

async function socketGoLive(client, agentId, sessionId, extra = {}) {
  await client.fire('agent:go_live', { agentId, campaign: 'fe_inbounds', sessionId, licensedStates: [], ...extra });
  assert.ok(client.last('agent:live_pending'), 'go_live should be acknowledged');
  await client.fire('agent:pool_ready');
  return client.last('agent:live_confirmed');
}

test('web agent: socket disconnect still takes the agent offline (unchanged)', async () => {
  const { agentManager, connect } = loadSockets(createFakeRedis());
  const web = connect('webAgent');
  const confirmed = await socketGoLive(web, 'webAgent', 'webAgent:s1');
  assert.equal(confirmed.status, 'AVAILABLE');
  assert.equal(confirmed.pushPresenceExpiresAt, undefined);
  assert.equal((await agentManager.getAgentState('webAgent')).client, 'web');

  await web.fire('disconnect');
  assert.equal(await agentManager.getAgentState('webAgent'), null);
});

test('mobile agent: stays live across a socket drop and can resume or go offline', async () => {
  const { agentManager, connect } = loadSockets(createFakeRedis());
  const first = connect('mob');
  const confirmed = await socketGoLive(first, 'mob', 'mob:s1', { client: 'mobile', presence: 'push' });
  assert.ok(confirmed.pushPresenceExpiresAt > Date.now());

  await first.fire('disconnect'); // phone locked
  const state = await agentManager.getAgentState('mob');
  assert.equal(state?.status, 'AVAILABLE');
  assert.equal(state.client, 'mobile');

  const wrong = connect('mob');
  await wrong.fire('agent:resume', { agentId: 'mob', sessionId: 'mob:guess' });
  assert.deepEqual(wrong.last('agent:resume_failed'), { reason: 'not_live' });
  await wrong.fire('agent:go_offline', { agentId: 'mob', sessionId: 'mob:guess' });
  assert.ok(await agentManager.getAgentState('mob'), 'a wrong session must not take the agent offline');

  const back = connect('mob');
  await back.fire('agent:resume', { agentId: 'mob', sessionId: 'mob:s1' });
  const resumed = back.last('agent:resumed');
  assert.equal(resumed.sessionId, 'mob:s1');
  assert.equal(resumed.campaignId, 'fe_inbounds');
  assert.equal(back.socket.agentId, 'mob');

  await back.fire('disconnect'); // locked again
  assert.ok(await agentManager.getAgentState('mob'));

  const fresh = connect('mob'); // app reopened, user taps Go offline before resume completes
  await fresh.fire('agent:go_offline', { agentId: 'mob', sessionId: 'mob:s1' });
  assert.equal(await agentManager.getAgentState('mob'), null);
  assert.equal(await agentManager.getPushPresenceExpiry('mob'), null);

  const late = connect('mob');
  await late.fire('agent:resume', { agentId: 'mob', sessionId: 'mob:s1' });
  assert.deepEqual(late.last('agent:resume_failed'), { reason: 'not_live' });
});

test('mobile agent: explicit go offline on the live socket removes push presence', async () => {
  const { agentManager, connect } = loadSockets(createFakeRedis());
  const client = connect('mob');
  await socketGoLive(client, 'mob', 'mob:s1', { client: 'mobile', presence: 'push' });
  await client.fire('agent:go_offline', { sessionId: 'mob:s1' });
  assert.equal(await agentManager.getAgentState('mob'), null);
  assert.equal(await agentManager.getPushPresenceExpiry('mob'), null);
  await client.fire('disconnect');
  assert.equal(await agentManager.getAgentState('mob'), null);
});
