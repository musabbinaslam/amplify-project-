/** Minimal in-memory stand-in for the node-redis v4 client calls agentManager uses. */
function createFakeRedis() {
  const strings = new Map();
  const hashes = new Map();
  const sets = new Map();
  const zsets = new Map();
  const hash = (k) => hashes.get(k) || hashes.set(k, new Map()).get(k);
  const set = (k) => sets.get(k) || sets.set(k, new Set()).get(k);
  const zset = (k) => zsets.get(k) || zsets.set(k, new Map()).get(k);
  const bound = (v, fallback) => (v === '+inf' ? Infinity : v === '-inf' ? -Infinity : Number(v ?? fallback));

  return {
    _state: { strings, hashes, sets, zsets },
    get: async (k) => (strings.has(k) ? strings.get(k) : null),
    set: async (k, v) => { strings.set(k, String(v)); return 'OK'; },
    setEx: async (k, _ttl, v) => { strings.set(k, String(v)); return 'OK'; },
    del: async (k) => { strings.delete(k); return 1; },
    expire: async () => 1,
    hGet: async (k, f) => (hash(k).has(f) ? hash(k).get(f) : null),
    hSet: async (k, f, v) => { hash(k).set(f, String(v)); return 1; },
    hDel: async (k, f) => (hash(k).delete(f) ? 1 : 0),
    hGetAll: async (k) => Object.fromEntries(hash(k)),
    sAdd: async (k, v) => { set(k).add(String(v)); return 1; },
    sRem: async (k, v) => (set(k).delete(String(v)) ? 1 : 0),
    sIsMember: async (k, v) => set(k).has(String(v)),
    sMembers: async (k) => [...set(k)],
    zAdd: async (k, entry) => { zset(k).set(String(entry.value), Number(entry.score)); return 1; },
    zRem: async (k, v) => (zset(k).delete(String(v)) ? 1 : 0),
    zScore: async (k, v) => (zset(k).has(String(v)) ? zset(k).get(String(v)) : null),
    zRangeByScore: async (k, min, max) => [...zset(k)]
      .filter(([, score]) => score >= bound(min, -Infinity) && score <= bound(max, Infinity))
      .sort((a, b) => a[1] - b[1])
      .map(([value]) => value),
    zRange: async (k) => [...zset(k)].sort((a, b) => a[1] - b[1]).map(([value]) => value),
  };
}

/** Loads a fresh copy of `modulePath` with the given modules replaced. */
function loadWithStubs(modulePath, stubs) {
  const touched = [modulePath, ...Object.keys(stubs)];
  for (const p of touched) delete require.cache[p];
  for (const [p, exports] of Object.entries(stubs)) {
    require.cache[p] = { id: p, filename: p, loaded: true, exports };
  }
  return require(modulePath);
}

module.exports = { createFakeRedis, loadWithStubs };
