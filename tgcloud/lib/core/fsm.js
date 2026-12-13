import { kv, KvError } from 'sdk/kv';
import { BOT_CONFIG } from '../config.js';

function sessionKey(chatId, userId) {
  return `${BOT_CONFIG.session.keyPrefix}${chatId}:${userId}`;
}

function hasIds(chatId, userId) {
  return chatId !== undefined && chatId !== null && userId !== undefined && userId !== null;
}

/**
 * Read active Dialog Session for `(chatId, userId)` from `sdk/kv` using a
 * consistent read (falling back to standard read if consistent reads are rate-limited).
 * @param {number | string} chatId
 * @param {number | string} userId
 * @returns {Promise<{ module: string, step: string, data: object, updatedAt: number } | null>}
 */
export async function getSession(chatId, userId) {
  if (!hasIds(chatId, userId)) return null;
  const key = sessionKey(chatId, userId);

  try {
    return await kv.get(key, { consistent: true });
  } catch (err) {
    if (err instanceof KvError || err?.type === 'RATE_LIMITED') {
      return await kv.get(key);
    }
    throw err;
  }
}

/**
 * Persist or advance a Dialog Session in `sdk/kv` with automatic TTL expiration.
 * @param {number | string} chatId
 * @param {number | string} userId
 * @param {string} moduleName
 * @param {string} step
 * @param {object} [data={}]
 * @param {number} [ttlSeconds=BOT_CONFIG.session.ttlSeconds]
 */
export async function setSession(
  chatId,
  userId,
  moduleName,
  step,
  data = {},
  ttlSeconds = BOT_CONFIG.session.ttlSeconds
) {
  if (!hasIds(chatId, userId)) return null;
  const value = {
    module: moduleName,
    step,
    data,
    updatedAt: Math.floor(Date.now() / 1000),
  };
  await kv.set(sessionKey(chatId, userId), value, { ttl: ttlSeconds });
  return value;
}

/**
 * Clear active Dialog Session for `(chatId, userId)`.
 * @param {number | string} chatId
 * @param {number | string} userId
 * @returns {Promise<boolean>}
 */
export async function clearSession(chatId, userId) {
  if (!hasIds(chatId, userId)) return false;
  return await kv.delete(sessionKey(chatId, userId));
}
