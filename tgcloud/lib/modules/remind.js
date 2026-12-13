import { TaskError } from 'sdk';
import { cache } from 'sdk/cache';
import { tasks } from 'sdk/tasks';
import { escapeHtml, formatErrorSummary } from '../core/errors.js';
import { send } from '../outbound/sender.js';

const MIN_DELAY_SEC = 5;
const MAX_DELAY_SEC = 3600;
const MAX_TEXT_LEN = 500;
const MAX_PER_MINUTE_USER = 3;
const MAX_PER_MINUTE_CHAT = 5;

async function withinRemindQuota(chatId, userId) {
  try {
    const chatCount = await cache.incr(`rl:remind:c:${chatId}`, 1, { ttl: 60 });
    if (chatCount > MAX_PER_MINUTE_CHAT) return false;
    if (Number.isSafeInteger(userId)) {
      const userCount = await cache.incr(`rl:remind:u:${userId}`, 1, { ttl: 60 });
      if (userCount > MAX_PER_MINUTE_USER) return false;
    }
    return true;
  } catch (err) {
    console.warn('Remind rate-limit check failed, failing open:', formatErrorSummary(err));
    return true;
  }
}

/**
 * Register `/remind <seconds> <text>` Feature Module demonstrating `sdk/tasks`
 * delayed background execution.
 *
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerRemind(router) {
  router.command('remind', async (ctx) => {
    const msg = ctx.message;
    const chatId = msg.chat.id;
    const userId = msg.from?.id;
    const argsText = ctx.command?.argsText ?? '';

    const match = argsText.match(/^(\d+)\s+([\s\S]+)$/);
    if (!match) {
      await send('sendMessage', {
        chat_id: chatId,
        text: `Usage: /remind <seconds> <text>\nExample: /remind 30 Check deploy status (${MIN_DELAY_SEC}–${MAX_DELAY_SEC}s)`,
      });
      return;
    }

    const delay = Number.parseInt(match[1], 10);
    const reminderText = match[2].trim();

    if (!Number.isSafeInteger(delay) || delay < MIN_DELAY_SEC || delay > MAX_DELAY_SEC) {
      await send('sendMessage', {
        chat_id: chatId,
        text: `Delay must be between ${MIN_DELAY_SEC} and ${MAX_DELAY_SEC} seconds.`,
      });
      return;
    }

    if (!reminderText || reminderText.length > MAX_TEXT_LEN) {
      await send('sendMessage', {
        chat_id: chatId,
        text: `Reminder text must be 1–${MAX_TEXT_LEN} characters.`,
      });
      return;
    }

    if (!(await withinRemindQuota(chatId, userId))) {
      await send('sendMessage', {
        chat_id: chatId,
        text: `Rate limit reached (max ${MAX_PER_MINUTE_USER}/min per user). Please wait a moment.`,
      });
      return;
    }

    const fromName = msg.from?.username
      ? `@${msg.from.username}`
      : msg.from?.first_name || null;

    try {
      await tasks.enqueue('sendReminder', { chatId, text: reminderText, fromName }, { delay });
      await send(
        'sendMessage',
        {
          chat_id: chatId,
          text: `⏰ Scheduled reminder in <b>${delay}s</b>:\n<code>${escapeHtml(reminderText)}</code>`,
          parse_mode: 'HTML',
        },
        { priority: 1 }
      );
    } catch (err) {
      if (err instanceof TaskError || err?.type === 'TASK_NOT_FOUND') {
        await send('sendMessage', {
          chat_id: chatId,
          text: `Could not schedule reminder (${err.type || 'TaskError'}). Run \`npx tgcloud push\` to deploy tasks first.`,
        });
        return;
      }
      throw err;
    }
  });
}
