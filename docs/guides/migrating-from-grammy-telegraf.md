# Migrating from grammY, Telegraf, or python-telegram-bot

This guide maps familiar bot framework patterns (`grammY`, `Telegraf`, `python-telegram-bot`) to **Telegram Serverless (`@tgcloud/cli@0.3.0`)** and this Starter Kit.

## Concept Mapping

| Framework Concept (`grammY` / `Telegraf` / `PTB`) | Telegram Serverless Starter Kit | Where It Lives |
| :--- | :--- | :--- |
| `bot.use(middleware)` | `compose([...])` onion pipeline | `tgcloud/lib/core/compose.js`, `registry.js` |
| `bot.command('start', fn)` | `router.command('start', fn)` | `tgcloud/lib/core/router.js` |
| `bot.callbackQuery(/^menu:/, fn)` | `router.callbackPrefix('menu:', fn)` + `encodeCallback()` (<= 64B) | `tgcloud/lib/core/router.js` |
| `ctx.session` / `ConversationHandler` | `Dialog Session` in `sdk/kv` scoped to `(chatId, userId)` | `tgcloud/lib/core/fsm.js` |
| `@grammyjs/transformer-throttler` / `AIORateLimiter` | `sdk/cache` Rate Gate + SQLite `Outbox` + `drainOutbox` cron | `tgcloud/lib/outbound/*`, `tgcloud/tasks/drainOutbox.js` |
| `ctx.reply()` / `ctx.api.sendMessage()` | `send('sendMessage', { chat_id, text })` (rate-safe) | `tgcloud/lib/outbound/sender.js` |
| `ctx.answerCallbackQuery()` | `ackCallback(query.id, ...)` (urgent bypass) | `tgcloud/lib/outbound/sender.js` |
| BullMQ / Celery / `JobQueue` | `tasks.enqueue(name, input, { delay \| at })` + `schedules` | `tgcloud/tasks/*`, `tgcloud.jsonc` |
| Express / FastAPI Mini App API | `tgcloud/endpoints/<name>.js` + `Telegram.WebApp.Serverless.call` | `tgcloud/endpoints/getProfile.js`, `public/index.html` |
| Prisma / SQLAlchemy / Drizzle migrations | `tgcloud/schema.js` (`drizzle-orm/sqlite-core` via `sdk/db`) | `tgcloud/schema.js` + `npx tgcloud migrate --safe` |
| Jest / Pytest local bot harness | Zero-dep `node:test` + in-memory `sdk/*` mocks | `tests/mocks/*`, `tests/*.test.js` |

## Key Runtime Differences to Watch

1. **No `npm` runtime packages in `tgcloud/`:** Only `sdk` and `sdk/*` bare imports exist inside V8 isolates. Keep `tgcloud/` pure ES Modules with relative `.js` imports.
2. **No `setTimeout` / long-lived memory:** Never sleep on `429 retry_after` or hold state in module globals — enqueue into `Outbox` (`tgcloud/lib/outbound/outbox.js`) or `sdk/tasks` (`tasks.enqueue`).
3. **No SQLite foreign keys:** `.references()` throws at declaration on Telegram Serverless. Enforce relations in `tgcloud/lib/` queries.
4. **Always `await` DB terminals:** `.get()`, `.all()`, `.values()`, `.run()`, and `db.$count()` are async.
