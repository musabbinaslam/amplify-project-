const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const firebaseAdminPath = path.resolve(__dirname, '../src/config/firebaseAdmin.js');
const firestoreDbPath = path.resolve(__dirname, '../src/config/firestoreDb.js');
const callLogServicePath = path.resolve(__dirname, '../src/services/callLogService.js');
const callTracePath = path.resolve(__dirname, '../src/services/callTraceService.js');
const walletServicePath = path.resolve(__dirname, '../src/services/walletService.js');
const readCachePath = path.resolve(__dirname, '../src/utils/readCache.js');
const voiceControllerPath = path.resolve(__dirname, '../src/controllers/voiceController.js');
const agentManagerPath = path.resolve(__dirname, '../src/services/agentManager.js');
const socketRegistryPath = path.resolve(__dirname, '../src/sockets/socketRegistry.js');

const FIRESTORE_GET_ERROR = new Error('FAILED_PRECONDITION: The query requires an index');

function createRejectingDb() {
  const query = {
    orderBy() { return this; },
    where() { return this; },
    limit() { return this; },
    async get() { throw FIRESTORE_GET_ERROR; },
  };
  return {
    collection() {
      return {
        doc() {
          return {
            collection() { return query; },
          };
        },
      };
    },
  };
}

function stubModule(modulePath, exports) {
  delete require.cache[modulePath];
  require.cache[modulePath] = { exports };
}

function restoreModules(paths) {
  for (const modulePath of paths) {
    delete require.cache[modulePath];
  }
}

function loadCallLogService({ admin = { mocked: true }, db = createRejectingDb() } = {}) {
  stubModule(firebaseAdminPath, admin);
  stubModule(firestoreDbPath, { getDb: () => db });
  stubModule(callTracePath, { trace() {}, clearLiveSoon() {} });
  stubModule(walletServicePath, { deductCredits: async () => 9999 });
  stubModule(readCachePath, { invalidateNamespaceSoon() {} });
  delete require.cache[callLogServicePath];
  return require(callLogServicePath);
}

function createRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    set(key, value) {
      this.headers[key] = value;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('getLogsByUser rejects when Firestore get() fails', async () => {
  const callLogService = loadCallLogService();
  try {
    await assert.rejects(
      () => callLogService.getLogsByUser('agent_uid_1', 500),
      FIRESTORE_GET_ERROR,
    );
  } finally {
    restoreModules([
      firebaseAdminPath,
      firestoreDbPath,
      callTracePath,
      walletServicePath,
      readCachePath,
      callLogServicePath,
    ]);
  }
});

test('getLogs responds 500 instead of 200 [] when getLogsByUser rejects', async () => {
  stubModule(callLogServicePath, {
    getLogsByUser: async () => {
      throw FIRESTORE_GET_ERROR;
    },
  });
  stubModule(agentManagerPath, {});
  stubModule(socketRegistryPath, { emitToAgent: async () => true });
  delete require.cache[voiceControllerPath];

  try {
    const voiceController = require(voiceControllerPath);
    const res = createRes();
    await voiceController.getLogs(
      { user: { uid: 'agent_uid_1' }, query: {} },
      res,
    );

    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: 'Failed to load call logs' });
    assert.equal(Array.isArray(res.body), false);
  } finally {
    restoreModules([
      callLogServicePath,
      agentManagerPath,
      socketRegistryPath,
      voiceControllerPath,
    ]);
  }
});
