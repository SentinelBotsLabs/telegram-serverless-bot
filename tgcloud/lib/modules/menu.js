import { encodeCallback } from '../core/router.js';
import { ackCallback, send } from '../outbound/sender.js';

const PAGES = [
  '<b>Menu — Page 1/3</b>\n\nCompact <code>prefix:action:arg</code> callbacks keep payloads well under Telegram’s 64-byte UTF-8 limit.',
  '<b>Menu — Page 2/3</b>\n\nInteractive replies use the <code>sdk/cache</code> Rate Gate inline fast-path, falling back to SQLite Outbox only when throttled.',
  '<b>Menu — Page 3/3</b>\n\nMulti-step wizards store <code>Dialog Session</code> state in <code>sdk/kv</code> with TTL—no schema migration needed per wizard step.',
];

function buildMenuKeyboard(pageIndex, ownerId) {
  const prev = (pageIndex - 1 + PAGES.length) % PAGES.length;
  const next = (pageIndex + 1) % PAGES.length;
  const owner = ownerId ?? '';

  return {
    inline_keyboard: [
      [
        { text: '⬅️ Prev', callback_data: encodeCallback('menu', 'page', prev, owner) },
        { text: `${pageIndex + 1}/${PAGES.length}`, callback_data: encodeCallback('menu', 'ping', owner) },
        { text: 'Next ➡️', callback_data: encodeCallback('menu', 'page', next, owner) },
      ],
      [
        { text: '🏠 Home', callback_data: encodeCallback('home', 'open', owner) },
        { text: '✖️ Close', callback_data: encodeCallback('menu', 'close', owner) },
      ],
    ],
  };
}

/**
 * Register `/menu` command and `menu:*` 64-byte callback routes.
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerMenu(router) {
  router.command('menu', async (ctx) => {
    const ownerId = ctx.message.from?.id;
    await send(
      'sendMessage',
      {
        chat_id: ctx.message.chat.id,
        text: PAGES[0],
        parse_mode: 'HTML',
        reply_markup: buildMenuKeyboard(0, ownerId),
      },
      { priority: 1 }
    );
  });

  router.callback('menu', async (ctx) => {
    const query = ctx.query;
    const { action, args } = ctx.callback;
    const chatId = query.message?.chat?.id;
    const messageId = query.message?.message_id;
    const callerId = query.from?.id;
    let toast = '';

    try {
      if (action === 'ping') {
        toast = 'Pong from V8 isolate!';
        return;
      }

      const rawOwner = action === 'page' ? args[1] : args[0];
      const ownerId = rawOwner ? Number.parseInt(rawOwner, 10) : NaN;
      if (!Number.isSafeInteger(ownerId) || callerId !== ownerId) {
        toast = 'Only the requester can control this menu.';
        return;
      }

      if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(messageId)) {
        toast = 'Message unavailable';
        return;
      }

      if (action === 'close') {
        await send(
          'editMessageText',
          {
            chat_id: chatId,
            message_id: messageId,
            text: 'Menu closed.',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '🔄 Reopen Menu', callback_data: encodeCallback('menu', 'open', ownerId) },
                  { text: '🏠 Home', callback_data: encodeCallback('home', 'open', ownerId) },
                ],
              ],
            },
          },
          { priority: 1 }
        );
        toast = 'Closed';
        return;
      }

      const requested = action === 'page' ? Number.parseInt(args[0] ?? '0', 10) : 0;
      const pageIndex = Number.isInteger(requested) && requested >= 0 && requested < PAGES.length
        ? requested
        : 0;

      await send(
        'editMessageText',
        {
          chat_id: chatId,
          message_id: messageId,
          text: PAGES[pageIndex],
          parse_mode: 'HTML',
          reply_markup: buildMenuKeyboard(pageIndex, ownerId ?? callerId),
        },
        { priority: 1 }
      );
      toast = `Page ${pageIndex + 1}`;
    } finally {
      await ackCallback(query.id, toast ? { text: toast } : {});
    }
  });
}
