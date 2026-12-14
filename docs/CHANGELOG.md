# Changelog

All notable changes to `SentinelBotsLabs/telegram-serverless-bot` are documented here.

## [Unreleased]

### Added
- Brand logo asset at `docs/assets/telegram-serverless-bot-logo.jpg` and centered `python-telegram-bot`-style hero header in `README.md`.

## [0.1.0] — 2026-12-14

### Added
- **Starter Kit Core (`@tgcloud/cli@0.3.0`)**: Middleware pipeline (`compose.js`), command + 64-byte callback + session router (`router.js`), SQLite update idempotency with failure release & hourly pruning (`idempotency.js`), per-`(chatId, userId)` `sdk/kv` Dialog Sessions (`fsm.js`), and HTML escaping + token redaction (`errors.js`).
- **Hybrid Fast-Path & Durable SQLite Outbox**: `sdk/cache` narrowest-first Rate Gate (`1/s` chat, `20/min` group, `25/s` global, `429` cooldown), urgent ack bypass (`ackCallback`, `ackPreCheckout`), SQLite `outbox` table, `tasks/drainOutbox.js` with CAS lock + `* * * * *` cron safety net.
- **Feature Modules**: `/start` & `/help` (`startHelp.js`), owner-bound `/menu` (`menu.js`), `/feedback` KV wizard (`feedbackWizard.js`), `/remind` `sdk/tasks` delayed reminder (`remind.js` + `tasks/sendReminder.js`), `/whoami` identity card (`whoami.js`), and admin-gated `/broadcast` (`broadcast.js` + `tasks/sendBroadcast.js`).
- **Examples, Offline Tests & CI**: Copy-ready `examples/pre_checkout_query.js` (Stars) and `examples/inline_query.js`, zero-dep `node:test` suite (19 tests) with in-memory `sdk/*` ESM mocks, and GitHub Actions CI (`Node 20` & `22`).
- **Agent & Community Docs**: `AGENTS.md` (Step Zero anchor), `docs/agent/INDEX.md`, `docs/code-map/CODE_MAP.md`, `docs/specs/DEVELOPER_TRAPS.md`, `CONTEXT.md`, `docs/adr/0001..0003.md`, `CONTRIBUTING.md`, `LICENSE` (MIT), and SEO-friendly `README.md`.
