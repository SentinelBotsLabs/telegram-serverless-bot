import { TaskError } from 'sdk';
import { tasks } from 'sdk/tasks';
import { formatErrorSummary } from '../lib/core/errors.js';
import { enqueue, triggerDrainer } from '../lib/outbound/sender.js';
import { getActiveRecipientsPage } from '../lib/users.js';

const PAGE_SIZE = 25;

/**
 * Paginated broadcast fan-out task.
 * Enqueues recipient deliveries into the durable SQLite Outbox (`trigger: false`
 * per row so we stay well below the 10-enqueues-per-run cap), wakes `drainOutbox`
 * once, and self-enqueues for the next page when more recipients remain.
 */
export default async function (input = {}, ctx = {}) {
  const text = typeof input?.text === 'string' ? input.text : '';
  if (!text) return { enqueued: 0, hasMore: false };

  const cursor = Number.isSafeInteger(input?.cursor) ? input.cursor : 0;
  const batchId = String(input?.batchId || Math.floor(Date.now() / 1000));
  const recipients = await getActiveRecipientsPage(cursor, PAGE_SIZE);

  if (recipients.length === 0) {
    return { enqueued: 0, hasMore: false };
  }

  let enqueued = 0;
  let lastId = cursor;

  for (const recipient of recipients) {
    const res = await enqueue(
      'sendMessage',
      { chat_id: recipient.chatId, text },
      {
        priority: 10,
        dedupeKey: `bc:${batchId}:${recipient.id}`,
        trigger: false,
      }
    );
    if (res.enqueued) enqueued++;
    lastId = recipient.id;
  }

  if (enqueued > 0) {
    await triggerDrainer(0);
  }

  const hasMore = recipients.length === PAGE_SIZE;
  if (hasMore) {
    try {
      await tasks.enqueue(ctx?.task?.name ?? 'sendBroadcast', {
        text,
        cursor: lastId,
        senderId: input?.senderId,
        batchId,
      });
    } catch (err) {
      if (!(err instanceof TaskError)) throw err;
      console.warn('sendBroadcast continuation enqueue skipped:', formatErrorSummary(err));
    }
  }

  return { enqueued, lastId, hasMore };
}
