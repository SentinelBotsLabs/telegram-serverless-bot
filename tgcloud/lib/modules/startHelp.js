import { BOT_CONFIG } from '../config.js';
import { escapeHtml } from '../core/errors.js';
import { encodeCallback } from '../core/router.js';
import { send } from '../outbound/sender.js';
import { upsertUser } from '../users.js';

function buildWelcomeMarkup(ownerId) {
  return {
    inline_keyboard: [
      [
        { text: '🧭 Interactive Menu', callback_data: encodeCallback('menu', 'open', ownerId ?? '') },
        { text: '💬 Send Feedback', callback_data: encodeCallback('fb', 'start') },
      ],
      [
        { text: '⭐ Donate (Stars)', callback_data: encodeCallback('donate', 'open', ownerId ?? '') },
      ],
    ],
  };
}

function buildHelpText(firstName, deepLinkParam) {
  const safeName = escapeHtml(firstName || 'there');
  const lines = [
    `<b>${escapeHtml(BOT_CONFIG.botName)}</b>`,
    '',
    `Hello, ${safeName}! Running on Telegram Serverless V8 isolates.`,
  ];

  if (deepLinkParam) {
    lines.push(`Deep-link param: <code>${escapeHtml(deepLinkParam)}</code>`);
  }

  lines.push(
    '',
    '<b>Commands:</b>',
    '/start — Welcome &amp; quick actions',
    '/help — Show available commands',
    '/menu — Interactive 64-byte callback demo',
    '/feedback — Multi-step KV Dialog Session wizard',
    '/remind &lt;sec&gt; &lt;text&gt; — Delayed background task demo',
    '/whoami — Inspect your Telegram user &amp; chat IDs',
    '/donate — Telegram Stars (XTR) one-time &amp; recurring demo',
    '/cancel — Abort any active dialog',
    '/broadcast &lt;text&gt; — Admin Outbox broadcast'
  );

  return lines.join('\n');
}

/**
 * Register `/start` and `/help` Feature Module commands.
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerStartHelp(router) {
  async function handleStartOrHelp(ctx) {
    const msg = ctx.message;
    const chatId = msg.chat.id;

    if (msg.chat.type === 'private' && msg.from) {
      await upsertUser(msg.from, chatId);
    }

    const rawParam = ctx.command?.name === 'start' ? ctx.command.args[0] ?? null : null;
    const param = rawParam ? rawParam.slice(0, 64) : null;

    await send(
      'sendMessage',
      {
        chat_id: chatId,
        text: buildHelpText(msg.from?.first_name, param),
        parse_mode: 'HTML',
        reply_markup: buildWelcomeMarkup(msg.from?.id),
      },
      { priority: 1 }
    );
  }

  router.command('start', handleStartOrHelp);
  router.command('help', handleStartOrHelp);
}
