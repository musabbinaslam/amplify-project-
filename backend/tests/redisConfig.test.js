const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const REDIS_CONFIG_PATH = path.resolve(__dirname, '../src/config/redis.js');
const REDIS_PKG_PATH = require.resolve('redis');

const ENV_KEYS = ['REDIS_URL', 'NODE_ENV', 'PM2_INSTANCES', 'instances'];

const savedEnv = {};
for (const key of ENV_KEYS) {
  savedEnv[key] = process.env[key];
}

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
}

function unloadRedisConfig() {
  delete require.cache[REDIS_CONFIG_PATH];
}

function loadRedisConfig({ mockCreateClient } = {}) {
  unloadRedisConfig();
  const originalRedis = require.cache[REDIS_PKG_PATH];
  if (mockCreateClient) {
    require.cache[REDIS_PKG_PATH] = {
      id: REDIS_PKG_PATH,
      filename: REDIS_PKG_PATH,
      loaded: true,
      exports: { createClient: mockCreateClient },
    };
  }
  try {
    return require(REDIS_CONFIG_PATH);
  } finally {
    if (mockCreateClient) {
      if (originalRedis) require.cache[REDIS_PKG_PATH] = originalRedis;
      else delete require.cache[REDIS_PKG_PATH];
    }
  }
}

afterEach(() => {
  restoreEnv();
  unloadRedisConfig();
});

describe('connectRedis fail-closed', () => {
  it('rejects when REDIS_URL is set and connection fails (no mock fallback)', async () => {
    const failedClient = {
      destroyed: false,
      on() {},
      connect: async () => {
        throw new Error('ECONNREFUSED');
      },
      destroy() {
        this.destroyed = true;
      },
      disconnect: async () => {},
    };

    const { connectRedis, redisClient } = loadRedisConfig({
      mockCreateClient: () => failedClient,
    });

    process.env.REDIS_URL = 'redis://127.0.0.1:1';
    delete process.env.NODE_ENV;
    delete process.env.PM2_INSTANCES;
    delete process.env.instances;

    await assert.rejects(
      () => connectRedis(),
      (err) => {
        assert.match(err.message, /ECONNREFUSED/);
        return true;
      },
    );
    assert.equal(failedClient.destroyed, true);
    // Module still exports a usable client (initial mock default); boot did not swap in a silent fallback.
    assert.equal(await redisClient.ping(), 'PONG');
  });

  it('rejects when REDIS_URL is unset in production', async () => {
    const { connectRedis } = loadRedisConfig();
    delete process.env.REDIS_URL;
    process.env.NODE_ENV = 'production';
    delete process.env.PM2_INSTANCES;
    delete process.env.instances;

    await assert.rejects(
      () => connectRedis(),
      (err) => {
        assert.match(err.message, /REDIS_URL is required in production or multi-instance mode/);
        return true;
      },
    );
  });

  it('rejects when REDIS_URL is unset with PM2_INSTANCES > 1', async () => {
    const { connectRedis } = loadRedisConfig();
    delete process.env.REDIS_URL;
    process.env.NODE_ENV = 'development';
    process.env.PM2_INSTANCES = '2';
    delete process.env.instances;

    await assert.rejects(
      () => connectRedis(),
      (err) => {
        assert.match(err.message, /REDIS_URL is required in production or multi-instance mode/);
        return true;
      },
    );
  });

  it('succeeds on in-memory mock when REDIS_URL is unset in local single-process dev', async () => {
    const { connectRedis, redisClient } = loadRedisConfig();
    delete process.env.REDIS_URL;
    process.env.NODE_ENV = 'development';
    delete process.env.PM2_INSTANCES;
    delete process.env.instances;

    await connectRedis();
    assert.equal(await redisClient.ping(), 'PONG');
  });
});
