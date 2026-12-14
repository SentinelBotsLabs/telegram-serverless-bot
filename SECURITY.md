# Security Policy

## Supported Versions

Only the latest tagged release on `main` receives security updates.

| Version | Supported |
| :--- | :--- |
| `0.1.x` | Yes |
| `< 0.1.0` | No |

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities.**

If you discover a security issue (for example: callback spoofing, `sdk/kv` session leakage across users/chats, HTML injection, admin RBAC bypass, or accidental token exposure):

1. Report it privately via **GitHub Security Advisories** (`Security` tab -> `Report a vulnerability`) on [`SentinelBotsLabs/telegram-serverless-bot`](https://github.com/SentinelBotsLabs/telegram-serverless-bot/security/advisories).
2. Include reproduction steps, affected file(s), and potential impact.
3. Expect an initial response within **72 hours**.

## Security Hygiene for Contributors & Deployers

- Never commit `.tgcloud/`, `.env*`, or `TGCLOUD_TOKEN` credentials.
- Never log `TGCLOUD_TOKEN` or Telegram Bot tokens in handlers or tasks (use `scrubToken()` in `tgcloud/lib/core/errors.js`).
- Keep `BOT_CONFIG.adminIds` configured in `tgcloud/lib/config.js` as the source of truth for admin commands.
