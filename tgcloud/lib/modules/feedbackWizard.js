import { BOT_CONFIG } from '../config.js';
import { escapeHtml } from '../core/errors.js';
import { clearSession, setSession } from '../core/fsm.js';
import { encodeCallback } from '../core/router.js';
import { ackCallback, send } from '../outbound/sender.js';

const MODULE_NAME = 'feedback';
const TOPICS = Object.freeze({
  bug: 'Bug Report',
  idea: 'Feature Idea',
  other: 'General Feedback',
});

function topicKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '🐞 Bug Report', callback_data: encodeCallback('fb', 'topic', 'bug') },
        { text: '💡 Feature Idea', callback_data: encodeCallback('fb', 'topic', 'idea') },
      ],
      [{ text: '❌ Cancel', callback_data: encodeCallback('fb', 'cancel') }],
    ],
  };
}

function confirmKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '✅ Submit', callback_data: encodeCallback('fb', 'confirm') },
        { text: '❌ Cancel', callback_data: encodeCallback('fb', 'cancel') },
      ],
    ],
  };
}

async function beginFeedback(chatId, userId) {
  await setSession(chatId, userId, MODULE_NAME, 'await_topic', { userId });
  await send(
    'sendMessage',
    {
      chat_id: chatId,
      text: 'Choose a feedback topic below or type your own topic (send /cancel anytime):',
      reply_markup: topicKeyboard(),
    },
    { priority: 1 }
  );
}

/**
 * Register `/feedback` multi-step `sdk/kv` Dialog Session wizard.
 * Sessions are scoped per `(chatId, userId)` so group members never collide.
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerFeedbackWizard(router) {
  router.command('feedback', async (ctx) => {
    const userId = ctx.message.from?.id;
    if (!Number.isSafeInteger(userId)) return;
    await beginFeedback(ctx.message.chat.id, userId);
  });

  router.session(MODULE_NAME, async (ctx) => {
    const msg = ctx.message;
    const chatId = msg.chat.id;
    const userId = msg.from?.id;
    const session = ctx.session;

    if (!session || session.data?.userId !== userId) {
      return;
    }

    if (typeof msg.text !== 'string') {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Please send plain text for this step, or /cancel to abort.',
      });
      return;
    }

    const input = msg.text.trim();

    if (session.step === 'await_topic') {
      if (input.length < 2 || input.length > 50) {
        await send('sendMessage', {
          chat_id: chatId,
          text: 'Topic must be 2–50 characters. Try again or /cancel.',
        });
        return;
      }

      await setSession(chatId, userId, MODULE_NAME, 'await_message', {
        ...session.data,
        topic: input,
      });
      await send('sendMessage', {
        chat_id: chatId,
        text: `Topic: <b>${escapeHtml(input)}</b>\n\nNow send your feedback message (5–1000 chars):`,
        parse_mode: 'HTML',
      });
      return;
    }

    if (session.step === 'await_message') {
      if (input.length < 5 || input.length > 1000) {
        await send('sendMessage', {
          chat_id: chatId,
          text: 'Feedback must be 5–1000 characters. Please try again or /cancel.',
        });
        return;
      }

      const nextData = { ...session.data, body: input };
      await setSession(chatId, userId, MODULE_NAME, 'await_confirm', nextData);
      await send('sendMessage', {
        chat_id: chatId,
        text:
          `<b>Review Feedback</b>\n\n` +
          `• <b>Topic:</b> ${escapeHtml(nextData.topic)}\n` +
          `• <b>Message:</b> ${escapeHtml(nextData.body)}\n\n` +
          `Submit this feedback?`,
        parse_mode: 'HTML',
        reply_markup: confirmKeyboard(),
      });
      return;
    }

    if (session.step === 'await_confirm') {
      await send('sendMessage', {
        chat_id: chatId,
        text: 'Please tap Submit or Cancel on the review card above, or send /cancel.',
      });
    }
  });

  router.callback('fb', async (ctx) => {
    const query = ctx.query;
    const { action, args } = ctx.callback;
    const chatId = query.message?.chat?.id;
    const messageId = query.message?.message_id;
    const userId = query.from?.id;
    let toast = '';

    try {
      if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(userId)) {
        toast = 'Chat unavailable';
        return;
      }

      if (action === 'start') {
        await beginFeedback(chatId, userId);
        toast = 'Feedback started';
        return;
      }

      const session = ctx.session;
      if (!session || session.module !== MODULE_NAME || session.data?.userId !== userId) {
        toast = 'No active feedback session for you. Send /feedback to start.';
        return;
      }

      if (action === 'cancel') {
        await clearSession(chatId, userId);
        if (Number.isSafeInteger(messageId)) {
          await send('editMessageText', {
            chat_id: chatId,
            message_id: messageId,
            text: 'Feedback wizard cancelled.',
            reply_markup: {
              inline_keyboard: [[{ text: '🏠 Home', callback_data: encodeCallback('home', 'open', userId) }]],
            },
          });
        }
        toast = 'Cancelled';
        return;
      }

      if (action === 'topic') {
        if (session.step !== 'await_topic') {
          toast = 'Topic already selected.';
          return;
        }
        const topic = TOPICS[args[0]] ?? TOPICS.other;
        await setSession(chatId, userId, MODULE_NAME, 'await_message', { userId, topic });
        if (Number.isSafeInteger(messageId)) {
          await send('editMessageText', {
            chat_id: chatId,
            message_id: messageId,
            text: `Topic: <b>${escapeHtml(topic)}</b>\n\nNow send your feedback message (5–1000 chars):`,
            parse_mode: 'HTML',
          });
        }
        toast = topic;
        return;
      }

      if (action === 'confirm') {
        if (session.step !== 'await_confirm') {
          toast = 'Session expired. Send /feedback to start again.';
          return;
        }

        const { topic, body } = session.data;
        await clearSession(chatId, userId);

        if (Number.isSafeInteger(messageId)) {
          await send('editMessageText', {
            chat_id: chatId,
            message_id: messageId,
            text: `✅ <b>Feedback received!</b>\n\nTopic: ${escapeHtml(topic)}`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[{ text: '🏠 Home', callback_data: encodeCallback('home', 'open', userId) }]],
            },
          });
        }

        const primaryAdminId = BOT_CONFIG.adminIds[0];
        if (Number.isSafeInteger(primaryAdminId) && primaryAdminId !== userId) {
          await send(
            'sendMessage',
            {
              chat_id: primaryAdminId,
              text:
                `📩 <b>New Feedback</b> from <code>${userId}</code>\n` +
                `• <b>Topic:</b> ${escapeHtml(topic)}\n` +
                `• <b>Message:</b> ${escapeHtml(body)}`,
              parse_mode: 'HTML',
            },
            { priority: 5 }
          );
        }

        toast = 'Submitted!';
      }
    } finally {
      await ackCallback(query.id, toast ? { text: toast } : {});
    }
  });
}
