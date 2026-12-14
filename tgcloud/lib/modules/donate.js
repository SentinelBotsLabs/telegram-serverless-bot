import { api, db } from 'sdk';
import { eq } from 'sdk/db';
import { donations } from '../../schema.js';
import { escapeHtml } from '../core/errors.js';
import { encodeCallback } from '../core/router.js';
import { ackCallback, send } from '../outbound/sender.js';

const ONE_TIME_AMOUNTS = [25, 50, 100];
const RECURRING_AMOUNT_XTR = 50;
// Telegram Bot API currently mandates exactly 2592000s (30 days) for XTR subscriptions.
const SUBSCRIPTION_PERIOD_SEC = 2592000;

function buildDonateMarkup(ownerId) {
  const owner = ownerId ?? '';
  return {
    inline_keyboard: [
      ONE_TIME_AMOUNTS.map((amount) => ({
        text: `⭐ ${amount} Stars`,
        callback_data: encodeCallback('donate', 'tip', amount, owner),
      })),
      [
        {
          text: `🔄 Monthly Support (${RECURRING_AMOUNT_XTR} ⭐ / 30d)`,
          callback_data: encodeCallback('donate', 'sub', RECURRING_AMOUNT_XTR, owner),
        },
      ],
      [
        { text: '🏠 Home', callback_data: encodeCallback('home', 'open', owner) },
        { text: '✖️ Close', callback_data: encodeCallback('donate', 'close', owner) },
      ],
    ],
  };
}

async function buildDonateText(userId) {
  const count = Number.isSafeInteger(userId)
    ? await db.$count(donations, eq(donations.userId, userId))
    : 0;
  const history = count > 0 ? `\n\n<i>Your recorded contributions: ${count}</i>` : '';
  return (
    '<b>Support Telegram Serverless Bot Starter Kit</b>\n\n' +
    'Demonstrates <b>Telegram Stars (XTR)</b> one-time invoices (<code>sendInvoice</code>) ' +
    'and 30-day recurring subscriptions (<code>createInvoiceLink</code>).' +
    history
  );
}

/**
 * Record an approved Telegram Stars (`XTR`) `successful_payment` message
 * idempotently in SQLite and send a receipt.
 *
 * @param {object} ctx
 */
export async function handleSuccessfulPayment(ctx) {
  const msg = ctx.message;
  const sp = msg?.successful_payment;
  if (
    !sp ||
    sp.currency !== 'XTR' ||
    typeof sp.telegram_payment_charge_id !== 'string' ||
    sp.telegram_payment_charge_id.length === 0 ||
    !Number.isSafeInteger(sp.total_amount)
  ) {
    return;
  }

  const chatId = msg.chat.id;
  const userId = msg.from?.id ?? chatId;
  const isRecurring = Boolean(sp.is_recurring);
  const expiration = Number.isSafeInteger(sp.subscription_expiration_date)
    ? sp.subscription_expiration_date
    : null;

  await db
    .insert(donations)
    .values({
      userId,
      chatId,
      amountXtr: sp.total_amount,
      isRecurring,
      subscriptionExpiration: expiration,
      chargeId: sp.telegram_payment_charge_id,
      payload: typeof sp.invoice_payload === 'string' ? sp.invoice_payload : '',
      createdAt: Math.floor(Date.now() / 1000),
    })
    .onConflictDoNothing({ target: donations.chargeId })
    .run();

  const kindLabel = isRecurring ? 'recurring 30-day' : 'one-time';
  await send(
    'sendMessage',
    {
      chat_id: chatId,
      text:
        `🙏 <b>Thank you for your ${kindLabel} ${sp.total_amount} ⭐ contribution!</b>\n` +
        `Receipt ID: <code>${escapeHtml(sp.telegram_payment_charge_id)}</code>`,
      parse_mode: 'HTML',
    },
    { dedupeKey: `donate:receipt:${sp.telegram_payment_charge_id}` }
  );
}

