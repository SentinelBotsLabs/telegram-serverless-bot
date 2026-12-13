import { BotApiError } from 'sdk';

/**
 * Escape untrusted user text for Telegram `parse_mode: 'HTML'`.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Return Bot API `429` retry delay in whole seconds (>= 1), or `null` if not a 429.
 * @param {unknown} err
 * @returns {number | null}
 */
export function getRetryAfterSeconds(err) {
  if (err?.code !== 429) return null;
  const raw = err?.parameters?.retry_after;
  return Number.isFinite(raw) && raw > 0 ? Math.ceil(raw) : 1;
}

/**
 * Detect benign `400 message is not modified` errors from `editMessageText`.
 * @param {unknown} err
 * @returns {boolean}
 */
export function isMessageNotModified(err) {
  return (
    err?.code === 400 &&
    typeof err?.description === 'string' &&
    err.description.toLowerCase().includes('message is not modified')
  );
}

/**
 * Detect Telegram errors indicating the user/chat is permanently unreachable
 * (safe to mark `users.isBlocked = true` for private user chats).
 * @param {unknown} err
 * @returns {boolean}
 */
export function isUserBlockedError(err) {
  const code = err?.code;
  const desc = typeof err?.description === 'string' ? err.description.toLowerCase() : '';
  if (code === 403) return true;
  if (code === 400) {
    return (
      desc.includes('chat not found') ||
      desc.includes('user is deactivated') ||
      desc.includes('bot was blocked') ||
      desc.includes('chat_id is empty')
    );
  }
  return false;
}

/**
 * Detect permanent Telegram delivery errors where retrying will never succeed.
 * @param {unknown} err
 * @returns {boolean}
 */
export function isPermanentChatError(err) {
  if (isUserBlockedError(err)) return true;
  const code = err?.code;
  const desc = typeof err?.description === 'string' ? err.description.toLowerCase() : '';
  if (code === 400) {
    return desc.includes('have no rights to send') || desc.includes('message is too long');
  }
  return false;
}

function redactTokens(text) {
  return String(text)
    .replace(/\bbot\d+:[A-Za-z0-9_-]{10,}/gi, 'bot[REDACTED]')
    .replace(/\bapp\d+:[A-Za-z0-9_-]{8,}/gi, 'app[REDACTED]');
}

/**
 * Produce a concise, secret-free error summary string for logs or Outbox persistence.
 * @param {unknown} err
 * @returns {string}
 */
export function formatErrorSummary(err) {
  if (!err) return 'Unknown error';
  if (err instanceof BotApiError || typeof err?.code === 'number') {
    const desc = err.description || err.message || 'Bot API error';
    return redactTokens(`[${err.code}] ${desc}`).slice(0, 500);
  }
  const msg = err?.message ? String(err.message) : String(err);
  return redactTokens(msg).slice(0, 500);
}
