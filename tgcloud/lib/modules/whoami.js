import { escapeHtml } from '../core/errors.js';
import { send } from '../outbound/sender.js';

function formatUserLine(user) {
  if (!user) return 'Unknown';
  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'User';
  const parts = [`<code>${escapeHtml(user.id)}</code>`, escapeHtml(name)];
  if (user.username) parts.push(`@${escapeHtml(user.username)}`);
  if (user.language_code) parts.push(`(${escapeHtml(user.language_code)})`);
  return parts.join(' ');
}

/**
 * Register `/whoami` Feature Module (lightweight InspectPilot-style ID card).
 * @param {ReturnType<import('../core/router.js').createRouter>} router
 */
export function registerWhoami(router) {
  router.command('whoami', async (ctx) => {
    const msg = ctx.message;
    const chatId = msg.chat.id;

    const lines = [
      '🪪 <b>Telegram Identity Card</b>',
      '',
      `• <b>User:</b> ${formatUserLine(msg.from)}`,
      `• <b>Chat ID:</b> <code>${escapeHtml(chatId)}</code> (<code>${escapeHtml(msg.chat.type)}</code>)`,
    ];

    if (msg.message_thread_id) {
      lines.push(`• <b>Topic ID:</b> <code>${escapeHtml(msg.message_thread_id)}</code>`);
    }

    const reply = msg.reply_to_message;
    if (reply?.from) {
      lines.push('', `↩️ <b>Replied User:</b> ${formatUserLine(reply.from)}`);
    }
    if (reply?.forward_origin) {
      const fo = reply.forward_origin;
      lines.push(`• <b>Forward Origin:</b> <code>${escapeHtml(fo.type)}</code>`);
      if (fo.chat?.id) {
        lines.push(`• <b>Origin Chat ID:</b> <code>${escapeHtml(fo.chat.id)}</code>`);
      }
    }

    await send(
      'sendMessage',
      {
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML',
      },
      { priority: 1 }
    );
  });
}
