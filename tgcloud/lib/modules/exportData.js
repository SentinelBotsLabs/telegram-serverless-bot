import { db } from 'sdk';
import { asc, eq, gt } from 'sdk/db';
import { outbox, users } from '../../schema.js';
import { escapeHtml } from '../core/errors.js';
import { send } from '../outbound/sender.js';
import { isAdmin } from '../users.js';

const PAGE_SIZE = 10;
const MAX_TELEGRAM_MSG_CHARS = 4096;

/**
 * Trim raw JSON string so `escapeHtml(trimmed + suffix)` fits within `maxEscapedLen`.
 * Escapes the whole string cleanly rather than slicing mid-HTML-entity.
 */
function fitEscapedJson(json, maxEscapedLen, suffix) {
  let candidate = json;
  let escaped = escapeHtml(candidate);
  if (escaped.length <= maxEscapedLen) return escaped;

  let lo = 0;
  let hi = candidate.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi + 1) / 2);
    const attempt = escapeHtml(`${candidate.slice(0, mid)}${suffix}`);
    if (attempt.length <= maxEscapedLen) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return escapeHtml(`${candidate.slice(0, lo)}${suffix}`);
}

/**
 * Admin-only `/export [cursorId]` command for data portability.
 * Exports paginated user records and outbox queue counts as JSON in private chat.
 *
 * @param {import('../core/router.js').Router} router
 */
export function registerExport(router) {
  router.command('export', async (ctx) => {
    const chatId = ctx.message.chat.id;
    const userId = ctx.message.from?.id;

    if (ctx.message.chat.type !== 'private') {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'For privacy, /export only works in a private chat with the bot.',
      });
      return;
    }

    if (!(await isAdmin(userId))) {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Admin access required for /export.',
      });
      return;
    }

    const rawArg = (ctx.command?.argsText ?? '').trim();
    if (rawArg !== '' && !/^\d+$/.test(rawArg)) {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Usage: /export [cursorId] (non-negative integer).',
      });
      return;
    }

    const cursorId = rawArg === '' ? 0 : Number.parseInt(rawArg, 10);
    if (!Number.isSafeInteger(cursorId) || cursorId < 0) {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Usage: /export [cursorId] (non-negative integer).',
      });
      return;
    }

    const rows = await db
      .select({
        id: users.id,
        chatId: users.chatId,
        username: users.username,
        firstName: users.firstName,
        role: users.role,
        isBlocked: users.isBlocked,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(gt(users.id, cursorId))
      .orderBy(asc(users.id))
      .limit(PAGE_SIZE + 1)
      .all();

    const hasMore = rows.length > PAGE_SIZE;
    const page = hasMore ? rows.slice(0, PAGE_SIZE) : rows;
    const nextCursor = hasMore && page.length > 0 ? page[page.length - 1].id : null;

    const [totalUsers, pendingOutbox, failedOutbox] = await Promise.all([
      db.$count(users),
      db.$count(outbox, eq(outbox.status, 'pending')),
      db.$count(outbox, eq(outbox.status, 'failed')),
    ]);

    const payload = {
      exportedAt: new Date().toISOString(),
      cursor: cursorId,
      nextCursor,
      counts: {
        users: totalUsers,
        outboxPending: pendingOutbox,
        outboxFailed: failedOutbox,
      },
      users: page,
    };

    const json = JSON.stringify(payload, null, 2);
    const hint = nextCursor !== null ? `\n\nNext page: <code>/export ${nextCursor}</code>` : '';
    const prefix = '<b>Data Export</b>\n<pre>';
    const closeTag = '</pre>';
    const maxEscapedLen = MAX_TELEGRAM_MSG_CHARS - prefix.length - closeTag.length - hint.length;
    const suffix = nextCursor !== null ? `\n... (truncated; next: /export ${nextCursor})` : '\n... (truncated)';
    const escapedJson = fitEscapedJson(json, Math.max(0, maxEscapedLen), suffix);

    await send('sendMessage', {
      chat_id: chatId,
      text: `${prefix}${escapedJson}${closeTag}${hint}`,
      parse_mode: 'HTML',
    });
  });
}
