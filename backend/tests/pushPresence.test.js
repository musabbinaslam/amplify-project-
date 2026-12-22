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

/** Stand-in for firebase-admin: the ID token `token-<uid>` belongs to user `<uid>`. */
const fakeFirebaseAdmin = {
  auth: () => ({
    verifyIdToken: async (token) => {
      if (!String(token).startsWith('token-')) throw new Error('Decoding Firebase ID token failed');
      return { uid: String(token).slice('token-'.length) };
    },
  }),
};

function loadSockets(redis) {
  const agentManager = loadAgentManager(redis);
  const rooms = new Map();
  const socketRegistry = {
    joinAgent: (socket, uid) => rooms.set(socket.id, uid),
    leaveAgent: (socket) => rooms.delete(socket.id),
    emitToAgent: async () => {},
  };
  const socketAuth = loadWithStubs(src('sockets/socketAuth.js'), {
    [src('config/firebaseAdmin.js')]: fakeFirebaseAdmin,
  });
  const { setupCallSockets } = loadWithStubs(src('sockets/callSockets.js'), {
    [src('sockets/socketAuth.js')]: socketAuth,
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
  const listeners = [];
  const middleware = [];
  io.on = (event, cb) => { if (event === 'connection') listeners.push(cb); return io; };
  io.use = (fn) => { middleware.push(fn); return io; };
  setupCallSockets(io);

  let n = 0;
  /**
   * Opens a socket the way Socket.IO does: handshake middleware first, handlers only
   * if it passes. `uid` signs in as that user; pass `{ token }` to send a raw token
   * (or none). Resolves to `{ rejected: <message> }` when the handshake is refused.
   */
  const connect = async (who) => {
    const token = typeof who === 'string' ? `token-${who}` : who?.token;
    const handlers = new Map();
    const sent = [];
    const socket = {
      id: `sock${++n}`,
      handshake: { auth: token === undefined ? {} : { token }, query: {}, headers: {} },
      on: (event, cb) => handlers.set(event, cb),
      emit: (event, payload) => sent.push({ event, payload }),
    };
    for (const fn of middleware) {
      const err = await new Promise((resolve) => fn(socket, resolve));
      if (err) return { socket, rejected: err.message };
    }
    listeners.forEach((cb) => cb(socket));
    return {
      socket,
      sent,
      fire: (event, payload) => handlers.get(event)(payload),
      last: (event) => [...sent].reverse().find((m) => m.event === event)?.payload,
    };
  };
  return { agentManager, connect, rooms };
}

async function socketGoLive(client, agentId, sessionId, extra = {}) {
  await client.fire('agent:go_live', { agentId, campaign: 'fe_inbounds', sessionId, licensedStates: [], ...extra });
  assert.ok(client.last('agent:live_pending'), 'go_live should be acknowledged');
  await client.fire('agent:pool_ready');
  return client.last('agent:live_confirmed');
}

test('web agent: socket disconnect still takes the agent offline (unchanged)', async () => {
  const { agentManager, connect } = loadSockets(createFakeRedis());
  const web = await connect('webAgent');
  const confirmed = await socketGoLive(web, 'webAgent', 'webAgent:s1');
  assert.equal(confirmed.status, 'AVAILABLE');
  assert.equal(confirmed.pushPresenceExpiresAt, undefined);
  assert.equal((await agentManager.getAgentState('webAgent')).client, 'web');

  await web.fire('disconnect');
  assert.equal(await agentManager.getAgentState('webAgent'), null);
});

test('mobile agent: stays live across a socket drop and can resume or go offline', async () => {
  const { agentManager, connect } = loadSockets(createFakeRedis());
  const first = await connect('mob');
  const confirmed = await socketGoLive(first, 'mob', 'mob:s1', { client: 'mobile', presence: 'push' });
  assert.ok(confirmed.pushPresenceExpiresAt > Date.now());

  await first.fire('disconnect'); // phone locked
  const state = await agentManager.getAgentState('mob');
  assert.equal(state?.status, 'AVAILABLE');
  assert.equal(state.client, 'mobile');

  const wrong = await connect('mob');
  await wrong.fire('agent:resume', { agentId: 'mob', sessionId: 'mob:guess' });
  assert.deepEqual(wrong.last('agent:resume_failed'), { reason: 'not_live' });
  await wrong.fire('agent:go_offline', { agentId: 'mob', sessionId: 'mob:guess' });
  assert.ok(await agentManager.getAgentState('mob'), 'a wrong session must not take the agent offline');

  const back = await connect('mob');
  await back.fire('agent:resume', { agentId: 'mob', sessionId: 'mob:s1' });
  const resumed = back.last('agent:resumed');
  assert.equal(resumed.sessionId, 'mob:s1');
  assert.equal(resumed.campaignId, 'fe_inbounds');
  assert.equal(back.socket.agentId, 'mob');

  await back.fire('disconnect'); // locked again
  assert.ok(await agentManager.getAgentState('mob'));

  const fresh = await connect('mob'); // app reopened, user taps Go offline before resume completes
  await fresh.fire('agent:go_offline', { agentId: 'mob', sessionId: 'mob:s1' });
  assert.equal(await agentManager.getAgentState('mob'), null);
  assert.equal(await agentManager.getPushPresenceExpiry('mob'), null);

  const late = await connect('mob');
  await late.fire('agent:resume', { agentId: 'mob', sessionId: 'mob:s1' });
  assert.deepEqual(late.last('agent:resume_failed'), { reason: 'not_live' });
});

test('mobile agent: explicit go offline on the live socket removes push presence', async () => {
  const { agentManager, connect } = loadSockets(createFakeRedis());
  const client = await connect('mob');
  await socketGoLive(client, 'mob', 'mob:s1', { client: 'mobile', presence: 'push' });
  await client.fire('agent:go_offline', { sessionId: 'mob:s1' });
  assert.equal(await agentManager.getAgentState('mob'), null);
  assert.equal(await agentManager.getPushPresenceExpiry('mob'), null);
  await client.fire('disconnect');
  assert.equal(await agentManager.getAgentState('mob'), null);
});

// ── Socket authentication ───────────────────────────────────────────────────

/** Runs `fn` with SOCKET_AUTH_MODE set (or unset), then puts the old value back. */
async function withAuthMode(mode, fn) {
  const before = process.env.SOCKET_AUTH_MODE;
  if (mode === undefined) delete process.env.SOCKET_AUTH_MODE;
  else process.env.SOCKET_AUTH_MODE = mode;
  try {
    return await fn();
  } finally {
    if (before === undefined) delete process.env.SOCKET_AUTH_MODE;
    else process.env.SOCKET_AUTH_MODE = before;
  }
}

test('socket auth: a connection without a valid ID token is refused', async () => {
  await withAuthMode(undefined, async () => {
    const { connect } = loadSockets(createFakeRedis());
    assert.equal((await connect()).rejected, 'Missing auth token');
    assert.equal((await connect({ token: '' })).rejected, 'Missing auth token');
    assert.equal((await connect({ token: 'forged' })).rejected, 'Unauthorized');

    const ok = await connect('userA');
    assert.equal(ok.rejected, undefined);
    assert.equal(ok.socket.uid, 'userA');
  });
});

test('socket auth: user A cannot register for user B\'s notifications', async () => {
  const { connect, rooms } = loadSockets(createFakeRedis());
  const a = await connect('userA');

  await a.fire('notification:register', { uid: 'userB' });
  assert.equal(rooms.has(a.socket.id), false, 'must not join agent:userB');

  await a.fire('notification:register', { uid: 'userA' });
  assert.equal(rooms.get(a.socket.id), 'userA');

  // The uid in the payload is optional: the token already says who this is.
  const again = await connect('userA');
  await again.fire('notification:register');
  assert.equal(rooms.get(again.socket.id), 'userA');
});

test('socket auth: user A cannot go live as user B', async () => {
  const { agentManager, connect, rooms } = loadSockets(createFakeRedis());
  const a = await connect('userA');

  await a.fire('agent:go_live', { agentId: 'userB', campaign: 'fe_inbounds', sessionId: 'userB:fake', licensedStates: [] });
  assert.equal(a.last('agent:go_live_error')?.code, 'IDENTITY_MISMATCH');
  assert.equal(a.last('agent:live_pending'), undefined);
  assert.equal(rooms.has(a.socket.id), false, 'must not join agent:userB');
  await a.fire('agent:pool_ready');
  assert.equal(await agentManager.getAgentState('userB'), null);

  // Without an agentId the socket goes live as itself.
  await a.fire('agent:go_live', { campaign: 'fe_inbounds', sessionId: 'userA:s1', licensedStates: [] });
  assert.equal(a.last('agent:live_pending').identity, 'userA');
  await a.fire('agent:pool_ready');
  assert.equal((await agentManager.getAgentState('userA'))?.status, 'AVAILABLE');
  assert.equal(await agentManager.getAgentState('userB'), null);
});

test('socket auth: user A cannot take user B offline, resume as B, or touch B\'s call state', async () => {
  const redis = createFakeRedis();
  const { agentManager, connect, rooms } = loadSockets(redis);
  const b = await connect('userB');
  await socketGoLive(b, 'userB', 'userB:s1', { client: 'mobile', presence: 'push' });
  await b.fire('disconnect'); // B's phone is locked: live on push presence, no socket

  // A knows B's uid and even B's exact session id.
  const a = await connect('userA');

  await a.fire('agent:go_offline', { agentId: 'userB', sessionId: 'userB:s1' });
  assert.equal((await agentManager.getAgentState('userB'))?.status, 'AVAILABLE', 'B must stay live');
  assert.ok(await agentManager.getPushPresenceExpiry('userB'));

  await a.fire('agent:resume', { agentId: 'userB', sessionId: 'userB:s1' });
  assert.deepEqual(a.last('agent:resume_failed'), { reason: 'forbidden' });
  assert.equal(a.socket.agentId, undefined);
  assert.equal(rooms.has(a.socket.id), false, 'must not join agent:userB');

  await a.fire('agent:call_incoming', { agentId: 'userB', callSid: 'CAfake' });
  await a.fire('agent:call_accepted', { agentId: 'userB', callSid: 'CAfake', from: '+15550001111', campaignId: 'fe_inbounds' });
  const state = await agentManager.getAgentState('userB');
  assert.equal(state.status, 'AVAILABLE', 'B must not be marked ringing or on a call');

  const before = await redis.zScore('agents:heartbeats', 'userB');
  await redis.zAdd('agents:heartbeats', { score: 1, value: 'userB' });
  await a.fire('agent:heartbeat', { agentId: 'userB', sessionId: 'userB:s1' });
  assert.equal(await redis.zScore('agents:heartbeats', 'userB'), 1, 'A must not beat for B');
  await redis.zAdd('agents:heartbeats', { score: before, value: 'userB' });

  // Disconnecting A's socket leaves B alone, and B can still come back.
  await a.fire('disconnect');
  assert.ok(await agentManager.getAgentState('userB'));
  const back = await connect('userB');
  await back.fire('agent:resume', { agentId: 'userB', sessionId: 'userB:s1' });
  assert.equal(back.last('agent:resumed')?.sessionId, 'userB:s1');
});

test('socket auth: rollout mode accepts old clients without a token but still binds new ones', async () => {
  await withAuthMode('log', async () => {
    const { agentManager, connect, rooms } = loadSockets(createFakeRedis());

    // Old web build: no token, ids come from payloads as before.
    const legacy = await connect();
    assert.equal(legacy.rejected, undefined);
    await legacy.fire('notification:register', { uid: 'oldTab' });
    assert.equal(rooms.get(legacy.socket.id), 'oldTab');
    const confirmed = await socketGoLive(legacy, 'oldTab', 'oldTab:s1');
    assert.equal(confirmed.status, 'AVAILABLE');

    // A bad token is never waved through, and a signed-in socket cannot name someone else.
    assert.equal((await connect({ token: 'forged' })).rejected, 'Unauthorized');
    const a = await connect('userA');
    await a.fire('notification:register', { uid: 'oldTab' });
    assert.equal(rooms.has(a.socket.id), false);
    await a.fire('agent:go_offline', { agentId: 'oldTab', sessionId: 'oldTab:s1' });
    assert.ok(await agentManager.getAgentState('oldTab'));
  });
});
