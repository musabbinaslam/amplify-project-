const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const CALL_SOCKETS_PATH = path.resolve(__dirname, '../src/sockets/callSockets.js');

const DEPS = {
  firebaseAdmin: path.resolve(__dirname, '../src/config/firebaseAdmin.js'),
  agentManager: path.resolve(__dirname, '../src/services/agentManager.js'),
  redis: path.resolve(__dirname, '../src/config/redis.js'),
  walletService: path.resolve(__dirname, '../src/services/walletService.js'),
  pricing: path.resolve(__dirname, '../src/config/pricing.js'),
  socketRegistry: path.resolve(__dirname, '../src/sockets/socketRegistry.js'),
  notificationService: path.resolve(__dirname, '../src/services/notificationService.js'),
  userDataService: path.resolve(__dirname, '../src/services/userDataService.js'),
  campaignAccessService: path.resolve(__dirname, '../src/services/campaignAccessService.js'),
  tenancy: path.resolve(__dirname, '../src/utils/tenancy.js'),
};

function stubModule(modulePath, exports) {
  require.cache[modulePath] = {
    id: modulePath,
    filename: modulePath,
    loaded: true,
    exports,
  };
}

function loadCallSockets({ admin, spies, agentState, pushPresenceExpiry } = {}) {
  delete require.cache[CALL_SOCKETS_PATH];

  const joinAgentCalls = [];
  const leaveAgentCalls = [];
  const removeAgentCalls = [];
  const setAgentRingingCalls = [];
  const confirmCallDeliveredCalls = [];
  const touchHeartbeatCalls = [];
  const getUserDocCalls = [];

  stubModule(DEPS.firebaseAdmin, admin === undefined
    ? { auth: () => ({ verifyIdToken: async () => ({ uid: 'user-1' }) }) }
    : admin);
  stubModule(DEPS.agentManager, {
    getTotalAvailableCount: async () => 0,
    confirmCallDelivered: async (agentId, payload) => {
      confirmCallDeliveredCalls.push({ agentId, payload });
    },
    setAgentRinging: async (agentId) => {
      setAgentRingingCalls.push(agentId);
    },
    touchHeartbeat: async (identity, sessionId, ttl) => {
      touchHeartbeatCalls.push({ identity, sessionId, ttl });
      return { ok: true, sessionId };
    },
    setVoiceReady: async () => {},
    registerAgent: async (agentId, payload) => ({ sessionId: payload?.sessionId }),
    clearActiveCall: async () => {},
    releaseAgent: async () => {},
    getAgentState: async () => (agentState !== undefined ? agentState : {}),
    getPushPresenceExpiry: async () => pushPresenceExpiry ?? null,
    enablePushPresence: async () => Date.now() + 60_000,
    setAgentWrapUp: async () => {},
    removeAgent: async (agentId, sessionId) => {
      removeAgentCalls.push({ agentId, sessionId });
    },
  });
  stubModule(DEPS.redis, { redisClient: { setEx: async () => {} } });
  stubModule(DEPS.walletService, { getBalance: async () => 100000 });
  stubModule(DEPS.pricing, { CAMPAIGN_CONFIG: {} });
  stubModule(DEPS.socketRegistry, {
    joinAgent: (socket, uid) => { joinAgentCalls.push({ socketId: socket.id, uid }); },
    leaveAgent: (socket, uid) => { leaveAgentCalls.push({ socketId: socket.id, uid }); },
  });
  stubModule(DEPS.notificationService, { isCampaignPaused: async () => false });
  stubModule(DEPS.userDataService, {
    getUserDoc: async (id) => {
      getUserDocCalls.push(id);
      return { personaStatus: 'verified', flagged: false };
    },
  });
  stubModule(DEPS.campaignAccessService, { validateAgentCampaignAccess: async () => null });
  stubModule(DEPS.tenancy, { normalizeAgencyId: (value) => value || null });

  const mod = require(CALL_SOCKETS_PATH);
  const collected = spies || {
    joinAgentCalls,
    leaveAgentCalls,
    removeAgentCalls,
    setAgentRingingCalls,
    confirmCallDeliveredCalls,
    touchHeartbeatCalls,
    getUserDocCalls,
  };
  Object.assign(collected, {
    joinAgentCalls,
    leaveAgentCalls,
    removeAgentCalls,
    setAgentRingingCalls,
    confirmCallDeliveredCalls,
    touchHeartbeatCalls,
    getUserDocCalls,
  });
  return { ...mod, spies: collected };
}

function nextError(middleware, socket) {
  return new Promise((resolve) => {
    middleware(socket, (err) => resolve(err || null));
  });
}

function createIo() {
  const middleware = [];
  let onConnection = null;
  return {
    use(fn) { middleware.push(fn); },
    on(event, handler) {
      if (event === 'connection') onConnection = handler;
    },
    emit() {},
    middleware,
    connect(socket) {
      onConnection(socket);
    },
  };
}

function createSocket({ uid = 'user-1', id = 'sock-1' } = {}) {
  const handlers = new Map();
  const emitted = [];
  const socket = {
    id,
    uid,
    handshake: { auth: {}, query: {}, headers: {} },
    on(event, handler) {
      handlers.set(event, handler);
      return socket;
    },
    emit(...args) { emitted.push(args); },
    join() {},
    leave() {},
    async trigger(event, ...args) {
      const handler = handlers.get(event);
      if (!handler) throw new Error(`No handler for ${event}`);
      return handler(...args);
    },
    emitted,
    handlers,
  };
  return socket;
}

test('handshake rejects missing token', async () => {
  const { authenticateCallSocket } = loadCallSockets();
  const err = await nextError(authenticateCallSocket, {
    handshake: { auth: {}, query: {}, headers: {} },
  });
  assert.equal(err.message, 'Missing auth token');
});

