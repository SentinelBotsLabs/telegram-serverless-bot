# Agent Task Router (`docs/agent/INDEX.md`)

Match task keywords to the owning docs and source files before editing.

---

## Keyword -> Target Map

| Task / Keywords | Read First | Code Targets |
| :--- | :--- | :--- |
| **Architecture, Starter Kit scope, ADRs** | [`CONTEXT.md`](../../CONTEXT.md), [`docs/adr/0001-source-owned-starter-kit.md`](../adr/0001-source-owned-starter-kit.md) | `package.json`, `tgcloud.jsonc` |
| **Rate Gate, Outbox, `429 retry_after`, Drainer, cron** | [`docs/adr/0002-hybrid-outbound-outbox.md`](../adr/0002-hybrid-outbound-outbox.md), [`DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) (`#4`–`#9`) | `tgcloud/lib/outbound/*`, `tgcloud/tasks/drainOutbox.js`, `tgcloud.jsonc` |
| **Commands, middleware, callbacks, 64-byte limit** | [`docs/adr/0003-split-kv-sessions-and-lean-handlers.md`](../adr/0003-split-kv-sessions-and-lean-handlers.md), [`DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) (`#3`, `#10`) | `tgcloud/lib/core/compose.js`, `router.js`, `registry.js`, `tgcloud/handlers/*` |
| **KV Dialog Sessions, wizards, `/feedback`, `/cancel`** | [`docs/adr/0003-split-kv-sessions-and-lean-handlers.md`](../adr/0003-split-kv-sessions-and-lean-handlers.md), [`DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) (`#10`) | `tgcloud/lib/core/fsm.js`, `tgcloud/lib/modules/feedbackWizard.js` |
| **Background tasks, `/remind`, `/broadcast`** | [`DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) (`#5`–`#8`, `#12`) | `tgcloud/tasks/*`, `tgcloud/lib/modules/remind.js`, `broadcast.js` |
| **SQLite schema, `users`, `outbox`, `processedUpdates`** | [`DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) (`#2`, `#11`) | `tgcloud/schema.js`, `tgcloud/lib/users.js`, `tgcloud/lib/core/idempotency.js` |
| **Telegram Stars (`XTR`), Inline Mode** | [`docs/code-map/CODE_MAP.md`](../code-map/CODE_MAP.md) | `examples/pre_checkout_query.js`, `examples/inline_query.js` |
| **Mini App, `endpoints/`, `getProfile`** | [`CONTEXT.md`](../../CONTEXT.md), [`docs/code-map/CODE_MAP.md`](../code-map/CODE_MAP.md) | `tgcloud/endpoints/getProfile.js`, `public/index.html`, `tgcloud.jsonc` |
| **Admin `/export`, data portability** | [`docs/code-map/CODE_MAP.md`](../code-map/CODE_MAP.md) | `tgcloud/lib/modules/exportData.js`, `tgcloud/lib/users.js` |
| **Migrating from grammY / Telegraf / PTB** | [`migrating-from-grammy-telegraf.md`](../guides/migrating-from-grammy-telegraf.md) | `docs/guides/migrating-from-grammy-telegraf.md` |
| **Offline tests, SDK mocks, CI** | [`CONTRIBUTING.md`](../../CONTRIBUTING.md), [`DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) (`#12`) | `tests/mocks/*`, `tests/*.test.js`, `.github/workflows/ci.yml` |

---

## Documentation Inventory

- [`AGENTS.md`](../../AGENTS.md) — Root Anchor & Red-Line Tripwires
- [`CONTEXT.md`](../../CONTEXT.md) — Canonical domain glossary
- [`docs/code-map/CODE_MAP.md`](../code-map/CODE_MAP.md) — File & symbol inventory
- [`docs/specs/DEVELOPER_TRAPS.md`](../specs/DEVELOPER_TRAPS.md) — Platform & architecture traps (`#1`–`#12`)
- [`docs/CHANGELOG.md`](../CHANGELOG.md) — Release & change history
- [`docs/adr/0001-source-owned-starter-kit.md`](../adr/0001-source-owned-starter-kit.md) — Source-owned Starter Kit decision
- [`docs/adr/0002-hybrid-outbound-outbox.md`](../adr/0002-hybrid-outbound-outbox.md) — Hybrid Fast-Path + SQLite Outbox decision
- [`docs/adr/0003-split-kv-sessions-and-lean-handlers.md`](../adr/0003-split-kv-sessions-and-lean-handlers.md) — Split KV sessions & lean handlers decision
