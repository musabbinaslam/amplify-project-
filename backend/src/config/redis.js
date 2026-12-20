require('dotenv').config();
const { createClient } = require('redis');

/** Namespace Redis keys per deploy (e.g. staging vs production). Set on staging when both share one Upstash DB. */
function getRedisKeyPrefix() {
    const raw = String(process.env.REDIS_KEY_PREFIX || '').trim();
    if (!raw) return '';
    return raw.endsWith(':') ? raw : `${raw}:`;
}

function prefixRedisKey(key, prefix) {
    if (!prefix || key == null || typeof key !== 'string') return key;
    return `${prefix}${key}`;
}

const REDIS_KEY_ARG_COMMANDS = new Set([
    'get', 'getDel', 'set', 'setEx', 'del', 'exists',
    'hGet', 'hGetAll', 'hSet', 'hDel', 'hKeys',
    'sAdd', 'sRem', 'sMembers', 'sCard', 'sIsMember',
    'zAdd', 'zRem', 'zRange', 'zCard', 'zScore', 'zRangeByScore', 'zRangeWithScores', 'zRemRangeByRank',
    'lPush', 'rPop', 'lLen', 'expire',
]);

/** Upstash disables KEYS on large DBs — always implement via SCAN. */
async function scanMatchKeys(client, match = '*') {
    const ids = [];
    let cursor = '0';
    do {
        const reply = await client.scan(String(cursor ?? '0'), {
            MATCH: match,
            COUNT: 200,
        });
        cursor = String(reply?.cursor ?? reply?.[0] ?? '0');
        const batch = reply?.keys ?? reply?.[1] ?? [];
        for (const key of batch) ids.push(key);
    } while (cursor !== '0');
    return ids;
}

function wrapRedisClient(client, prefix = '') {
    return new Proxy(client, {
        get(target, prop) {
            // Never call Redis KEYS — Upstash rejects it once the keyspace is large.
            if (prop === 'keys' || prop === 'KEYS') {
                return async (match = '*') => {
                    const pattern = prefix ? prefixRedisKey(match, prefix) : match;
                    return scanMatchKeys(target, pattern);
                };
            }

            const orig = target[prop];
            if (typeof orig !== 'function') return orig;

            if (prop === 'scanIterator') {
                return async function* scanWithPrefix(opts = {}) {
                    const nextOpts = { ...opts };
                    if (prefix && nextOpts.MATCH) {
                        nextOpts.MATCH = prefixRedisKey(nextOpts.MATCH, prefix);
                    }
                    yield* target.scanIterator(nextOpts);
                };
            }

            if (prop === 'scan') {
                return (cursor, opts = {}) => {
                    const nextOpts = { ...opts };
                    if (prefix && nextOpts.MATCH) {
                        nextOpts.MATCH = prefixRedisKey(nextOpts.MATCH, prefix);
                    }
                    // node-redis v5: cursor must be string | Buffer
                    return target.scan(String(cursor ?? '0'), nextOpts);
                };
            }

            if (!prefix || !REDIS_KEY_ARG_COMMANDS.has(prop)) {
                return orig.bind(target);
            }

            return (...args) => {
                if (args.length > 0) args[0] = prefixRedisKey(args[0], prefix);
                return orig.apply(target, args);
            };
        },
    });
}

function applyRedisKeyPrefix(client) {
    const prefix = getRedisKeyPrefix();
    if (prefix) {
        console.log(`[Redis] Using key prefix "${prefix}" (staging/production isolation)`);
    }
    // Always wrap so keys() is SCAN-backed even without a prefix (Upstash-safe).
    return wrapRedisClient(client, prefix);
}

// ─── In-Memory Mock (used locally when no REDIS_URL is set) ────────────────
const storage = new Map();
const sets = new Map();
const sortedSets = new Map(); // key → Map<member, score>

function getSortedSet(key) {
    if (!sortedSets.has(key)) sortedSets.set(key, new Map());
    return sortedSets.get(key);
}