test('handshake rejects invalid token', async () => {
  const { authenticateCallSocket } = loadCallSockets({
    admin: {
      auth: () => ({
        verifyIdToken: async () => {
          throw new Error('bad token');
        },
      }),
    },
  });
  const err = await nextError(authenticateCallSocket, {
    handshake: { auth: { token: 'invalid' }, query: {}, headers: {} },
  });
  assert.equal(err.message, 'Unauthorized');
});

test('handshake rejects unavailable Firebase admin', async () => {
  const { authenticateCallSocket } = loadCallSockets({ admin: null });
  const err = await nextError(authenticateCallSocket, {
    handshake: { auth: { token: 'any' }, query: {}, headers: {} },
  });
  assert.equal(err.message, 'Auth service unavailable');
});

test('handshake attaches socket.uid on valid token', async () => {
  const { authenticateCallSocket } = loadCallSockets({
    admin: {
      auth: () => ({
        verifyIdToken: async (token) => {
          assert.equal(token, 'good-token');
          return { uid: 'firebase-uid-9' };
        },
      }),
    },
  });
  const socket = { handshake: { auth: { token: 'good-token' }, query: {}, headers: {} } };
  const err = await nextError(authenticateCallSocket, socket);
  assert.equal(err, null);
  assert.equal(socket.uid, 'firebase-uid-9');
});

test('notification:register joins socket.uid even if client passes a different payload.uid', async () => {
  const { setupCallSockets, spies } = loadCallSockets();
  const io = createIo();
  setupCallSockets(io);
  assert.equal(io.middleware.length, 1);

  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);
  await socket.trigger('notification:register', { uid: 'spoofed-uid' });

  assert.equal(socket.notificationUid, 'real-uid');
  assert.equal(spies.joinAgentCalls.length, 1);
  assert.equal(spies.joinAgentCalls[0].uid, 'real-uid');
  assert.equal(socket.agentId, undefined);
});

test('agent:go_live ignores spoofed payload.agentId and uses socket.uid', async () => {
  const { setupCallSockets, spies } = loadCallSockets();
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('agent:go_live', {
    agentId: 'spoofed-agent',
    campaign: 'fe_inbounds_short',
    sessionId: 'session-1',
  });

  assert.equal(socket.agentId, 'real-uid');
  assert.deepEqual(spies.getUserDocCalls, ['real-uid']);
  assert.equal(spies.joinAgentCalls.at(-1).uid, 'real-uid');
  const pending = socket.emitted.find(([event]) => event === 'agent:live_pending');
  assert.ok(pending);
  assert.equal(pending[1].identity, 'real-uid');
});

test('agent:heartbeat ignores spoofed payload.agentId and uses socket.uid', async () => {
  const { setupCallSockets, spies } = loadCallSockets();
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('agent:heartbeat', {
    agentId: 'spoofed-agent',
    sessionId: 'session-1',
  });

  assert.equal(spies.touchHeartbeatCalls.length, 1);
  assert.equal(spies.touchHeartbeatCalls[0].identity, 'real-uid');
});

test('agent:call_incoming ignores spoofed payload.agentId and uses socket.uid', async () => {
  const { setupCallSockets, spies } = loadCallSockets();
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('agent:call_incoming', { agentId: 'spoofed-agent' });

  assert.deepEqual(spies.setAgentRingingCalls, ['real-uid']);
});

test('agent:call_accepted ignores spoofed payload.agentId and uses socket.uid', async () => {
  const { setupCallSockets, spies } = loadCallSockets();
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('agent:call_accepted', {
    agentId: 'spoofed-agent',
    callSid: 'CA123',
  });

  assert.equal(spies.confirmCallDeliveredCalls.length, 1);
  assert.equal(spies.confirmCallDeliveredCalls[0].agentId, 'real-uid');
});

test('notification-only socket disconnect does not call agentManager.removeAgent', async () => {
  const { setupCallSockets, spies } = loadCallSockets();
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('notification:register', { uid: 'spoofed-uid' });
  assert.equal(socket.agentId, undefined);

  await socket.trigger('disconnect');

  assert.equal(spies.removeAgentCalls.length, 0);
});

test('agent:resume ignores spoofed payload.agentId and uses socket.uid', async () => {
  const { setupCallSockets, spies } = loadCallSockets({
    agentState: { sessionId: 'session-1', status: 'AVAILABLE', campaignId: 'fe_inbounds_short' },
    pushPresenceExpiry: Date.now() + 60_000,
  });
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('agent:resume', {
    agentId: 'spoofed-agent',
    sessionId: 'session-1',
  });

  assert.equal(socket.agentId, 'real-uid');
  assert.equal(spies.joinAgentCalls.at(-1).uid, 'real-uid');
  const resumed = socket.emitted.find(([event]) => event === 'agent:resumed');
  assert.ok(resumed);
  assert.equal(resumed[1].identity, 'real-uid');
});

test('agent:go_offline without socket.agentId ignores spoofed payload.agentId', async () => {
  const { setupCallSockets, spies } = loadCallSockets({
    agentState: { sessionId: 'session-1' },
    pushPresenceExpiry: Date.now() + 60_000,
  });
  const io = createIo();
  setupCallSockets(io);
  const socket = createSocket({ uid: 'real-uid' });
  io.connect(socket);

  await socket.trigger('agent:go_offline', {
    agentId: 'spoofed-agent',
    sessionId: 'session-1',
  });

  assert.equal(spies.removeAgentCalls.length, 1);
  assert.equal(spies.removeAgentCalls[0].agentId, 'real-uid');
});
