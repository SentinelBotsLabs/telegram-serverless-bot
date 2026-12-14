# Developer Traps (`docs/specs/DEVELOPER_TRAPS.md`)

Known Telegram Serverless (`@tgcloud/cli@0.3.0`) and Starter Kit pitfalls.

---

## Platform & Runtime Traps

1. **Trap #1 — No Node.js Builtins or `process.env` at Runtime:**
   Telegram Serverless runs in V8 isolates, not Node.js. Importing `fs`, `path`, `Buffer`, `process.env`, `setTimeout`, or npm packages inside `tgcloud/` fails deployment. Keep runtime config in [`tgcloud/lib/config.js`](../../tgcloud/lib/config.js).
2. **Trap #2 — No SQLite Foreign Keys:**
   `.references()` and `foreignKey()` throw at schema load (`PRAGMA foreign_keys` is off). Model links as plain indexed integer columns in [`tgcloud/schema.js`](../../tgcloud/schema.js).
3. **Trap #3 — 64-Byte UTF-8 `callback_data` Limit:**
   Telegram rejects `callback_data` > 64 UTF-8 bytes with `400 BUTTON_DATA_INVALID`. Always construct payloads via `encodeCallback()` in [`tgcloud/lib/core/router.js`](../../tgcloud/lib/core/router.js).
4. **Trap #4 — Urgent Acks Must Bypass Rate Gate:**
   `answerCallbackQuery` (~30s client spinner) and `answerPreCheckoutQuery` (strict 10s deadline) must never wait in the Outbox. Always use `ackCallback` / `ackPreCheckout` from [`tgcloud/lib/outbound/sender.js`](../../tgcloud/lib/outbound/sender.js).

## Tasks, Schedules & Outbox Traps

5. **Trap #5 — `tasks.enqueue` Uses Unix Seconds, Not `Date.now()`:**
   Passing milliseconds to `{ at }` throws `TaskError` (`AT_MILLISECONDS`). Max schedule horizon is 24h; max enqueues per run is **10**.
6. **Trap #6 — `schedules` Deploy Only on Full `tgcloud push`:**
   Targeted `npx tgcloud push handlers/message` leaves `tgcloud.jsonc` `schedules` untouched. Use full `npx tgcloud push` (no path args) to sync `"schedules"`.
7. **Trap #7 — Rate Gate Check Order & Quota Burn:**
   Checking global/group buckets *before* the 1/s per-chat bucket leaks global capacity when one chat bursts. `rateGate.js` checks narrowest-first (`cooldown` -> `chat` -> `group` -> `global`) and rolls back via `safeDecr` on rejection.
8. **Trap #8 — Batch Pre-Claiming Leaves Stuck `'sending'` Rows:**
   Marking 20 rows `'sending'` upfront strands unattempted rows if an isolate times out mid-batch. `drainOutbox.js` claims one row at a time via `claimRowForSend` and runs `reclaimStuckSending(120)` on startup.
9. **Trap #9 — `400 message is too long` vs. Blocked Users:**
   Treating all `400` permanent errors as "user blocked" excludes active users after one oversized message. Use `isUserBlockedError()` (not `isPermanentChatError()`) before calling `markUserBlocked()`.

## Sessions, Idempotency & Security Traps

10. **Trap #10 — Group Chat Session Hijacking:**
    Keying `sdk/kv` Dialog Sessions solely by `chatId` lets another group member `/cancel` or hijack your wizard. Always key by `(chatId, userId)` and read with `{ consistent: true }`.
11. **Trap #11 — Idempotency Drops Retries on Transient Failures:**
    If `claimUpdate` inserts `update_id` before `next()` and `next()` throws, Telegram's retry is skipped unless `releaseUpdate(updateId)` runs on error.
12. **Trap #12 — `tgcloud run` Executes Against Live Cloud State:**
    `npx tgcloud run` runs local code against the live DB, KV, cache, task queue, and Bot API. Always run `npm run check` and `npm test` (offline mocks) first.

13. **Trap #13 — Stateless CI Runners Require `tgcloud push --force`:**
    `.tgcloud/` is gitignored, so fresh CI runners have no local sync state and `npx tgcloud push` aborts with *"this project has never synced with it"*. Pass `--force` in automated workflows (see [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml)).

## Mini Apps, Endpoints & Formatting Traps

14. **Trap #14 — `escapeHtml()` Expands JSON up to 6× (4096-Char Limit):**
    Checking Telegram's 4096-char `sendMessage` limit *before* `escapeHtml()` breaks on JSON (`"` -> `&quot;`). Always measure/fit against the escaped length (`fitEscapedJson()` in [`tgcloud/lib/modules/exportData.js`](../../tgcloud/lib/modules/exportData.js)) so entities are never split.
15. **Trap #15 — Mini App `Serverless.call` Without `initData` & Same-Origin Host:**
    `Telegram.WebApp.Serverless.call` is defined even in desktop browsers outside Telegram and throws synchronously if `initData` is empty. Guard `wa.initData` + `try/catch`, and host the Mini App via `"static"` (`app<id>.tgcloud.ai`) since `Serverless.call` posts to `/api/<name>` on the same origin.

16. **Trap #16 — Recurring Stars (`XTR`) Require `createInvoiceLink` + `subscription_period: 2592000`:**
    `sendInvoice` only supports one-time payments. Recurring Stars subscriptions require `api.createInvoiceLink` with `currency: 'XTR'`, `provider_token: ''`, **exactly 1** `LabeledPrice` (<= 10,000 Stars), and `subscription_period: 2592000` (30 days; see [`tgcloud/lib/modules/donate.js`](../../tgcloud/lib/modules/donate.js)).