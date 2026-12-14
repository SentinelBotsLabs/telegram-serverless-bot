import { compose } from './core/compose.js';
import { formatErrorSummary } from './core/errors.js';
import { clearSession, getSession } from './core/fsm.js';
import { claimUpdate, releaseUpdate } from './core/idempotency.js';
import { createRouter } from './core/router.js';
import { registerBroadcast } from './modules/broadcast.js';
import { handleSuccessfulPayment, registerDonate } from './modules/donate.js';
import { registerExport } from './modules/exportData.js';
import { registerFeedbackWizard } from './modules/feedbackWizard.js';
import { registerMenu } from './modules/menu.js';
import { registerRemind } from './modules/remind.js';
import { registerStartHelp } from './modules/startHelp.js';
import { registerWhoami } from './modules/whoami.js';
import { ackCallback, send } from './outbound/sender.js';

function buildRouter() {
  const router = createRouter();

  router.command('cancel', async (ctx) => {
    const chatId = ctx.message.chat.id;
    const userId = ctx.message.from?.id;
    const cleared = Number.isSafeInteger(userId) ? await clearSession(chatId, userId) : false;
    await send('sendMessage', {
      chat_id: chatId,
      text: cleared ? 'Cancelled active dialog.' : 'Nothing active to cancel.',
    });
  });

  registerStartHelp(router);
  registerMenu(router);
  registerFeedbackWizard(router);
  registerRemind(router);
  registerWhoami(router);
  registerDonate(router);
  registerBroadcast(router);
  registerExport(router);

  router.fallback(async (ctx) => {
    if (ctx.type === 'callback_query' && ctx.query?.id) {
      await ackCallback(ctx.query.id, { text: 'Action not recognized.' });
      return;
    }

    if (ctx.type === 'message' && ctx.message?.chat?.type === 'private') {
      await send('sendMessage', {
        chat_id: ctx.message.chat.id,
        text: 'Unknown command. Send /help to see available commands.',
      });
    }
  });

  return router;
}

const pipeline = compose([
  // 1. Error boundary
  async function errorBoundary(ctx, next) {
    try {
      await next();
    } catch (err) {
      console.error('Unhandled update error:', formatErrorSummary(err));
      if (ctx.type === 'callback_query' && ctx.query?.id) {
        try {
          await ackCallback(ctx.query.id, { text: 'Something went wrong.' });
        } catch {}
      }
      throw err;
    }
  },

  // 2. Idempotency guard (claim upfront; release on failure so Telegram can retry)
  async function idempotencyGuard(ctx, next) {
    const updateId = ctx.update?.update_id;
    const claimed = await claimUpdate(updateId);
    if (!claimed) {
      console.info('Duplicate update skipped:', updateId);
      return;
    }

    try {
      await next();
    } catch (err) {
      try {
        await releaseUpdate(updateId);
      } catch {}
      throw err;
    }
  },

  // 3. Per-(chat, user) Dialog Session loader (sdk/kv)
  async function sessionMiddleware(ctx, next) {
    const chatId =
      ctx.type === 'message'
        ? ctx.message?.chat?.id
        : ctx.query?.message?.chat?.id;
    const userId =
      ctx.type === 'message'
        ? ctx.message?.from?.id
        : ctx.query?.from?.id;

    ctx.session =
      chatId !== undefined && chatId !== null && userId !== undefined && userId !== null
        ? await getSession(chatId, userId)
        : null;

    await next();
  },

  // 4. Telegram Stars payment receipts (must precede Dialog Session routing)
  async function paymentMiddleware(ctx, next) {
    if (ctx.type === 'message' && ctx.message?.successful_payment) {
      await handleSuccessfulPayment(ctx);
      return;
    }
    await next();
  },

  // 5. Feature Module router
  buildRouter().middleware(),
]);

/**
 * Shared entrypoint invoked by lean handlers (`handlers/message.js`,
 * `handlers/callback_query.js`).
 *
 * @param {'message' | 'callback_query'} type
 * @param {object} payload
 * @param {object} [rawCtx]
 */
export async function handleUpdate(type, payload, rawCtx = {}) {
  const ctx = {
    type,
    update: rawCtx?.update ?? null,
    message: type === 'message' ? payload : null,
    query: type === 'callback_query' ? payload : null,
    session: null,
  };

  await pipeline(ctx);
  return ctx;
}
