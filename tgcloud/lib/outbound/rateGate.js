import { cache } from 'sdk/cache';
import { BOT_CONFIG } from '../config.js';
import { formatErrorSummary } from '../core/errors.js';

function nowSeconds(override) {
  return Number.isFinite(override) ? Math.floor(override) : Math.floor(Date.now() / 1000);
}

/**
 * Normalize numeric chat IDs or `@channel_username` strings to valid `sdk/cache`
 * key characters (`A-Z a-z 0-9 _ - . : /`, max 80 chars for the chat segment).
 */
function normalizeChatKeyPart(chatId) {
  return String(chatId)
    .replace(/@/g, 'at_')
    .replace(/[^A-Za-z0-9_.-]/g, '_')
    .slice(0, 80);
}

function cooldownKey(chatId) {
  return `rg:cd:${normalizeChatKeyPart(chatId)}`;
}

async function safeDecr(key) {
  try {
    await cache.decr(key, 1);
  } catch {}
}

/**
 * Check per-chat (1/s), per-group (20/min), and global (~25/s) Rate Gate quotas
 * in `sdk/cache` before attempting an inline Bot API call.
 * Checks narrowest quota first and rolls back earlier counters on rejection so
 * bursting one chat never leaks group or global capacity.
 *
 * @param {number | string} chatId
 * @param {{ nowSec?: number }} [options]
 * @returns {Promise<{ allowed: boolean, reason?: string, retryAfter: number }>}
 */
export async function checkAndReserve(chatId, options = {}) {
  const nowSec = nowSeconds(options.nowSec);
  const limits = BOT_CONFIG.rateLimits;
  const chatPart = normalizeChatKeyPart(chatId);

  try {
    const cooldown = await cache.get(cooldownKey(chatId));
    if (cooldown && Number.isFinite(cooldown.until) && cooldown.until > nowSec) {
      return {
        allowed: false,
        reason: 'cooldown',
        retryAfter: Math.max(1, Math.ceil(cooldown.until - nowSec)),
      };
    }

    const chatKey = `rg:c:${chatPart}:${nowSec}`;
    const chatCount = await cache.incr(chatKey, 1, { ttl: 2 });
    if (chatCount > limits.perChatPerSec) {
      await safeDecr(chatKey);
      return { allowed: false, reason: 'chat', retryAfter: 1 };
    }

    let groupKey = null;
    if (Number(chatId) < 0) {
      const minuteBucket = Math.floor(nowSec / 60);
      groupKey = `rg:g:${chatPart}:${minuteBucket}`;
      const groupCount = await cache.incr(groupKey, 1, { ttl: 65 });
      if (groupCount > limits.perGroupPerMin) {
        await safeDecr(groupKey);
        await safeDecr(chatKey);
        const secondsToNextMinute = Math.max(1, 60 - (nowSec % 60));
        return { allowed: false, reason: 'group', retryAfter: secondsToNextMinute };
      }
    }

    const globalKey = `rg:all:${nowSec}`;
    const globalCount = await cache.incr(globalKey, 1, { ttl: 2 });
    if (globalCount > limits.globalPerSec) {
      await safeDecr(globalKey);
      if (groupKey) await safeDecr(groupKey);
      await safeDecr(chatKey);
      return { allowed: false, reason: 'global', retryAfter: 1 };
    }

    return { allowed: true, retryAfter: 0 };
  } catch (err) {
    // Cache is volatile; fail open if unreachable so Telegram 429 + Outbox remains the fallback.
    console.warn('Rate Gate cache check failed, failing open:', formatErrorSummary(err));
    return { allowed: true, retryAfter: 0 };
  }
}

/**
 * Record an active Bot API `429 retry_after` cooldown window for a chat.
 * @param {number | string} chatId
 * @param {number} retryAfterSeconds
 * @param {{ nowSec?: number }} [options]
 */
export async function markCooldown(chatId, retryAfterSeconds, options = {}) {
  const nowSec = nowSeconds(options.nowSec);
  const delay = Math.max(1, Math.ceil(Number(retryAfterSeconds) || 1));
  const ttl = Math.min(2592000, delay);

  try {
    await cache.set(cooldownKey(chatId), { until: nowSec + delay }, { ttl });
  } catch (err) {
    console.warn('Rate Gate cooldown write failed:', formatErrorSummary(err));
  }
}
