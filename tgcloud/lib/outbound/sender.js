import { api, db, TaskError } from 'sdk';
import { eq } from 'sdk/db';
import { tasks } from 'sdk/tasks';
import { users } from '../../schema.js';
import { BOT_CONFIG } from '../config.js';
import {
  formatErrorSummary,
  getRetryAfterSeconds,
  isMessageNotModified,
  isPermanentChatError,
  isUserBlockedError,
} from '../core/errors.js';
import { enqueueDelivery } from './outbox.js';
import { checkAndReserve, markCooldown } from './rateGate.js';

/**
 * Urgent callback acknowledgment — bypasses Rate Gate and Outbox so the Telegram
 * client button spinner dismisses immediately.
 */
export async function ackCallback(callbackQueryId, params = {}) {
  return await api.answerCallbackQuery({
    callback_query_id: callbackQueryId,
    ...params,
  });
}

/**
 * Urgent pre-checkout acknowledgment — bypasses Rate Gate and Outbox to meet
 * Telegram's strict 10-second pre_checkout_query deadline.
 */
export async function ackPreCheckout(preCheckoutQueryId, ok, errorMessage) {
  return await api.answerPreCheckoutQuery({
    pre_checkout_query_id: preCheckoutQueryId,
    ok,
    ...(errorMessage ? { error_message: errorMessage } : {}),
  });
}

/**
 * Mark a user as having blocked/deactivated the bot so broadcasts skip them.
 * @param {number} chatId
 */
export async function markUserBlocked(chatId) {
  if (!Number.isSafeInteger(chatId) || chatId <= 0) return;
  await db
    .update(users)
    .set({ isBlocked: true, updatedAt: Math.floor(Date.now() / 1000) })
    .where(eq(users.id, chatId))
    .run();
}

/**
 * Schedule the background Outbox Drainer task without failing the caller if
 * the task is not yet deployed or the per-run enqueue cap is reached (cron acts
 * as the durable safety net).
 *
 * @param {number} [delaySeconds=0]
 */
export async function triggerDrainer(delaySeconds = 0) {
  const delay = Math.max(0, Math.ceil(Number(delaySeconds) || 0));
  const options = delay > 0 ? { delay: Math.min(86400, delay) } : undefined;

  try {
    await tasks.enqueue(BOT_CONFIG.outbox.taskName, {}, options);
    return true;
  } catch (err) {
    if (err instanceof TaskError || err?.type === 'TASK_NOT_FOUND' || err?.type === 'LIMIT_EXCEEDED') {
      console.warn('Could not enqueue drainOutbox (cron safety net active):', formatErrorSummary(err));
      return false;
    }
    throw err;
  }
}

/**
 * Hybrid Fast-Path + Durable SQLite Outbox sender for Bot API calls.
 * - Checks Rate Gate (`sdk/cache`) first; if within budget, calls `api[method]` inline.
 * - If throttled or Telegram returns `429 retry_after`, persists to `outbox` and schedules `drainOutbox`.
 * - Suppresses benign `400 message is not modified` on `editMessageText` and marks `403` blocked users.
 *
 * @param {string} method
 * @param {object} params
 * @param {{ priority?: number, dedupeKey?: string, ttlSeconds?: number, bypassGate?: boolean, queueOnRateLimit?: boolean }} [options]
 */
export async function send(method, params, options = {}) {
  const {
    priority = 5,
    dedupeKey = null,
    ttlSeconds = BOT_CONFIG.outbox.defaultTtlSeconds,
    bypassGate = false,
    queueOnRateLimit = true,
  } = options;

  const chatId = params?.chat_id;
  const nowSec = Math.floor(Date.now() / 1000);

  if (!bypassGate && chatId !== undefined && chatId !== null) {
    const gate = await checkAndReserve(chatId, { nowSec });
    if (!gate.allowed) {
      if (!queueOnRateLimit) {
        return { ok: false, queued: false, reason: gate.reason, retryAfter: gate.retryAfter };
      }

      const enqueued = await enqueueDelivery({
        chatId,
        method,
        payload: params,
        priority,
        runAfter: nowSec + gate.retryAfter,
        expiresAt: ttlSeconds === null ? null : nowSec + ttlSeconds,
        dedupeKey,
        nowSec,
      });

      if (enqueued.enqueued) {
        await triggerDrainer(gate.retryAfter);
      }

      return {
        ok: false,
        queued: true,
        duplicate: enqueued.duplicate,
        id: enqueued.id,
        reason: gate.reason,
        retryAfter: gate.retryAfter,
      };
    }
  }

  try {
    const result = await api[method](params);
    return { ok: true, queued: false, result };
  } catch (err) {
    if (isMessageNotModified(err)) {
      return { ok: true, queued: false, result: null, notModified: true };
    }

    const retryAfter = getRetryAfterSeconds(err);
    if (retryAfter !== null && chatId !== undefined && chatId !== null) {
      await markCooldown(chatId, retryAfter, { nowSec });

      if (queueOnRateLimit) {
        const enqueued = await enqueueDelivery({
          chatId,
          method,
          payload: params,
          priority,
          runAfter: nowSec + retryAfter,
          expiresAt: ttlSeconds === null ? null : nowSec + ttlSeconds,
          dedupeKey,
          nowSec,
        });
        if (enqueued.enqueued) {
          await triggerDrainer(retryAfter);
        }
        return {
          ok: false,
          queued: true,
          duplicate: enqueued.duplicate,
          id: enqueued.id,
          reason: '429',
          retryAfter,
        };
      }
    }

    if (isPermanentChatError(err) && chatId !== undefined && chatId !== null) {
      if (isUserBlockedError(err) && Number.isSafeInteger(Number(chatId)) && Number(chatId) > 0) {
        await markUserBlocked(Number(chatId));
      }
      return {
        ok: false,
        queued: false,
        permanent: true,
        code: err?.code ?? 400,
        error: formatErrorSummary(err),
      };
    }

    throw err;
  }
}

/**
 * Enqueue a Bot API delivery directly into the durable Outbox (for bulk broadcasts
 * or deferred messages) and wake the Drainer.
 */
export async function enqueue(method, params, options = {}) {
  const chatId = params?.chat_id;
  if (chatId === undefined || chatId === null) {
    throw new Error(`outbound.enqueue('${method}') requires params.chat_id`);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const runAfter = Number.isFinite(options.delaySeconds)
    ? nowSec + Math.max(0, Math.floor(options.delaySeconds))
    : options.runAfter;

  const res = await enqueueDelivery({
    chatId,
    method,
    payload: params,
    priority: options.priority ?? 10,
    runAfter,
    expiresAt:
      options.ttlSeconds === null
        ? null
        : nowSec + (options.ttlSeconds ?? BOT_CONFIG.outbox.defaultTtlSeconds),
    dedupeKey: options.dedupeKey ?? null,
    maxAttempts: options.maxAttempts ?? BOT_CONFIG.outbox.maxAttempts,
    nowSec,
  });

  if (res.enqueued && options.trigger !== false) {
    await triggerDrainer(options.delaySeconds ?? 0);
  }

  return res;
}
