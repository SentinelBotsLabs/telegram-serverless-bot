const KEY_PATTERN = /^[A-Za-z0-9_.\-:/]{1,128}$/;
const MAX_TTL = 2592000;
const MAX_VALUE_BYTES = 65536;

function assertValidValue(value, path = 'value') {
  if (value === null || value === undefined) {
    throw new TypeError(`${path} cannot be null or undefined`);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new TypeError(`${path} cannot be NaN or Infinity`);
  }
  if (
    value instanceof Uint8Array ||
    value instanceof ArrayBuffer ||
    value instanceof Map ||
    value instanceof Set
  ) {
    throw new TypeError(`${path} contains unsupported binary/collection type`);
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertValidValue(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (typeof value === 'object' && !(value instanceof Date)) {
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      assertValidValue(v, `${path}.${k}`);
    }
  }
}

function serializeValue(value, ErrorClass) {
  assertValidValue(value);
  const encoded = JSON.stringify(value, (_k, v) =>
    typeof v === 'bigint' ? { __bigint: v.toString() } : v
  );
  if (new TextEncoder().encode(encoded).byteLength > MAX_VALUE_BYTES) {
    throw new ErrorClass('LIMIT_EXCEEDED', 'Value exceeds 64 KB', { limit: 'value_size' });
  }
  return encoded;
}

function deserializeValue(encoded, { bigint = false } = {}) {
  const parsed = JSON.parse(encoded, (_k, v) => {
    if (v && typeof v === 'object' && typeof v.__bigint === 'string') {
      const bi = BigInt(v.__bigint);
      if (bigint) {
        return bi >= -9007199254740991n && bi <= 9007199254740991n ? Number(bi) : bi;
      }
      return Number(bi);
    }
    return v;
  });
  return parsed;
}

function validateKey(key, ErrorClass) {
  if (typeof key !== 'string') throw new TypeError('Key must be a string');
  if (key.length > 128) {
    throw new ErrorClass('LIMIT_EXCEEDED', 'Key over 128 characters', { limit: 'key_size' });
  }
  if (!KEY_PATTERN.test(key)) {
    throw new ErrorClass('INVALID_REQUEST', 'Invalid key format');
  }
}

function validateTtl(options, ErrorClass, allowedKeys) {
  if (!options) return null;
  for (const k of Object.keys(options)) {
    if (!allowedKeys.has(k)) {
      throw new TypeError(`Unknown option: ${k}`);
    }
  }
  if (options.ttl === undefined) return null;
  if (!Number.isInteger(options.ttl) || options.ttl < 1 || options.ttl > MAX_TTL) {
    if (typeof options.ttl === 'number' && options.ttl > MAX_TTL) {
      throw new ErrorClass('LIMIT_EXCEEDED', 'ttl exceeds 30 days', { limit: 'ttl' });
    }
    throw new TypeError('ttl must be an integer between 1 and 2592000');
  }
  return options.ttl;
}

export function createKvStore({ isCache = false, ErrorClass, getNowSec }) {
  const map = new Map();

  function readRecord(key) {
    const rec = map.get(key);
    if (!rec) return null;
    if (rec.expiresAt !== null && rec.expiresAt <= getNowSec()) {
      map.delete(key);
      return null;
    }
    return rec;
  }

  function writeRecord(key, value, ttl) {
    const encoded = serializeValue(value, ErrorClass);
    const expiresAt = ttl !== null ? getNowSec() + ttl : isCache ? getNowSec() + MAX_TTL : null;
    map.set(key, { encoded, expiresAt });
  }

  const store = {
    async get(key, options) {
      validateKey(key, ErrorClass);
      const rec = readRecord(key);
      return rec ? deserializeValue(rec.encoded, options) : null;
    },

    async getMany(keys, options) {
      if (!Array.isArray(keys)) throw new TypeError('keys must be an array');
      if (keys.length > 100) {
        throw new ErrorClass('LIMIT_EXCEEDED', 'Too many keys in getMany', { limit: 'keys_per_get' });
      }
      return keys.map((key) => {
        validateKey(key, ErrorClass);
        const rec = readRecord(key);
        return rec ? deserializeValue(rec.encoded, options) : null;
      });
    },

    async set(key, value, options) {
      validateKey(key, ErrorClass);
      const ttl = validateTtl(options, ErrorClass, new Set(['ttl']));
      writeRecord(key, value, ttl);
      return true;
    },

    async add(key, value, options) {
      validateKey(key, ErrorClass);
      const ttl = validateTtl(options, ErrorClass, new Set(['ttl']));
      if (readRecord(key) !== null) return false;
      writeRecord(key, value, ttl);
      return true;
    },

    async replace(key, value, options) {
      validateKey(key, ErrorClass);
      const ttl = validateTtl(options, ErrorClass, new Set(['ttl']));
      if (readRecord(key) === null) return false;
      writeRecord(key, value, ttl);
      return true;
    },

    async delete(key) {
      validateKey(key, ErrorClass);
      const existed = readRecord(key) !== null;
      map.delete(key);
      return existed;
    },

    async incr(key, delta = 1, options) {
      validateKey(key, ErrorClass);
      const ttl = validateTtl(options, ErrorClass, new Set(['ttl', 'create', 'bigint']));
      if (!Number.isInteger(delta)) throw new TypeError('delta must be an integer');
      if (options?.create === false && ttl !== null) {
        throw new TypeError('Cannot combine ttl with create: false');
      }

      const rec = readRecord(key);
      if (rec === null) {
        if (options?.create === false) return null;
        writeRecord(key, delta, ttl);
        return delta;
      }

      const current = deserializeValue(rec.encoded, { bigint: true });
      if (typeof current !== 'number' && typeof current !== 'bigint') {
        throw new ErrorClass('NOT_A_NUMBER', 'Stored value is not a whole number');
      }
      if (typeof current === 'number' && !Number.isInteger(current)) {
        throw new ErrorClass('NOT_A_NUMBER', 'Stored value is not a whole number');
      }

      const next = typeof current === 'bigint' ? current + BigInt(delta) : current + delta;
      const encoded = serializeValue(next, ErrorClass);
      // Preserve existing expiresAt on existing key
      map.set(key, { encoded, expiresAt: rec.expiresAt });
      return options?.bigint ? next : Number(next);
    },

    async decr(key, delta = 1, options) {
      if (!Number.isInteger(delta)) throw new TypeError('delta must be an integer');
      return await store.incr(key, -delta, { create: false, ...(options?.bigint ? { bigint: true } : {}) });
    },

    async compareAndSwap(key, expected, value, options) {
      validateKey(key, ErrorClass);
      const ttl = validateTtl(options, ErrorClass, new Set(['ttl', 'bigint']));
      const rec = readRecord(key);
      const current = rec ? deserializeValue(rec.encoded, options) : null;

      if (JSON.stringify(current) !== JSON.stringify(expected)) {
        return { ok: false, value: current };
      }

      writeRecord(key, value, ttl);
      return { ok: true, value };
    },

    __reset() {
      map.clear();
    },
  };

  if (!isCache) {
    store.list = async ({ prefix = '', limit = 100, cursor = null } = {}) => {
      const keys = [...map.keys()]
        .filter((k) => readRecord(k) !== null && k.startsWith(prefix))
        .sort();
      const start = cursor ? keys.indexOf(cursor) + 1 : 0;
      const slice = keys.slice(start, start + limit);
      const nextCursor = start + slice.length < keys.length ? slice[slice.length - 1] : null;
      return { keys: slice, cursor: nextCursor };
    };

    store.entries = async ({ prefix = '', limit = 100, cursor = null, bigint = false } = {}) => {
      const { keys, cursor: nextCursor } = await store.list({ prefix, limit, cursor });
      const entries = keys.map((k) => [k, deserializeValue(readRecord(k).encoded, { bigint })]);
      return { entries, cursor: nextCursor };
    };
  }

  return store;
}
