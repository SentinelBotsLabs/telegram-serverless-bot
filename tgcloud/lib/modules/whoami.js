import { escapeHtml } from '../core/errors.js';
import { encodeCallback } from '../core/router.js';
import { ackCallback, send } from '../outbound/sender.js';

function appendUserRows(lines, user, labelPrefix = '') {
  if (!user) return;
  const prefix = labelPrefix ? `${labelPrefix} ` : '';
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'User';

  lines.push(`• <b>${prefix}User ID:</b> <code>${escapeHtml(user.id)}</code>`);
  lines.push(`• <b>${prefix}Name:</b> ${escapeHtml(name)}`);
  if (user.username) {
    lines.push(`• <b>${prefix}Username:</b> @${escapeHtml(user.username)}`);
  }
  if (user.language_code) {
    lines.push(`• <b>${prefix}Language:</b> <code>${escapeHtml(user.language_code)}</code>`);
  }
}

function buildWhoamiText({ user, chat, threadId, reply }) {
  const lines = ['🪪 <b>Telegram Identity Card</b>', ''];

  appendUserRows(lines, user);

  if (chat?.type) {
    lines.push(`• <b>Chat Type:</b> <code>${escapeHtml(chat.type)}</code>`);
  }
  if (Number.isSafeInteger(chat?.id) && chat.id !== user?.id) {
    lines.push(`• <b>Chat ID:</b> <code>${escapeHtml(chat.id)}</code>`);
  }
  if (threadId) {
    lines.push(`• <b>Topic ID:</b> <code>${escapeHtml(threadId)}</code>`);
  }

  if (reply?.from) {
    lines.push('', '↩️ <b>Replied User</b>');
    appendUserRows(lines, reply.from);
  }
  if (reply?.forward_origin) {
    const fo = reply.forward_origin;
    lines.push(`• <b>Forward Origin:</b> <code>${escapeHtml(fo.type)}</code>`);
    if (fo.chat?.id) {
      lines.push(`• <b>Origin Chat ID:</b> <code>${escapeHtml(fo.chat.id)}</code>`);
    }
  }

  return lines.join('\n');
}

function buildWhoamiMarkup(ownerId) {
  return {
    inline_keyboard: [
      [{ text: '🏠 Home', callback_data: encodeCallback('home', 'open', ownerId ?? '') }],
    ],
  };
}

/**
 * Register `/whoami` Feature Module (lightweight InspectPilot-style ID card).
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerWhoami(router) {
  router.command('whoami', async (ctx) => {
    const msg = ctx.message;
    const chatId = msg.chat.id;
    const userId = msg.from?.id;

    await send(
      'sendMessage',
      {
        chat_id: chatId,
        text: buildWhoamiText({
          user: msg.from,
          chat: msg.chat,
          threadId: msg.message_thread_id,
          reply: msg.reply_to_message,
        }),
        parse_mode: 'HTML',
        reply_markup: buildWhoamiMarkup(userId),
      },
      { priority: 1 }
    );
  });

  router.callback('whoami', async (ctx) => {
    const query = ctx.query;
    const chatId = query.message?.chat?.id;
    const messageId = query.message?.message_id;
    const userId = query.from?.id;
    const ownerArg = ctx.callback.args[0];

    if (ownerArg && (!Number.isSafeInteger(userId) || String(userId) !== ownerArg)) {
      await ackCallback(query.id, { text: 'Open your own /whoami card.', show_alert: true });
      return;
    }

    await ackCallback(query.id);
    if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(messageId)) return;

    await send(
      'editMessageText',
      {
        chat_id: chatId,
        message_id: messageId,
        text: buildWhoamiText({
          user: query.from,
          chat: query.message?.chat,
          threadId: query.message?.message_thread_id,
          reply: null,
        }),
        parse_mode: 'HTML',
        reply_markup: buildWhoamiMarkup(userId),
      },
      { priority: 1 }
    );
  });
}
