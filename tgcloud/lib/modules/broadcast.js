import { TaskError } from 'sdk';
import { tasks } from 'sdk/tasks';
import { send } from '../outbound/sender.js';
import { isAdmin } from '../users.js';

/**
 * Register admin-gated `/broadcast <text>` command backed by `tasks/sendBroadcast.js`
 * and the durable SQLite Outbox.
 *
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerBroadcast(router) {
  router.command('broadcast', async (ctx) => {
    const msg = ctx.message;
    const chatId = msg.chat.id;
    const userId = msg.from?.id;

    if (!(await isAdmin(userId))) {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Admin access required.',
      });
      return;
    }

    const text = ctx.command?.argsText ?? '';
    if (!text) {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Usage: /broadcast <message>',
      });
      return;
    }

    if (text.length > 4096) {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Broadcast text exceeds Telegram’s 4096-character limit.',
      });
      return;
    }

    const batchId = `${Math.floor(Date.now() / 1000)}_${ctx.update?.update_id ?? userId}`;

    try {
      await tasks.enqueue('sendBroadcast', {
        text,
        cursor: 0,
        senderId: userId,
        batchId,
      });

      await send('sendMessage', {
        chat_id: chatId,
        text: `Broadcast queued (batch ${batchId}).`,
      });
    } catch (err) {
      if (err instanceof TaskError || err?.type === 'TASK_NOT_FOUND') {
        await send('sendMessage', {
          chat_id: chatId,
          text: `Could not queue broadcast (${err.type || 'TaskError'}). Run \`npx tgcloud push\` to deploy tasks first.`,
        });
        return;
      }
      throw err;
    }
  });
}
