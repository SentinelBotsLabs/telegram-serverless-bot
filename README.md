# Telegram Serverless Bot Starter Kit

A source-owned, zero-build Telegram bot **Starter Kit** built natively for **[Telegram Serverless](https://core.telegram.org/bots/serverless)** (`@tgcloud/cli@0.3.0`).

- **Zero Runtime Dependencies**: Pure V8 ES Modules under `tgcloud/` — `@tgcloud/cli` is the only `devDependency`.
- **Hybrid Fast-Path + Durable SQLite Outbox**: Interactive replies run inline when within `sdk/cache` Rate Gate quotas (`1/s` chat, `20/min` group, `25/s` global) and seamlessly fall back to SQLite `outbox` + `tasks/drainOutbox.js` (`* * * * *` UTC cron safety net) on throttling or `429 retry_after`.
- **`sdk/kv` Dialog Sessions**: Schema-free multi-step wizards with automatic TTL expiration and `/cancel` safety.
- **Lean Active Isolates**: Only `handlers/message.js` and `handlers/callback_query.js` are active by default; Telegram Stars (`pre_checkout_query.js`) and Inline Mode (`inline_query.js`) live in `examples/` until needed.
- **Offline `node:test` Harness**: Full in-memory mocks for `sdk`, `sdk/db`, `sdk/cache`, `sdk/kv`, and `sdk/tasks` so every module runs and passes tests offline in CI.

---

## Project Layout

```text
├── tgcloud/
│   ├── schema.js                  # SQLite tables: users, outbox, processed_updates
│   ├── handlers/
│   │   ├── message.js             # Thin entrypoint -> lib/registry.js
│   │   └── callback_query.js      # Thin entrypoint -> lib/registry.js
│   ├── tasks/
│   │   ├── drainOutbox.js         # Priority Outbox Drainer (tasks.enqueue + cron)
│   │   └── sendBroadcast.js       # Paginated admin broadcast fan-out
│   └── lib/
│       ├── config.js              # Static bot config & adminIds (no process.env)
│       ├── registry.js            # Middleware pipeline + Feature Module wiring
│       ├── users.js               # User upserts, admin checks, recipient paging
│       ├── core/                  # compose, router, idempotency, fsm, errors
│       ├── outbound/              # rateGate (sdk/cache), outbox (sdk/db), sender
│       └── modules/               # startHelp, menu, feedbackWizard, broadcast
├── examples/                      # Copy-ready pre_checkout_query.js & inline_query.js
├── tests/                         # Offline node:test suite + in-memory sdk/* mocks
├── docs/adr/                      # Architecture Decision Records (0001..0003)
├── CONTEXT.md                     # Domain glossary
└── tgcloud.jsonc                  # Cron schedule configuration
```

---

## Quick Start

1. **Install the CLI** (Node.js `>=18` required):
   ```bash
   npm install
   ```
2. **Configure Admin ID(s)**:
   Add your numeric Telegram user ID to `adminIds` in `tgcloud/lib/config.js`.
3. **Link your bot** (enable Serverless in `@BotFather` -> Bot -> Serverless -> CLI Access):
   ```bash
   npx tgcloud login
   ```
4. **Deploy code, schedules, and apply initial SQLite migration**:
   ```bash
   npx tgcloud push schema
   npx tgcloud migrate --safe
   npx tgcloud push
   npx tgcloud webhook
   npx tgcloud tasks
   ```

> **Note:** `schedules` in `tgcloud.jsonc` are synced only by a full `npx tgcloud push` (without file arguments).

---

## Included Feature Modules

| Command / Action | Module | Demonstrates |
| :--- | :--- | :--- |
| `/start`, `/help` | `modules/startHelp.js` | User upsert (`sdk/db`), deep-link param, escaped HTML |
| `/menu`, `menu:*` | `modules/menu.js` | 64-byte callback payloads, `editMessageText`, `ackCallback` |
| `/feedback`, `/cancel`, `fb:*` | `modules/feedbackWizard.js` | `sdk/kv` `Dialog Session` wizard with TTL & owner checks |
| `/broadcast <text>` | `modules/broadcast.js` + `tasks/sendBroadcast.js` | Admin RBAC, paginated `Outbox` fan-out, `403` auto-skip |

To enable **Telegram Stars** or **Inline Mode**, copy the matching recipe from `examples/` into `tgcloud/handlers/` and run `npx tgcloud push`.

---

## Testing & Verification

### Offline (Zero Network / Zero Credentials)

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

## Architecture Notes

- [CONTEXT.md](CONTEXT.md) — Canonical domain glossary
- [ADR 0001](docs/adr/0001-source-owned-starter-kit.md) — Source-owned Starter Kit vs. installable framework
- [ADR 0002](docs/adr/0002-hybrid-outbound-outbox.md) — Hybrid Fast-Path + Durable SQLite Outbox
- [ADR 0003](docs/adr/0003-split-kv-sessions-and-lean-handlers.md) — Split KV Dialog Sessions and lean active handlers
