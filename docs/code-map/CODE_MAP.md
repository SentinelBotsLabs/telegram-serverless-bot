# Code Map (`docs/code-map/CODE_MAP.md`)

Exact inventory of runtime modules (`tgcloud/`), copy-ready recipes (`examples/`), and offline tests (`tests/`).

---

## 1. Runtime Entrypoints (`tgcloud/`)

| File | Role | Key Exports |
| :--- | :--- | :--- |
| `tgcloud/schema.js` | SQLite schema (no FKs) | `users`, `outbox`, `processedUpdates`, `donations` |
| `tgcloud/handlers/message.js` | Message update entrypoint | `default async (message, ctx)` -> `handleUpdate('message', ...)` |
| `tgcloud/handlers/callback_query.js` | Callback query entrypoint | `default async (query, ctx)` -> `handleUpdate('callback_query', ...)` |
| `tgcloud/handlers/pre_checkout_query.js` | Telegram Stars (`XTR`) pre-checkout entrypoint | `default async (query)`, `isValidDonationCheckout` |
| `tgcloud/tasks/drainOutbox.js` | Priority Outbox Drainer (cron + task) | `default async (input, ctx)` |
| `tgcloud/tasks/sendBroadcast.js` | Paginated admin broadcast fan-out | `default async (input, ctx)` |
| `tgcloud/tasks/sendReminder.js` | Delayed `/remind` delivery task | `default async (input)` |

---

## 2. Core Pipeline & Shared Lib (`tgcloud/lib/`)

| File | Role | Key Symbols |
| :--- | :--- | :--- |
| `tgcloud/lib/config.js` | Pure-JS static config (no `process.env`) | `BOT_CONFIG`, `isConfiguredAdmin` |
| `tgcloud/lib/registry.js` | Middleware pipeline + Feature Module wiring | `handleUpdate` |
| `tgcloud/lib/users.js` | User upserts, admin SSOT, broadcast paging | `upsertUser`, `isAdmin`, `getActiveRecipientsPage` |
| `tgcloud/lib/core/compose.js` | `(ctx, next)` middleware composer | `compose` |
| `tgcloud/lib/core/router.js` | Command, 64B callback & session router | `createRouter`, `parseCommand`, `encodeCallback`, `decodeCallback` |
| `tgcloud/lib/core/idempotency.js` | `update_id` deduplication & pruning | `claimUpdate`, `releaseUpdate`, `pruneProcessedUpdates` |
| `tgcloud/lib/core/fsm.js` | Per-`(chatId, userId)` `sdk/kv` Dialog Sessions | `getSession`, `setSession`, `clearSession` |
| `tgcloud/lib/core/errors.js` | HTML escaping, token redaction, error classifiers | `escapeHtml`, `getRetryAfterSeconds`, `isMessageNotModified`, `isUserBlockedError`, `isPermanentChatError`, `formatErrorSummary` |

---

## 3. Outbound Rate Gate & Outbox (`tgcloud/lib/outbound/`)

| File | Role | Key Symbols |
| :--- | :--- | :--- |
| `tgcloud/lib/outbound/rateGate.js` | `sdk/cache` narrowest-first quota checks + rollback | `checkAndReserve`, `markCooldown` |
| `tgcloud/lib/outbound/outbox.js` | SQLite `outbox` CRUD, reclaim, backoff | `enqueueDelivery`, `expireStaleDeliveries`, `reclaimStuckSending`, `getDueCandidates`, `claimRowForSend`, `deferPendingRow`, `markSent`, `markFailed`, `rescheduleOrFail`, `getNextPendingRunAfter` |
| `tgcloud/lib/outbound/sender.js` | Hybrid Fast-Path + urgent acks | `send`, `enqueue`, `ackCallback`, `ackPreCheckout`, `markUserBlocked`, `triggerDrainer` |

---

## 4. Feature Modules (`tgcloud/lib/modules/`)

| File | Commands / Callbacks | Registration |
| :--- | :--- | :--- |
| `tgcloud/lib/modules/startHelp.js` | `/start`, `/help` | `registerStartHelp` |
| `tgcloud/lib/modules/menu.js` | `/menu`, `menu:*` (owner-bound) | `registerMenu` |
| `tgcloud/lib/modules/feedbackWizard.js` | `/feedback`, `fb:*`, `feedback` session | `registerFeedbackWizard` |
| `tgcloud/lib/modules/remind.js` | `/remind <sec> <text>` (rate-limited 3/min) | `registerRemind` |
| `tgcloud/lib/modules/whoami.js` | `/whoami` (HTML ID + forward card) | `registerWhoami` |
| `tgcloud/lib/modules/donate.js` | `/donate`, `donate:*`, `successful_payment` (`XTR` + recurring) | `registerDonate`, `handleSuccessfulPayment` |
| `tgcloud/lib/modules/broadcast.js` | `/broadcast <text>` (admin-gated) | `registerBroadcast` |
| `tgcloud/lib/modules/exportData.js` | `/export [cursorId]` (admin JSON dump) | `registerExport` |
| `tgcloud/endpoints/getProfile.js` | Mini App `POST /api/getProfile` (`initData` verified) | default export |
| `public/index.html` | Zero-build Mini App frontend (`Telegram.WebApp.Serverless.call`) | — |

---

## 5. Examples & Offline Test Harness

| Path | Purpose |
| :--- | :--- |
| `examples/pre_checkout_query.js` | Copy-ready Telegram Stars (`XTR`) pre-checkout handler |
| `examples/inline_query.js` | Copy-ready Inline Mode handler |
| `tests/mocks/register.js`, `sdk-loader.js` | ESM loader intercepting `'sdk'` and `'sdk/*'` |
| `tests/mocks/sdk*.js` | In-memory `db`, `api`, `cache`, `kv`, `tasks`, error classes |
| `tests/core.test.js`, `outbound.test.js`, `handlers.test.js` | Offline `node:test` suites |

---

## 6. CI, Governance & Releases

| Path | Purpose |
| :--- | :--- |
| `.github/workflows/ci.yml` | Runs `npm run check` and `npm test` on Node 20 & 22 |
| `.github/workflows/release.yml` | Publishes GitHub Releases from `v*.*.*` tags + `docs/CHANGELOG.md` |
| `.github/workflows/deploy.yml` | Deploys `@GramServerlessBot` (`production` environment) on release |
| `.github/workflows/pages.yml` | Deploys `site/` static landing page to GitHub Pages |
| `site/index.html`, `robots.txt`, `sitemap.xml` | Zero-build GitHub Pages landing site |
| `.github/ISSUE_TEMPLATE/*`, `PULL_REQUEST_TEMPLATE.md` | Structured issue forms, Discussions routing, and V8 PR checklist |
| `.github/dependabot.yml`, `.github/CODEOWNERS` | Weekly npm/Actions dependency updates and PR owner routing |
| `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md` | Contributor guide, private security reporting, and community standards |