/**
 * Register `/donate` and `donate:*` callbacks for Telegram Stars (`XTR`).
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerDonate(router) {
  router.command('donate', async (ctx) => {
    const chatId = ctx.message.chat.id;
    const userId = ctx.message.from?.id;

    await send('sendMessage', {
      chat_id: chatId,
      text: await buildDonateText(userId),
      parse_mode: 'HTML',
      reply_markup: buildDonateMarkup(userId),
    });
  });

  router.callback('donate', async (ctx) => {
    const query = ctx.query;
    const chatId = query.message?.chat?.id;
    const userId = query.from?.id;
    if (!chatId || !Number.isSafeInteger(userId)) {
      await ackCallback(query.id);
      return;
    }

    const { action, args } = ctx.callback;
    const ownerArg = action === 'open' || action === 'close' ? args[0] : args[1];
    const ownerId = /^\d+$/.test(ownerArg ?? '') ? Number.parseInt(ownerArg, 10) : NaN;
    if (!Number.isSafeInteger(ownerId) || userId !== ownerId) {
      await ackCallback(query.id, { text: 'Open your own /donate menu.', show_alert: true });
      return;
    }

    await ackCallback(query.id);

    if (action === 'open') {
      const messageId = query.message?.message_id;
      const text = await buildDonateText(userId);
      const reply_markup = buildDonateMarkup(userId);
      if (Number.isSafeInteger(messageId)) {
        await send('editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text,
          parse_mode: 'HTML',
          reply_markup,
        });
      } else {
        await send('sendMessage', {
          chat_id: chatId,
          text,
          parse_mode: 'HTML',
          reply_markup,
        });
      }
      return;
    }

    if (action === 'close') {
      const messageId = query.message?.message_id;
      if (Number.isSafeInteger(messageId)) {
        await send('editMessageText', {
          chat_id: chatId,
          message_id: messageId,
          text: 'Donation menu closed.',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🔄 Reopen Donate', callback_data: encodeCallback('donate', 'open', ownerId) },
                { text: '🏠 Home', callback_data: encodeCallback('home', 'open', ownerId) },
              ],
            ],
          },
        });
      }
      return;
    }

    if (action === 'tip') {
      const amount = Number.parseInt(args[0] ?? '', 10);
      if (!ONE_TIME_AMOUNTS.includes(amount)) return;

      await send('sendInvoice', {
        chat_id: chatId,
        title: 'Support Starter Kit',
        description: `One-time ${amount} Telegram Stars contribution`,
        payload: `donate:once:${userId}:${amount}`,
        provider_token: '',
        currency: 'XTR',
        prices: [{ label: `${amount} Telegram Stars`, amount }],
      });
      return;
    }

    if (action === 'sub') {
      let invoiceUrl = null;
      try {
        const res = await api.createInvoiceLink({
          title: 'Monthly Starter Kit Support',
          description: 'Recurring 30-day Telegram Stars support',
          payload: `donate:sub:${userId}:${RECURRING_AMOUNT_XTR}`,
          provider_token: '',
          currency: 'XTR',
          prices: [{ label: 'Monthly Support (30d)', amount: RECURRING_AMOUNT_XTR }],
          subscription_period: SUBSCRIPTION_PERIOD_SEC,
        });
        invoiceUrl = typeof res === 'string' ? res : res?.result ?? res?.url;
      } catch {
        invoiceUrl = null;
      }

      if (typeof invoiceUrl !== 'string' || !invoiceUrl.startsWith('https://')) {
        await send('sendMessage', {
          chat_id: chatId,
          text: 'Could not generate recurring subscription link. Please try again later.',
        });
        return;
      }

      await send('sendMessage', {
        chat_id: chatId,
        text: `🔄 Tap below to start a recurring <b>${RECURRING_AMOUNT_XTR} ⭐ / 30 days</b> subscription (cancel anytime in Telegram Settings):`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [[{ text: `🔄 Subscribe (${RECURRING_AMOUNT_XTR} ⭐ / 30d)`, url: invoiceUrl }]],
        },
      });
    }
  });
}
