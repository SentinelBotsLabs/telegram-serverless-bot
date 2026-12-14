<img src="docs/assets/telegram-serverless-bot-logo.png" align="left" width="105" alt="Telegram Serverless Bot Starter Kit (@GramServerlessBot) logo" />

# Telegram Serverless Bot Starter Kit

<br clear="left" />

[![CI](https://github.com/SentinelBotsLabs/telegram-serverless-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/SentinelBotsLabs/telegram-serverless-bot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Runtime: Telegram Serverless](https://img.shields.io/badge/Telegram%20Serverless-%40tgcloud%2Fcli%200.3.0-26A5E4?logo=telegram)](https://core.telegram.org/bots/serverless)
[![Node.js: >=20](https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js)](package.json)
[![Try Live: @GramServerlessBot](https://img.shields.io/badge/Try%20Live-%40GramServerlessBot-26A5E4?logo=telegram)](https://t.me/GramServerlessBot)

Production-ready, zero-build **Telegram Bot & Mini App Starter Template** — host and run production bots **for free** on **[Telegram Serverless](https://core.telegram.org/bots/serverless)** (`@tgcloud/cli@0.3.0`) with pure V8 ES Modules, `sdk/kv` Dialog Sessions, Hybrid Fast-Path + Durable SQLite Outbox, and offline `node:test` mocks, ready to deploy in 60 seconds.

[▶ **Try Live (`@GramServerlessBot`)**](https://t.me/GramServerlessBot) &nbsp;·&nbsp; [⚡ **Quick Start & Deployment**](#60-second-quick-start--deployment) &nbsp;·&nbsp; [🧱 **Built-In Modules**](#built-in-feature-modules) &nbsp;·&nbsp; [❓ **FAQ**](#faq)

### Why This Starter Template?

- **Free Production Hosting, Zero Servers:** Host and run bots and Mini Apps for free on Telegram's infrastructure with built-in SQLite, KV, cache, and tasks — no VPS, no containers, and `@tgcloud/cli` is the only `devDependency`.
- **Rate-Limit Safe Out of the Box:** Respects Telegram Bot API limits (`1/s` per chat, `20/min` per group, `~30/s` global, `429 retry_after`) without `setTimeout` or lost messages.
- **Multi-Step Wizards Without Migrations:** Per-`(chatId, userId)` **Dialog Sessions** live in `sdk/kv` with automatic TTL expiration and `/cancel` safety.
- **Lean Active Isolates:** Only `message.js`, `callback_query.js`, and `pre_checkout_query.js` run by default; **Inline Mode** lives in `examples/` until needed.
- **Offline CI & Agent-Ready:** Full in-memory mocks for `sdk`, `sdk/db`, `sdk/cache`, `sdk/kv`, and `sdk/tasks`, plus [`AGENTS.md`](AGENTS.md) and [`docs/agent/INDEX.md`](docs/agent/INDEX.md) for AI coding assistants.

| Capability | Telegram-Serverless-Bot (`0.3.0`) | Other Basic Templates | Typical VPS Bot (`grammY` / `Telegraf`) |
| :--- | :--- | :--- | :--- |
| **Hosting & Server Cost** | ✅ Free on Telegram Serverless | ✅ Free on Telegram Serverless | ❌ VPS / container billing |
| **CLI & Runtime Layout** | ✅ Modern `@tgcloud/cli@0.3.0` (`tgcloud/`) | ⚠️ Older `0.1.x` root layout | ⚠️ Node.js + `node_modules` |
| **Rate Gate + SQLite Outbox (`429`)** | ✅ Built-in Hybrid Fast-Path + Cron Drainer | ❌ None | ⚠️ Extra Redis/queue setup |
| **KV Dialog Sessions (`/feedback`)** | ✅ `sdk/kv` per-`(chatId, userId)` TTL | ❌ None | ⚠️ External store or memory |
| **Background Tasks & Cron (`/remind`)** | ✅ `sdk/tasks` + `tgcloud.jsonc` UTC cron | ❌ None | ⚠️ External worker/BullMQ |
| **Telegram Stars (`XTR` + 30d Sub)** | ✅ `/donate` + `pre_checkout_query` + DB | ❌ None | ⚠️ Manual integration |
| **Mini App + Verified Endpoint** | ✅ `endpoints/getProfile.js` + `public/` | ❌ None | ⚠️ Separate Express/FastAPI |
| **Offline `node:test` Mocks & CI** | ✅ `22` offline tests + GitHub Actions | ❌ None | ⚠️ Custom setup |
| **Active Updates & Standards** | ✅ Continuously updated (`@tgcloud/cli` & Bot API) + Dependabot | ⚠️ Often frozen on `0.1.x` | ⚠️ Self-maintained |

### Hybrid Fast-Path & Outbox Architecture

```mermaid
flowchart LR
  U[Telegram Update] --> H[Lean Handler]
  H --> P[Pipeline: Error -> Idempotency -> KV Session -> Router]
  P -->|Urgent Ack| API[Bot API]
  P -->|Reply| RG{sdk/cache Rate Gate}
  RG -->|Within Quota| API
  API -->|429 retry_after| OB[(SQLite Outbox)]
  RG -->|Throttled| OB
  OB --> DR[tasks/drainOutbox + * * * * * Cron]
  DR --> API
```

### Built-In Feature Modules

| Command / Action | Module | What It Demonstrates |
| :--- | :--- | :--- |
| `/start`, `/help` | [`startHelp.js`](tgcloud/lib/modules/startHelp.js) | User upsert (`sdk/db`), deep-link param, escaped HTML |
| `/menu`, `menu:*` | [`menu.js`](tgcloud/lib/modules/menu.js) | 64-byte owner-bound callbacks, `editMessageText`, `ackCallback` |
| `/feedback`, `/cancel` | [`feedbackWizard.js`](tgcloud/lib/modules/feedbackWizard.js) | `sdk/kv` `Dialog Session` wizard with TTL & group isolation |
| `/remind <sec> <text>` | [`remind.js`](tgcloud/lib/modules/remind.js) + [`sendReminder.js`](tgcloud/tasks/sendReminder.js) | `sdk/tasks` delayed execution + `sdk/cache` anti-spam |
| `/whoami` | [`whoami.js`](tgcloud/lib/modules/whoami.js) | Instant Telegram user/chat/forward-origin identity card |
| `/donate` | [`donate.js`](tgcloud/lib/modules/donate.js) + [`pre_checkout_query.js`](tgcloud/handlers/pre_checkout_query.js) | Telegram Stars (`XTR`) one-time `sendInvoice` & 30d recurring `createInvoiceLink` |
| `/broadcast <text>` | [`broadcast.js`](tgcloud/lib/modules/broadcast.js) + [`sendBroadcast.js`](tgcloud/tasks/sendBroadcast.js) | Admin RBAC, paginated `Outbox` fan-out, `403` auto-skip |
| `/export [cursor]` | [`exportData.js`](tgcloud/lib/modules/exportData.js) | Admin-only paginated JSON data portability dump |
| Mini App (`getProfile`) | [`getProfile.js`](tgcloud/endpoints/getProfile.js) + [`public/index.html`](public/index.html) | Verified `initData` endpoint via `Telegram.WebApp.Serverless.call` |

To enable **Inline Mode**, copy [`examples/inline_query.js`](examples/inline_query.js) into `tgcloud/handlers/` and run `npx tgcloud push`.

### 60-Second Quick Start & Deployment

**Prerequisites:** `Node.js >= 20` and a Telegram bot created via [`@BotFather`](https://t.me/BotFather) (`/newbot`).

```bash
# 1. Clone or click "Use this template" on GitHub
git clone https://github.com/SentinelBotsLabs/telegram-serverless-bot.git
cd telegram-serverless-bot
npm install

# 2. Add your numeric Telegram user ID to adminIds in tgcloud/lib/config.js
# 3. Enable Serverless in @BotFather -> Your Bot -> Serverless -> CLI Access
npx tgcloud login

# 4. Push schema, apply SQLite migration, and deploy modules + cron schedules
npx tgcloud push schema
npx tgcloud migrate --safe
npx tgcloud push
npx tgcloud webhook
npx tgcloud tasks
```

<details>
<summary><strong>Optional:</strong> Enable <code>/</code> command autocomplete in <code>@BotFather</code> (<code>/setcommands</code>)</summary>

```text
start - Welcome & quick actions
help - Show available commands
menu - Interactive callback menu
feedback - Multi-step feedback wizard
remind - Delayed background reminder
whoami - Inspect your Telegram IDs
cancel - Cancel active dialog
```

</details>

### Testing & Verification

```bash
npm run check   # Syntax check all JS files across tgcloud/, examples/, tests/
npm test        # Run offline node:test suite with in-memory sdk/* mocks
```

<details>
<summary><strong>Remote Sandbox (<code>tgcloud run</code>):</strong> Test handlers and tasks against live bot state</summary>

> Warning: `npx tgcloud run` executes against your bot's **live** database, KV, cache, task queue, and Bot API.

```bash
npx tgcloud run handlers/message '{ chat: { id: 12345, type: "private" }, from: { id: 12345, first_name: "Test" }, text: "/start" }' \
  --ctx '{ update: { update_id: 1001 } }'

npx tgcloud run tasks/drainOutbox '{}'
```

</details>

### AI Coding Assistants & Companion Skills

This repository includes a `tg-moderator`-style agent documentation structure ([`AGENTS.md`](AGENTS.md), [`docs/agent/INDEX.md`](docs/agent/INDEX.md), [`docs/code-map/CODE_MAP.md`](docs/code-map/CODE_MAP.md), [`docs/specs/DEVELOPER_TRAPS.md`](docs/specs/DEVELOPER_TRAPS.md)).

Install the companion Telegram Serverless skills (`@tgcloud/cli@0.3.0`) for Claude Code, Cursor, Codex, or Antigravity:

```bash
npx skills add rijans/agent-skills --skill telegram-serverless-bot
npx skills add rijans/agent-skills --skill use-telegram-serverless
```

<details>
<summary><strong>Copy-Paste Onboarding Prompt</strong> — start building with your AI coding agent after cloning</summary>

```text
Read AGENTS.md, CONTEXT.md, docs/agent/INDEX.md, docs/code-map/CODE_MAP.md, and docs/specs/DEVELOPER_TRAPS.md first.

Confirm you understand the @tgcloud/cli@0.3.0 V8 isolate constraints (zero npm/Node builtins in tgcloud/, relative .js imports only, flat handlers/endpoints/tasks directories, no SQLite foreign keys, Rate Gate + SQLite Outbox via lib/outbound/sender.js, and per-(chatId, userId) KV Dialog Sessions).

Run `npm run check && npm test` to verify the offline test baseline, then ask me what bot feature, command, or Mini App endpoint I want to build next.
```

</details>

### Project Layout & Architecture Decisions

- [`CONTEXT.md`](CONTEXT.md) — Canonical domain glossary
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — V8 isolate rules & adding Feature Modules
- [`docs/guides/migrating-from-grammy-telegraf.md`](docs/guides/migrating-from-grammy-telegraf.md) — Porting from `grammY`, `Telegraf`, or `python-telegram-bot`
- [`docs/adr/0001-source-owned-starter-kit.md`](docs/adr/0001-source-owned-starter-kit.md) — Source-owned Starter Kit vs. installable framework
- [`docs/adr/0002-hybrid-outbound-outbox.md`](docs/adr/0002-hybrid-outbound-outbox.md) — Hybrid Fast-Path + Durable SQLite Outbox
- [`docs/adr/0003-split-kv-sessions-and-lean-handlers.md`](docs/adr/0003-split-kv-sessions-and-lean-handlers.md) — Split KV Dialog Sessions and lean active handlers
- [`LICENSE`](LICENSE) — MIT

### FAQ

<details>
<summary><strong>Is Telegram Serverless free?</strong></summary>

Yes — Telegram Serverless hosts your V8 JavaScript modules, built-in SQLite database, KV store, cache, tasks, and Mini App static site (`https://app&lt;id&gt;.tgcloud.ai/`) directly on Telegram's infrastructure with no VPS or external hosting bill. See the official [Telegram Serverless docs](https://core.telegram.org/bots/serverless) for current platform limits.

</details>

<details>
<summary><strong>How is this different from older <code>@tgcloud/cli@0.1.x</code> templates or <code>grammY</code>?</strong></summary>

Older `0.1.x` templates use the legacy root-level bare-import layout without `tgcloud/`, `sdk/kv`, `sdk/cache`, `sdk/tasks`, or `endpoints/`. This Starter Template targets `@tgcloud/cli@0.3.0` and adds rate-limit protection, KV wizards, Stars payments, Mini App endpoints, and offline `node:test` mocks. Migrating from `grammY`, `Telegraf`, or `python-telegram-bot`? See the [Migration Guide](docs/guides/migrating-from-grammy-telegraf.md).

</details>

<details>
<summary><strong>Why are npm packages and Node.js builtins blocked inside <code>tgcloud/</code>?</strong></summary>

Telegram Serverless executes `tgcloud/` modules inside lightweight V8 JavaScript isolates (<5ms cold starts), not a Node.js server. Use the built-in `sdk` (`db`, `api`, `fetch`), `sdk/kv`, `sdk/cache`, and `sdk/tasks` bindings with relative `.js` imports instead. `@tgcloud/cli` lives in `devDependencies` for local deploys only.

</details>

<details>
<summary><strong>How do I test changes without touching my live bot or spending Stars?</strong></summary>

Run `npm run check && npm test`. All 22 unit and integration tests run offline against in-memory mocks (`tests/mocks/sdk*.js`) for `sdk/db`, `sdk/api`, `sdk/kv`, `sdk/cache`, and `sdk/tasks` — zero network calls or tokens required. Only use `npx tgcloud run` when intentionally testing against live cloud state.

</details>

<details>
<summary><strong>How do I enable Inline Mode or remove demo commands I do not need?</strong></summary>

To enable Inline Mode, copy `examples/inline_query.js` into `tgcloud/handlers/` and run `npx tgcloud push && npx tgcloud webhook sync`. To remove any built-in demo (`/donate`, `/remind`, `/feedback`), delete its registration call in `tgcloud/lib/registry.js` (and `tgcloud/handlers/pre_checkout_query.js` if you do not accept Stars payments).

</details>

<details>
<summary><strong>Can I export my SQLite data?</strong></summary>

Yes — use the built-in admin `/export [cursorId]` command in private chat for paginated JSON exports of users and Outbox counts.

</details>
