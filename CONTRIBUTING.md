# Contributing to `telegram-serverless-bot`

Thank you for contributing to this Starter Kit!

## Runtime Rules (`tgcloud/`)

Telegram Serverless executes modules inside isolated V8 sandboxes, **not** Node.js:

1. **Zero external runtime dependencies**: Never import npm packages or Node.js builtins (`fs`, `path`, `Buffer`, `process.env`, `setTimeout`) inside `tgcloud/`.
2. **Relative `.js` imports only**: All local imports inside `tgcloud/` must stay within `tgcloud/` and end with `.js`.
3. **Flat entry directories**: `tgcloud/handlers/`, `tgcloud/endpoints/`, and `tgcloud/tasks/` must remain flat (one level only). Shared helpers belong under `tgcloud/lib/`.
4. **No SQLite foreign keys**: Do not use `.references()` or `foreignKey()` in `tgcloud/schema.js`. Enforce relational integrity in application queries.
5. **Async database terminals**: Always `await` `.get()`, `.all()`, `.values()`, `.run()`, or `db.$count()`.

## Adding a Feature Module

1. Create `tgcloud/lib/modules/<name>.js` exporting `register<Name>(router)`.
2. Wire it in `tgcloud/lib/registry.js`.
3. Add or update unit tests in `tests/` using the offline SDK mocks in `tests/mocks/`.
4. Verify locally before opening a PR:
   ```bash
   npm run check
   npm test
   ```
