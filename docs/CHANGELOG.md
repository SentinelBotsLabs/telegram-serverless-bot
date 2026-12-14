# Changelog

All notable changes to `SentinelBotsLabs/telegram-serverless-bot` are documented here.

## [Unreleased]

### Added
- Zero-build GitHub Pages landing site (`site/index.html`, `site/robots.txt`, `site/sitemap.xml`) deployed via `.github/workflows/pages.yml`.

### Fixed & Improved
- Added unified in-place `home:open` navigation across `/start`, `/menu` (including `Reopen Menu` + `Home` on close), `/donate` (`Home` + `Close`), `/whoami`, and `/feedback` end states.
- Reformatted `/whoami` into separate tap-to-copy rows (`User ID`, `Name`, `Username`, `Language`, `Chat Type`, and `Chat ID` when distinct).

### Documentation & Tooling
- Updated `README.md` with comparison table, FAQ section, and free Telegram Serverless hosting notes; added `.github/dependabot.yml` and `.github/CODEOWNERS`.

## [0.3.0] — 2026-12-14

### Added
- **Telegram Stars (`XTR`) `/donate` Module**: Added `tgcloud/lib/modules/donate.js` (one-time `sendInvoice` tiers + 30-day recurring `createInvoiceLink`), active `tgcloud/handlers/pre_checkout_query.js` (amending `ADR-0003` and `AGENTS.md`), SQLite `donations` table in `tgcloud/schema.js`, and Trap `#16` in `docs/specs/DEVELOPER_TRAPS.md`.

### Documentation
- Added Traps `#13`–`#15` (stateless CI `--force`, `escapeHtml()` 6× JSON expansion, Mini App `initData` guard) to `docs/specs/DEVELOPER_TRAPS.md` and linked it in `CONTRIBUTING.md`.

## [0.2.0] — 2026-12-14

### Added
- **Mini App & Serverless Endpoint**: Added `tgcloud/endpoints/getProfile.js` (`POST /api/getProfile` with verified `ctx.initData.user`), zero-build `public/index.html` Mini App UI, and `"static": "public"` in `tgcloud.jsonc`.
- **Admin `/export` Command**: Added paginated JSON portability dump (`/export [cursorId]`) in `tgcloud/lib/modules/exportData.js` with outbox counts and admin RBAC.
- **Migration Guide**: Added `docs/guides/migrating-from-grammy-telegraf.md` mapping `grammY`, `Telegraf`, and `python-telegram-bot` concepts to Telegram Serverless.

## [0.1.0] — 2026-12-14

### Added
- **Starter Kit Core (`@tgcloud/cli@0.3.0`)**: Middleware pipeline (`compose.js`), command + 64-byte callback + session router (`router.js`), SQLite update idempotency with failure release & hourly pruning (`idempotency.js`), per-`(chatId, userId)` `sdk/kv` Dialog Sessions (`fsm.js`), and HTML escaping + token redaction (`errors.js`).
- **Hybrid Fast-Path & Durable SQLite Outbox**: `sdk/cache` narrowest-first Rate Gate (`1/s` chat, `20/min` group, `25/s` global, `429` cooldown), urgent ack bypass (`ackCallback`, `ackPreCheckout`), SQLite `outbox` table, `tasks/drainOutbox.js` with CAS lock + `* * * * *` cron safety net.
- **Feature Modules**: `/start` & `/help` (`startHelp.js`), owner-bound `/menu` (`menu.js`), `/feedback` KV wizard (`feedbackWizard.js`), `/remind` `sdk/tasks` delayed reminder (`remind.js` + `tasks/sendReminder.js`), `/whoami` identity card (`whoami.js`), and admin-gated `/broadcast` (`broadcast.js` + `tasks/sendBroadcast.js`).
- **Examples, Offline Tests & CI**: Copy-ready `examples/pre_checkout_query.js` (Stars) and `examples/inline_query.js`, zero-dep `node:test` suite (19 tests) with in-memory `sdk/*` ESM mocks, and GitHub Actions CI (`Node 20` & `22`).
- **Branding, Agent Docs & OSS Governance**: Transparent logo (`docs/assets/telegram-serverless-bot-logo.png`), `AGENTS.md` Step Zero anchor, `docs/agent/INDEX.md`, `docs/code-map/CODE_MAP.md`, `docs/specs/DEVELOPER_TRAPS.md`, `CONTEXT.md`, `docs/adr/0001..0003.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, Issue/PR templates, `.github/workflows/release.yml`, `LICENSE` (MIT), and `README.md`.
