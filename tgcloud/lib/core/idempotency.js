import { db } from 'sdk';
import { eq, lt } from 'sdk/db';
import { processedUpdates } from '../../schema.js';

/**
 * Claim a Telegram `update_id` atomically in SQLite.
 * Returns `true` if this is the first time seeing `updateId`, or `false` if duplicate.
 * Passes through (`true`) when `updateId` is absent (e.g., synthetic `tgcloud run` without `--ctx`).
 *
 * @param {number | undefined | null} updateId
 * @returns {Promise<boolean>}
 */
export async function claimUpdate(updateId) {
  if (!Number.isSafeInteger(updateId)) return true;

  const inserted = await db
    .insert(processedUpdates)
    .values({ updateId })
    .onConflictDoNothing({ target: processedUpdates.updateId })
    .returning({ updateId: processedUpdates.updateId })
    .run();

  return inserted.length > 0;
}

/**
 * Release a claimed `update_id` when update processing fails with a transient
 * error so Telegram webhook retries are not dropped as duplicates.
 *
 * @param {number | undefined | null} updateId
 */
export async function releaseUpdate(updateId) {
  if (!Number.isSafeInteger(updateId)) return;
  await db
    .delete(processedUpdates)
    .where(eq(processedUpdates.updateId, updateId))
    .run();
}

/**
 * Delete old idempotency markers older than `maxAgeSeconds` (default 7 days).
 * @param {number} [maxAgeSeconds=604800]
 * @returns {Promise<number>}
 */
export async function pruneProcessedUpdates(maxAgeSeconds = 604800) {
  const cutoff = Math.floor(Date.now() / 1000) - maxAgeSeconds;
  const res = await db
    .delete(processedUpdates)
    .where(lt(processedUpdates.createdAt, cutoff))
    .run();
  return res?.rowsAffected ?? 0;
}