const clientMock = {
    isOpen: true,
    connect: async () => console.log('✅ Connected to In-Memory Mock (No Local Redis Required)'),
    hSet: async (key, field, value) => {
        if (!storage.has(key)) storage.set(key, {});
        if (value === undefined) {
             storage.set(key, { ...storage.get(key), ...field });
        } else {
             storage.get(key)[field] = value;
        }
        return 1;
    },
    get: async (key) => storage.has(key) ? storage.get(key) : null,
    getDel: async (key) => {
        if (!storage.has(key)) return null;
        const val = storage.get(key);
        storage.delete(key);
        return val;
    },
    set: async (key, value, options = {}) => {
        const nx = Boolean(options.NX);
        const ex = Number(options.EX);
        if (nx && storage.has(key)) return null;
        storage.set(key, value);
        if (Number.isFinite(ex) && ex > 0) {
            setTimeout(() => {
                if (storage.get(key) === value) storage.delete(key);
            }, ex * 1000);
        }
        return 'OK';
    },
    setEx: async (key, seconds, value) => {
        storage.set(key, value);
        setTimeout(() => storage.delete(key), seconds * 1000);
        return 'OK';
    },
    exists: async (key) => storage.has(key) ? 1 : 0,
    ping: async () => 'PONG',
    hGetAll: async (key) => storage.get(key) || null,
    del: async (key) => {
        storage.delete(key);
        return 1;
    },
    // ── Regular Sets ────────────────────────────────────────────────────────
    sAdd: async (key, value) => {
        if (!sets.has(key)) sets.set(key, new Set());
        sets.get(key).add(value);
        return 1;
    },
    sRem: async (key, value) => {
        if (!sets.has(key)) return 0;
        sets.get(key).delete(value);
        return 1;
    },
    sMembers: async (key) => {
        if (!sets.has(key)) return [];
        return Array.from(sets.get(key));
    },
    sCard: async (key) => {
        if (!sets.has(key)) return 0;
        return sets.get(key).size;
    },
    // ── Sorted Sets ─────────────────────────────────────────────────────────
    // zAdd(key, { score, value }) — adds/updates a member with a score
    zAdd: async (key, { score, value }) => {
        const ss = getSortedSet(key);
        const isNew = !ss.has(value);
        ss.set(value, score);
        return isNew ? 1 : 0;
    },
    // zRem(key, member) — removes a member; returns 1 if found, 0 if not
    // This is the ATOMIC LOCK — two concurrent callers can't both get 1
    zRem: async (key, member) => {
        const ss = getSortedSet(key);
        if (!ss.has(member)) return 0;
        ss.delete(member);
        return 1;
    },
    // zRange(key, start, stop) — returns members sorted by score ascending
    zRange: async (key, start, stop) => {
        const ss = getSortedSet(key);
        const sorted = [...ss.entries()].sort((a, b) => a[1] - b[1]).map(([m]) => m);
        const end = stop === -1 ? sorted.length : stop + 1;
        return sorted.slice(start, end);
    },
    // zCard(key) — count of members
    zCard: async (key) => {
        return getSortedSet(key).size;
    },
    // zRemRangeByRank(key, start, stop) — removes members by ascending rank (supports negative indices)
    zRemRangeByRank: async (key, start, stop) => {
        const ss = getSortedSet(key);
        const sorted = [...ss.entries()].sort((a, b) => a[1] - b[1]).map(([m]) => m);
        const n = sorted.length;
        const from = start < 0 ? Math.max(0, n + start) : start;
        const to = stop < 0 ? n + stop : Math.min(stop, n - 1);
        let removed = 0;
        for (let i = from; i <= to; i += 1) {
            ss.delete(sorted[i]);
            removed += 1;
        }
        return removed;
    },
    // ── Key Scan (for agent:paused:* / activecall:* pattern iteration) ───────
    // Mimics Redis SCAN with a MATCH pattern. Only supports prefix* style patterns.
    scanIterator: async function* ({ MATCH = '*', COUNT = 100 } = {}) {
        const isWildcard = MATCH.endsWith('*');
        const prefix     = isWildcard ? MATCH.slice(0, -1) : MATCH;
        for (const key of storage.keys()) {
            if (isWildcard ? key.startsWith(prefix) : key === MATCH) {
                yield key;
            }
        }
    },
    // Promise form used by getPausedAgents (works through the redisClient proxy).
    scan: async (cursor, { MATCH = '*', COUNT = 100 } = {}) => {
        const keys = [];
        for await (const key of clientMock.scanIterator({ MATCH, COUNT })) {
            keys.push(key);
        }
        return { cursor: '0', keys };
    },
    // Upstash-safe: KEYS is implemented via SCAN in wrapRedisClient; mock mirrors that.
    keys: async (match = '*') => {
        const keys = [];
        for await (const key of clientMock.scanIterator({ MATCH: match })) {
            keys.push(key);
        }
        return keys;
    },
    lPush: async (key, value) => {
        if (!storage.has(key)) storage.set(key, []);
        const list = storage.get(key);
        if (!Array.isArray(list)) storage.set(key, []);
        storage.get(key).unshift(value);
        return storage.get(key).length;
    },
    rPop: async (key) => {
        const list = storage.get(key);
        if (!Array.isArray(list) || !list.length) return null;
        return list.pop();
    },
    lLen: async (key) => {
        const list = storage.get(key);
        return Array.isArray(list) ? list.length : 0;
    },
    expire: async (key, seconds) => {
        setTimeout(() => storage.delete(key), seconds * 1000);
        return true;
    },
};

