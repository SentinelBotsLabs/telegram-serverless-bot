<div align="center">
  <img src="docs/assets/telegram-serverless-bot-logo.jpg" width="120" alt="Telegram Serverless Bot Starter Kit (@GramServerlessBot) logo" />

  <h1>Telegram Serverless Bot Starter Kit</h1>

  <p>
    <a href="https://github.com/SentinelBotsLabs/telegram-serverless-bot/actions/workflows/ci.yml"><img src="https://github.com/SentinelBotsLabs/telegram-serverless-bot/actions/workflows/ci.yml/badge.svg" alt="CI status" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="MIT License" /></a>
    <a href="https://core.telegram.org/bots/serverless"><img src="https://img.shields.io/badge/Telegram%20Serverless-%40tgcloud%2Fcli%200.3.0-26A5E4?logo=telegram" alt="Telegram Serverless @tgcloud/cli 0.3.0" /></a>
    <a href="package.json"><img src="https://img.shields.io/badge/Node.js-%3E%3D20-339933?logo=node.js" alt="Node.js >=20" /></a>
    <a href="https://t.me/GramServerlessBot"><img src="https://img.shields.io/badge/Try%20Live-%40GramServerlessBot-26A5E4?logo=telegram" alt="Try @GramServerlessBot live on Telegram" /></a>
  </p>

  <p>
    Production-ready, zero-build <strong>Telegram Bot Starter Kit</strong> for <a href="https://core.telegram.org/bots/serverless"><strong>Telegram Serverless</strong></a> (<code>@tgcloud/cli@0.3.0</code>) — pure V8 ES Modules, <code>sdk/kv</code> Dialog Sessions, Hybrid Fast-Path + Durable SQLite Outbox, and offline <code>node:test</code> mocks.
  </p>
</div>

---

## Why This Starter Kit?

- **Zero Servers, Zero Build Step:** Pure ES Modules inside `tgcloud/` — `@tgcloud/cli` is the only `devDependency`.
- **Rate-Limit Safe Out of the Box:** Respects Telegram Bot API limits (`1/s` per chat, `20/min` per group, `~30/s` global, `429 retry_after`) without `setTimeout` or lost messages.
- **Multi-Step Wizards Without Migrations:** Per-`(chatId, userId)` **Dialog Sessions** live in `sdk/kv` with automatic TTL expiration and `/cancel` safety.
- **Lean Active Isolates:** Only `message.js` and `callback_query.js` run by default; **Telegram Stars (`XTR`)** and **Inline Mode** live in `examples/` until needed.
- **Offline CI & Agent-Ready:** Full in-memory mocks for `sdk`, `sdk/db`, `sdk/cache`, `sdk/kv`, and `sdk/tasks`, plus [`AGENTS.md`](AGENTS.md) and [`docs/agent/INDEX.md`](docs/agent/INDEX.md) for AI coding assistants.

---

## Hybrid Fast-Path & Outbox Architecture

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

---

## Built-In Feature Modules

| Command / Action | Module | What It Demonstrates |
| :--- | :--- | :--- |
| `/start`, `/help` | [`startHelp.js`](tgcloud/lib/modules/startHelp.js) | User upsert (`sdk/db`), deep-link param, escaped HTML |
| `/menu`, `menu:*` | [`menu.js`](tgcloud/lib/modules/menu.js) | 64-byte owner-bound callbacks, `editMessageText`, `ackCallback` |
| `/feedback`, `/cancel` | [`feedbackWizard.js`](tgcloud/lib/modules/feedbackWizard.js) | `sdk/kv` `Dialog Session` wizard with TTL & group isolation |
| `/remind <sec> <text>` | [`remind.js`](tgcloud/lib/modules/remind.js) + [`sendReminder.js`](tgcloud/tasks/sendReminder.js) | `sdk/tasks` delayed execution + `sdk/cache` anti-spam |
| `/whoami` | [`whoami.js`](tgcloud/lib/modules/whoami.js) | Instant Telegram user/chat/forward-origin identity card |
| `/broadcast <text>` | [`broadcast.js`](tgcloud/lib/modules/broadcast.js) + [`sendBroadcast.js`](tgcloud/tasks/sendBroadcast.js) | Admin RBAC, paginated `Outbox` fan-out, `403` auto-skip |

To enable **Telegram Stars (`XTR`)** or **Inline Mode**, copy [`examples/pre_checkout_query.js`](examples/pre_checkout_query.js) or [`examples/inline_query.js`](examples/inline_query.js) into `tgcloud/handlers/` and run `npx tgcloud push`.

---

## 60-Second Quick Start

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

**Optional — Enable `/` Command Autocomplete in Telegram:**
In `@BotFather` -> `/setcommands` -> select your bot -> paste:

```text
start - Welcome & quick actions
help - Show available commands
menu - Interactive callback menu
feedback - Multi-step feedback wizard
remind - Delayed background reminder
whoami - Inspect your Telegram IDs
cancel - Cancel active dialog
```

---

## Testing & Verification

### Offline (Zero Network / Zero Tokens)

```bash
npm run check   # Syntax check all JS files across tgcloud/, examples/, tests/
npm test        # Run offline node:test suite with in-memory sdk/* mocks
```

### Remote Sandbox (`tgcloud run`)

> Warning: `npx tgcloud run` executes against your bot's **live** database, KV, cache, task queue, and Bot API.

```bash
npx tgcloud run handlers/message '{ chat: { id: 12345, type: "private" }, from: { id: 12345, first_name: "Test" }, text: "/start" }' \
  --ctx '{ update: { update_id: 1001 } }'

npx tgcloud run tasks/drainOutbox '{}'
```

---

## AI Coding Assistants & Companion Skills

This repository includes a `tg-moderator`-style agent documentation structure ([`AGENTS.md`](AGENTS.md), [`docs/agent/INDEX.md`](docs/agent/INDEX.md), [`docs/code-map/CODE_MAP.md`](docs/code-map/CODE_MAP.md), [`docs/specs/DEVELOPER_TRAPS.md`](docs/specs/DEVELOPER_TRAPS.md)).

Install the companion Telegram Serverless skills (`@tgcloud/cli@0.3.0`) for Claude Code, Cursor, Codex, or Antigravity:

```bash
npx skills add rijans/agent-skills --skill telegram-serverless-bot
npx skills add rijans/agent-skills --skill use-telegram-serverless
```

---

## Project Layout & Architecture Decisions

- [`CONTEXT.md`](CONTEXT.md) — Canonical domain glossary
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — V8 isolate rules & adding Feature Modules
- [`docs/adr/0001-source-owned-starter-kit.md`](docs/adr/0001-source-owned-starter-kit.md) — Source-owned Starter Kit vs. installable framework
- [`docs/adr/0002-hybrid-outbound-outbox.md`](docs/adr/0002-hybrid-outbound-outbox.md) — Hybrid Fast-Path + Durable SQLite Outbox
- [`docs/adr/0003-split-kv-sessions-and-lean-handlers.md`](docs/adr/0003-split-kv-sessions-and-lean-handlers.md) — Split KV Dialog Sessions and lean active handlers
- [`LICENSE`](LICENSE) — MIT
