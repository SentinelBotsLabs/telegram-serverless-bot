/**
 * Copy-ready recipe for Inline Mode (`@yourbot <query>`).
 * To activate, enable Inline Mode in @BotFather (`/setinline`), copy this file
 * to `tgcloud/handlers/inline_query.js`, and deploy with `npx tgcloud push`.
 */
import { api } from 'sdk';
import { escapeHtml } from '../lib/core/errors.js';

export default async function (inlineQuery) {
  const queryText = (inlineQuery?.query || '').trim();
  const safeQuery = escapeHtml(queryText);

  const results = [
    {
      type: 'article',
      id: 'starter_inline_1',
      title: queryText ? `Share: "${queryText.slice(0, 40)}"` : 'Starter Kit Inline Card',
      description: 'Send a formatted message via Telegram Serverless',
      input_message_content: {
        message_text: queryText
          ? `<b>Inline Query:</b> <code>${safeQuery}</code>`
          : 'Hello from <b>Telegram Serverless Starter Kit</b>!',
        parse_mode: 'HTML',
      },
    },
  ];

  await api.answerInlineQuery({
    inline_query_id: inlineQuery.id,
    results,
    cache_time: 10,
    is_personal: true,
  });
}
