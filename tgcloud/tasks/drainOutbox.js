import { api, TaskError } from 'sdk';
import { cache } from 'sdk/cache';
import { tasks } from 'sdk/tasks';
import { BOT_CONFIG } from '../lib/config.js';
import {
  formatErrorSummary,
  getRetryAfterSeconds,
  isMessageNotModified,
  isPermanentChatError,
  isUserBlockedError,
} from '../lib/core/errors.js';
import { pruneProcessedUpdates } from '../lib/core/idempotency.js';
import {
  claimRowForSend,
  deferPendingRow,
  expireStaleDeliveries,
  getDueCandidates,
  getNextPendingRunAfter,
  markFailed,
  markSent,
  reclaimStuckSending,
  rescheduleOrFail,
} from '../lib/outbound/outbox.js';
import { checkAndReserve, markCooldown } from '../lib/outbound/rateGate.js';
import { markUserBlocked } from '../lib/outbound/sender.js';

async function safeEnqueueFollowup(name, delaySeconds) {
  try {
    await tasks.enqueue(name, {}, { delay: Math.max(1, Math.min(3600, Math.ceil(delaySeconds))) });
  } catch (err) {
    if (!(err instanceof TaskError)) {
      console.warn('Drainer follow-up enqueue failed:', formatErrorSummary(err));
    }
  }
}

/**
 * Outbox Drainer background task.
 * Triggered immediately by `sender.js` on throttling/`429`/broadcasts and as a
 * safety net every minute via `tgcloud.jsonc` (`* * * * *`).
 */
export default async function (input = {}, ctx = {}) {
  const { lockKey, drainerLockTtlSeconds, batchSize, taskName } = BOT_CONFIG.outbox;
  const activeTaskName = ctx?.task?.name ?? taskName;
  const lockToken = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  let lockAcquired = null;

  try {
    lockAcquired = await cache.add(lockKey, lockToken, { ttl: drainerLockTtlSeconds });
  } catch (err) {
    // Proceed if cache is temporarily unavailable; per-row atomic claim still protects against dupes.
    console.warn('Drainer cache lock unavailable, falling back to DB claim:', formatErrorSummary(err));
  }

  if (lockAcquired === false) {
    const nextDue = await getNextPendingRunAfter();
    if (nextDue !== null) {
      const nowSec = Math.floor(Date.now() / 1000);
      await safeEnqueueFollowup(activeTaskName, Math.max(2, nextDue - nowSec));
    }
    return { skipped: true, reason: 'lock_held' };
  }

  let sent = 0;
  let deferred = 0;
  let failed = 0;

  try {
    const nowSec = Math.floor(Date.now() / 1000);
    await reclaimStuckSending(120, nowSec);
    await expireStaleDeliveries(nowSec);

    // Opportunistically prune old idempotency markers at most once per hour.
    try {
      if (await cache.add('prune:processed_updates', 1, { ttl: 3600 })) {
        await pruneProcessedUpdates();
      }
    } catch {}

    const limit = Number.isSafeInteger(input?.batchSize) && input.batchSize > 0
      ? Math.min(50, input.batchSize)
      : batchSize;

    const candidates = await getDueCandidates(limit, nowSec);

    for (const candidate of candidates) {
      const stepNow = Math.floor(Date.now() / 1000);
      const gate = await checkAndReserve(candidate.chatId, { nowSec: stepNow });

      if (!gate.allowed) {
        await deferPendingRow(
          candidate.id,
          stepNow + gate.retryAfter,
          `rate_gate:${gate.reason}`,
          stepNow
        );
        deferred++;
        continue;
      }

      const row = await claimRowForSend(candidate.id, stepNow);
      if (!row) continue;

      try {
        await api[row.method](row.payload);
        await markSent(row.id, stepNow);
        sent++;
      } catch (err) {
        if (isMessageNotModified(err)) {
          await markSent(row.id, stepNow);
          sent++;
          continue;
        }

        const retryAfter = getRetryAfterSeconds(err);
        if (retryAfter !== null) {
          await markCooldown(row.chatId, retryAfter, { nowSec: stepNow });
          const outcome = await rescheduleOrFail(
            row,
            retryAfter,
            formatErrorSummary(err),
            stepNow
          );
          if (outcome.status === 'failed') failed++;
          else deferred++;
          continue;
        }

        if (isPermanentChatError(err)) {
          await markFailed(row.id, formatErrorSummary(err), stepNow);
          if (isUserBlockedError(err) && Number.isSafeInteger(Number(row.chatId)) && Number(row.chatId) > 0) {
            await markUserBlocked(Number(row.chatId));
          }
          failed++;
          continue;
        }

        // Transient API or network failure: exponential backoff (2s, 4s, 8s, ..., max 300s)
        const backoff = Math.min(300, 2 ** Math.min(row.attempts, 8));
        const outcome = await rescheduleOrFail(row, backoff, formatErrorSummary(err), stepNow);
        if (outcome.status === 'failed') failed++;
        else deferred++;
      }
    }

    const nextDue = await getNextPendingRunAfter();
    if (nextDue !== null) {
      const afterNow = Math.floor(Date.now() / 1000);
      await safeEnqueueFollowup(activeTaskName, Math.max(1, nextDue - afterNow));
    }

    return { sent, deferred, failed };
  } finally {
    if (lockAcquired === true) {
      try {
        const cas = await cache.compareAndSwap(lockKey, lockToken, 'released', { ttl: 1 });
        if (cas.ok) await cache.delete(lockKey);
      } catch {}
    }
  }
}
