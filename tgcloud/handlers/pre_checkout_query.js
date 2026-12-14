import { ackPreCheckout } from '../lib/outbound/sender.js';

const ALLOWED_ONE_TIME_AMOUNTS = new Set([25, 50, 100]);
const RECURRING_AMOUNT_XTR = 50;

/**
 * Validate `donate:once:<userId>:<amount>` or `donate:sub:<userId>:<amount>`
 * payloads against currency (`XTR`) and `total_amount`.
 */
export function isValidDonationCheckout(query) {
  if (!query || query.currency !== 'XTR') return false;
  if (typeof query.invoice_payload !== 'string') return false;

  const parts = query.invoice_payload.split(':');
  if (parts.length !== 4 || parts[0] !== 'donate') return false;

  const [, kind, uidRaw, amountRaw] = parts;
  if (!/^\d+$/.test(uidRaw) || !/^\d+$/.test(amountRaw)) return false;
  const uid = Number.parseInt(uidRaw, 10);
  const amount = Number.parseInt(amountRaw, 10);
  if (!Number.isSafeInteger(uid) || uid <= 0 || query.from?.id !== uid) return false;
  if (!Number.isSafeInteger(amount) || query.total_amount !== amount) return false;

  if (kind === 'once') return ALLOWED_ONE_TIME_AMOUNTS.has(amount);
  if (kind === 'sub') return amount === RECURRING_AMOUNT_XTR;
  return false;
}

/**
 * Telegram Stars (`XTR`) pre-checkout handler.
 * Answers within Telegram's strict 10-second deadline, bypassing the Rate Gate.
 */
export default async function (query) {
  const valid = isValidDonationCheckout(query);
  await ackPreCheckout(
    query.id,
    valid,
    valid ? undefined : 'Invalid or expired donation option.'
  );
}
