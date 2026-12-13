/**
 * Copy-ready recipe for Telegram Stars (`XTR`) checkout approval.
 * To activate, copy this file to `tgcloud/handlers/pre_checkout_query.js` and
 * deploy with `npx tgcloud push` + `npx tgcloud webhook sync`.
 *
 * Kept in `examples/` by default so bots that do not accept Stars payments do
 * not wake an isolate for unused update types (see docs/adr/0003).
 */
import { ackPreCheckout } from '../lib/outbound/sender.js';

const EXPECTED_STARS_AMOUNT = 50;

export default async function (query) {
  // Telegram requires an answer within 10 seconds; avoid slow network calls here.
  const isValidOrder =
    query?.currency === 'XTR' &&
    query?.total_amount === EXPECTED_STARS_AMOUNT &&
    typeof query?.invoice_payload === 'string' &&
    query.invoice_payload.startsWith('pro_pack:');

  await ackPreCheckout(
    query.id,
    isValidOrder,
    isValidOrder ? undefined : 'This item is no longer available.'
  );
}
