/**
 * Pure-JS Starter Kit configuration.
 * Telegram Serverless V8 isolates have no runtime `process.env`; keep static
 * non-secret settings here and avoid committing private API keys.
 */
export const BOT_CONFIG = Object.freeze({
  botName: 'Telegram Serverless Starter',
  /**
   * Numeric Telegram user IDs allowed to run admin commands (e.g. /broadcast).
   * Replace with your Telegram user ID(s) before deploying.
   */
  adminIds: Object.freeze([]),
  rateLimits: Object.freeze({
    perChatPerSec: 1,
    perGroupPerMin: 20,
    globalPerSec: 25,
  }),
  outbox: Object.freeze({
    batchSize: 20,
    maxAttempts: 5,
    defaultTtlSeconds: 86400,
    drainerLockTtlSeconds: 55,
    lockKey: 'lock:drain_outbox',
    taskName: 'drainOutbox',
  }),
  session: Object.freeze({
    ttlSeconds: 3600,
    keyPrefix: 'session:',
  }),
});

/**
 * Check whether a numeric Telegram user ID is configured as a bot admin.
 * @param {number | undefined | null} userId
 * @returns {boolean}
 */
export function isConfiguredAdmin(userId) {
  return Number.isSafeInteger(userId) && BOT_CONFIG.adminIds.includes(userId);
}
