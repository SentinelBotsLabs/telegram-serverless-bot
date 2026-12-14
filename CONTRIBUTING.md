# Contributing to `telegram-serverless-bot`

Thank you for contributing to this Starter Kit!

## Getting Started

1. Fork the repository and clone your fork.
2. Install `@tgcloud/cli` (`Node.js >= 20`):
   ```bash
   npm install
   ```
3. Run the offline syntax check and unit test suite:
   ```bash
   npm run check
   npm test
   ```
4. Read [`AGENTS.md`](AGENTS.md), [`CONTEXT.md`](CONTEXT.md), and [`docs/specs/DEVELOPER_TRAPS.md`](docs/specs/DEVELOPER_TRAPS.md) for the domain glossary, V8 isolate constraints, and known platform traps.

## Runtime Rules (`tgcloud/`)

Telegram Serverless executes modules inside isolated V8 sandboxes, **not** Node.js:

1. **Zero external runtime dependencies**: Never import npm packages or Node.js builtins (`fs`, `path`, `Buffer`, `process.env`, `setTimeout`) inside `tgcloud/`.
2. **Relative `.js` imports only**: All local imports inside `tgcloud/` must stay within `tgcloud/` and end with `.js`. Only `sdk` and `sdk/*` (`sdk/db`, `sdk/api`, `sdk/fetch`, `sdk/cache`, `sdk/kv`, `sdk/tasks`) are valid bare specifiers.
3. **Flat entry directories**: `tgcloud/handlers/`, `tgcloud/endpoints/`, and `tgcloud/tasks/` must remain flat (one level only). Shared helpers belong under `tgcloud/lib/`.
4. **No SQLite foreign keys**: Do not use `.references()` or `foreignKey()` in `tgcloud/schema.js`. Enforce relational integrity in application queries.
5. **Async database terminals**: Always `await` `.get()`, `.all()`, `.values()`, `.run()`, or `db.$count()`.
6. **Outbound safety**: Send user messages/edits through `tgcloud/lib/outbound/sender.js` (`send()` / `enqueue()`), escape untrusted HTML with `escapeHtml()`, and encode callback payloads via `encodeCallback()` (<= 64 bytes).

## Adding a Feature Module

1. Create `tgcloud/lib/modules/<name>.js` exporting `register<Name>(router)`.
2. Wire it in `tgcloud/lib/registry.js`.
3. Add or update unit tests in `tests/` using the offline SDK mocks in `tests/mocks/`.
4. Update `docs/CHANGELOG.md` (`[Unreleased]`) and `docs/code-map/CODE_MAP.md` if you added or renamed modules.
5. Verify locally before opening a PR:
   ```bash
   npm run check
   npm test
   ```

## Commit & Release Style

- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
- Releases follow **SemVer** (`v0.1.0`, `v0.2.0`, ...) synced with `package.json` and `docs/CHANGELOG.md`.

## Security

Never commit `.tgcloud/`, `.env*`, or bot tokens. See [`SECURITY.md`](SECURITY.md) to report vulnerabilities privately.
