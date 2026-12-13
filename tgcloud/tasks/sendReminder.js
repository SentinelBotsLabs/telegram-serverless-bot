import { escapeHtml } from '../lib/core/errors.js';
import { send } from '../lib/outbound/sender.js';

/**
 * Background task scheduled by `/remind <seconds> <text>`.
 * Delivers the reminder through the Hybrid Fast-Path + Outbox sender.
 */
export default async function (input = {}) {
  const chatId = input?.chatId;
  const text = typeof input?.text === 'string' ? input.text.trim() : '';
  const fromName = typeof input?.fromName === 'string' ? input.fromName.trim() : '';
  if (!Number.isSafeInteger(chatId) || !text) {
    return { skipped: true };
  }

  const header = fromName
    ? `⏰ <b>Reminder</b> (${escapeHtml(fromName)}):`
    : '⏰ <b>Reminder:</b>';

  await send(
    'sendMessage',
    {
      chat_id: chatId,
      text: `${header}\n${escapeHtml(text)}`,
      parse_mode: 'HTML',
    },
    { priority: 2 }
  );

  return { delivered: true };
}
