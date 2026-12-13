# Source-Owned Starter Kit Instead of an Installable Framework

Telegram Serverless V8 isolates only resolve built-in `sdk/*` specifiers and relative `.js` imports inside `tgcloud/` with no runtime `node_modules`. We decided to distribute this project as a forkable, source-owned Starter Kit (`github.com/SentinelBotsLabs/telegram-serverless-bot`) rather than an installable npm framework or bundled TypeScript build pipeline, preserving zero-build `tgcloud push` parity at the cost of manual upstream merges for updates.
