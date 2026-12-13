import { db } from 'sdk';
import { and, asc, eq, isNotNull, isNull, lte, or, sql } from 'sdk/db';
import { outbox } from '../../schema.js';
import { BOT_CONFIG } from '../config.js';

function nowSeconds(override) {
  return Number.isFinite(override) ? Math.floor(override) : Math.floor(Date.now() / 1000);
}

/**
 * Persist an outbound Bot API delivery into the durable SQLite Outbox.
 * Uses `dedupeKey` (when provided) with `onConflictDoNothing` for idempotency.
 */
export async function enqueueDelivery({
  chatId,
  method = 'sendMessage',
  payload,
  priority = 5,
  runAfter,
  expiresAt,
  dedupeKey = null,
  maxAttempts = BOT_CONFIG.outbox.maxAttempts,
  nowSec,
}) {
  const now = nowSeconds(nowSec);
  const dueAt = Number.isFinite(runAfter) ? Math.floor(runAfter) : now;
  const expiry =
    expiresAt === null
      ? null
      : Number.isFinite(expiresAt)
        ? Math.floor(expiresAt)
        : now + BOT_CONFIG.outbox.defaultTtlSeconds;

  const rows = await db
    .insert(outbox)
    .values({
      chatId,
      method,
      payload,
      priority,
      status: 'pending',
      attempts: 0,
      maxAttempts,
      runAfter: dueAt,
      expiresAt: expiry,
      dedupeKey: dedupeKey || null,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: outbox.dedupeKey })
    .returning({ id: outbox.id })
    .run();

  if (rows.length === 0) {
    return { enqueued: false, duplicate: true, id: null };
  }

  return { enqueued: true, duplicate: false, id: rows[0].id };
}

/**
 * Expire pending deliveries whose TTL (`expiresAt`) has passed.
 * @param {number} [nowSec]
 * @returns {Promise<number>}
 */
export async function expireStaleDeliveries(nowSec) {
  const now = nowSeconds(nowSec);
  const res = await db
    .update(outbox)
    .set({ status: 'expired', updatedAt: now })
    .where(
      and(
        eq(outbox.status, 'pending'),
        isNotNull(outbox.expiresAt),
        lte(outbox.expiresAt, now)
      )
    )
    .run();

  return res?.rowsAffected ?? 0;
}

/**
 * Reclaim rows stuck in `sending` beyond `staleAfterSec` (e.g. isolate timeout
 * mid-batch): mark `failed` if attempts exhausted, otherwise return to `pending`.
 */
export async function reclaimStuckSending(staleAfterSec = 120, nowSec) {
  const now = nowSeconds(nowSec);
  const cutoff = now - staleAfterSec;
  const stuck = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.status, 'sending'), lte(outbox.updatedAt, cutoff)))
    .all();

  for (const row of stuck) {
    if (row.attempts >= row.maxAttempts) {
      await markFailed(row.id, 'Stuck in sending (maxAttempts reached)', now);
    } else {
      await db
        .update(outbox)
        .set({
          status: 'pending',
          runAfter: now,
          lastError: 'Reclaimed after stale sending state',
          updatedAt: now,
        })
        .where(and(eq(outbox.id, row.id), eq(outbox.status, 'sending')))
        .run();
    }
  }

  return stuck.length;
}

/**
 * Select up to `limit` due pending Outbox candidates ordered by priority and due time.
 */
export async function getDueCandidates(limit = BOT_CONFIG.outbox.batchSize, nowSec) {
  const now = nowSeconds(nowSec);
  return await db
    .select()
    .from(outbox)
    .where(
      and(
        eq(outbox.status, 'pending'),
        lte(outbox.runAfter, now),
        or(isNull(outbox.expiresAt), sql`${outbox.expiresAt} > ${now}`)
      )
    )
    .orderBy(asc(outbox.priority), asc(outbox.runAfter), asc(outbox.id))
    .limit(limit)
    .all();
}

/**
 * Atomically claim a single pending row immediately before calling Telegram.
 */
export async function claimRowForSend(id, nowSec) {
  const now = nowSeconds(nowSec);
  const updated = await db
    .update(outbox)
    .set({
      status: 'sending',
      attempts: sql`${outbox.attempts} + 1`,
      updatedAt: now,
    })
    .where(and(eq(outbox.id, id), eq(outbox.status, 'pending')))
    .returning()
    .run();

  return updated[0] ?? null;
}

/**
 * Push back a pending row's `runAfter` without consuming a retry attempt
 * (used when local Rate Gate defers delivery before calling Telegram).
 */
export async function deferPendingRow(id, runAfter, reason, nowSec) {
  const now = nowSeconds(nowSec);
  await db
    .update(outbox)
    .set({
      runAfter: Math.floor(runAfter),
      lastError: reason,
      updatedAt: now,
    })
    .where(and(eq(outbox.id, id), eq(outbox.status, 'pending')))
    .run();
}

export async function markSent(id, nowSec) {
  const now = nowSeconds(nowSec);
  await db
    .update(outbox)
    .set({ status: 'sent', lastError: null, updatedAt: now })
    .where(eq(outbox.id, id))
    .run();
}

export async function markFailed(id, errorSummary, nowSec) {
  const now = nowSeconds(nowSec);
  await db
    .update(outbox)
    .set({ status: 'failed', lastError: errorSummary, updatedAt: now })
    .where(eq(outbox.id, id))
    .run();
}

/**
 * Re-queue a failed attempt with delay, or mark permanently failed if attempts exhausted.
 */
export async function rescheduleOrFail(row, delaySeconds, errorSummary, nowSec) {
  const now = nowSeconds(nowSec);
  if (row.attempts >= row.maxAttempts) {
    await markFailed(row.id, errorSummary, now);
    return { status: 'failed' };
  }

  const nextRun = now + Math.max(1, Math.ceil(delaySeconds));
  await db
    .update(outbox)
    .set({
      status: 'pending',
      runAfter: nextRun,
      lastError: errorSummary,
      updatedAt: now,
    })
    .where(eq(outbox.id, row.id))
    .run();

  return { status: 'pending', runAfter: nextRun };
}

/**
 * Return the earliest `runAfter` timestamp among remaining pending rows, or `null`.
 */
export async function getNextPendingRunAfter() {
  const nextRow = await db
    .select({ runAfter: outbox.runAfter })
    .from(outbox)
    .where(eq(outbox.status, 'pending'))
    .orderBy(asc(outbox.runAfter), asc(outbox.id))
    .limit(1)
    .get();

  return nextRow ? nextRow.runAfter : null;
}