// ─── Real Redis Client (Upstash in production) ─────────────────────────────
let redisClient = applyRedisKeyPrefix(clientMock);

const connectRedis = async () => {
    if (process.env.REDIS_URL) {
        let client;
        try {
            client = createClient({
                url: process.env.REDIS_URL,
                socket: {
                    tls: process.env.REDIS_URL.startsWith('rediss://'),
                    keepAlive: 60000,      // Send keepalive every 60s to prevent Upstash idle disconnects (was 10s — reduced 6× to save commands)
                    noDelay: true,
                    reconnectStrategy: (retries) => {
                        if (retries > 20) {
                            console.error('[Redis] Too many reconnect attempts, giving up.');
                            return new Error('Max reconnect attempts reached');
                        }
                        return Math.min(retries * 200, 5000);
                    }
                }
            });

            client.on('error', (err) => {
                // Don't crash the process on connection resets — just let reconnectStrategy handle it
                console.error('[Redis] Error:', err.message);
            });
            client.on('reconnecting', () => console.log('[Redis] Reconnecting to Upstash...'));
            client.on('ready', () => console.log('✅ Upstash Redis ready'));

            await client.connect();
            console.log('✅ Connected to Upstash Redis');
            redisClient = applyRedisKeyPrefix(client);
        } catch (err) {
            console.error('[Redis] Failed to connect to Upstash:', err.message);
            if (client) {
                if (typeof client.destroy === 'function') {
                    client.destroy();
                } else {
                    await client.disconnect().catch(() => {});
                }
            }
            throw err;
        }
    } else {
        const requireRedis =
            process.env.NODE_ENV === 'production'
            || Number(process.env.PM2_INSTANCES || process.env.instances || 0) > 1;
        if (requireRedis) {
            throw new Error('REDIS_URL is required in production or multi-instance mode');
        }
        // Local single-process dev/test — use in-memory mock
        await clientMock.connect();
        redisClient = applyRedisKeyPrefix(clientMock);
    }
};

module.exports = {
    redisClient: new Proxy({}, {
        get: (_, prop) => (...args) => redisClient[prop](...args),
    }),
    connectRedis,
    getRedisKeyPrefix,
};
