# Telegram Serverless Starter Kit — Agent Anchor

> **Root Anchor (hard cap ≤ 22 KB).** Read **Step Zero**, **Red-Line Tripwires**, and **Standing Delivery Loop** before editing any file.

---

## Project Identity

| Field | Value |
| :--- | :--- |
| **Product** | `SentinelBotsLabs/telegram-serverless-bot` (live showcase: `@GramServerlessBot`) |
| **Runtime** | Telegram Serverless V8 JavaScript Isolates (`@tgcloud/cli@0.3.0`) |
| **Backend** | `tgcloud/` (pure ES Modules, zero `node_modules`) |
| **Tests** | `tests/*.test.js` (`node:test` + in-memory `tests/mocks/sdk*.js`) |
| **Doc Router** | [`docs/agent/INDEX.md`](docs/agent/INDEX.md) |

---

## ⚠️ MANDATORY STEP ZERO — Read Before Any Task

Use `read_file` with targeted line ranges. Never guess SDK APIs or schema behavior from memory.

| File | Purpose |
| :--- | :--- |
| `AGENTS.md` | This Root Anchor — runtime tripwires, gates, and delivery loop |
| [`docs/agent/INDEX.md`](docs/agent/INDEX.md) | **Task Router** — keywords -> owning docs, ADRs, and code targets |
| [`CONTEXT.md`](CONTEXT.md) | Domain glossary (`Starter Kit`, `Outbox`, `Rate Gate`, `Drainer`, `Feature Module`, `Dialog Session`) |
| [`docs/code-map/CODE_MAP.md`](docs/code-map/CODE_MAP.md) | Exact file & symbol map for `tgcloud/`, `examples/`, and `tests/` |
| [`docs/specs/DEVELOPER_TRAPS.md`](docs/specs/DEVELOPER_TRAPS.md) | Numbered `@tgcloud/cli@0.3.0` & Outbox pitfalls (`Trap #1..#12`) |
| [`docs/CHANGELOG.md`](docs/CHANGELOG.md) | Recent changes (`[Unreleased]` / `[0.1.0]`) |

### Companion Skills
- **`use-telegram-serverless`** & **`telegram-serverless-bot`** (`rijans/agent-skills`, `v1.1.0`) — platform SDK (`sdk/db`, `sdk/kv`, `sdk/cache`, `sdk/tasks`), `tgcloud` CLI, and Bot API patterns.

---

## ⛔ Red-Line Tripwires (`@tgcloud/cli@0.3.0` V8 Isolate Contract)

1. **Zero external runtime deps:** Never import npm packages or Node builtins (`fs`, `path`, `Buffer`, `process.env`, `setTimeout`, `setInterval`) inside `tgcloud/`.
2. **Relative `.js` imports only:** Local imports inside `tgcloud/` must stay inside `tgcloud/` and end with `.js` (e.g., `../schema.js`). Only `sdk` and `sdk/*` (`sdk/db`, `sdk/api`, `sdk/fetch`, `sdk/cache`, `sdk/kv`, `sdk/tasks`) are valid bare specifiers.
3. **Flat entry directories:** `tgcloud/handlers/`, `tgcloud/endpoints/`, and `tgcloud/tasks/` must remain flat (one level). Shared code belongs in `tgcloud/lib/`.
4. **Lean active handlers:** Keep only `handlers/message.js`, `handlers/callback_query.js`, and `handlers/pre_checkout_query.js` active. Do not add unused handler files (each file wakes an isolate for that update type; see [ADR-0003](docs/adr/0003-split-kv-sessions-and-lean-handlers.md)).
5. **No SQLite foreign keys:** `.references()` and `foreignKey()` throw at declaration. Enforce relationships in `tgcloud/lib/`.
6. **Await every `db` terminal:** `.get()`, `.all()`, `.values()`, `.run()`, and `db.$count()` are async.
7. **Outbound Rate Gate & Urgent Acks:** User messages/edits go through `lib/outbound/sender.js` (`send()` / `enqueue()`). Only `ackCallback` and `ackPreCheckout` bypass the Rate Gate.
8. **Session isolation:** Always scope `Dialog Session` keys in `sdk/kv` to `(chatId, userId)` via `lib/core/fsm.js`.
9. **64-byte callback limit:** Always build `callback_data` via `encodeCallback()` in `lib/core/router.js`.
10. **Secrets & live infra gate:** Never read/commit `.tgcloud/` or `TGCLOUD_TOKEN`. Never run `tgcloud push`, `tgcloud migrate`, `tgcloud webhook sync`, or `tgcloud run` without explicit user approval.

---

## Standing Delivery Loop

1. **Challenge & Negotiate First:** Verify premise, reuse existing helpers in `tgcloud/lib/`, and stop to negotiate on contradictions or architectural forks.
2. **Incremental Implementation:** Implement in thin verifiable slices; keep `npm run check` and `npm test` green after every slice.
3. **Review Cycles:** Run `review-bugbot` (plus `review-security` when touching auth, RBAC, sessions, or outbound/payment paths) until **0 findings**.
4. **Docs Sync:** Update `docs/code-map/CODE_MAP.md`, `docs/specs/DEVELOPER_TRAPS.md`, `docs/CHANGELOG.md`, and `README.md` in the same task.
5. **Final Verification:** Re-run `npm run check` and `npm test` after the final edit before claiming completion or committing (`caveman-commit`).

---

## Multi-Username Bot Identity Guardrail

- **Numeric `bot.id` First (Never `bot.username` for Identity):** Telegram bots (including clones) can hold multiple active usernames (`active_usernames`, e.g. Fragment collectibles) that owners may reorder in BotFather at any time, changing `bot.username`. Never branch bot identity on `bot.username` comparison — always use immutable numeric `bot.id` (or the `<bot_id>:<secret>` token prefix). Use `bot.username` strictly for display and `t.me/` links; for `@bot` command/mention matching, keep a single helper backed by opportunistic `getMe()` caching (zero extra polling) that retains prior observed aliases when `active_usernames` is omitted on older Bot API versions.
