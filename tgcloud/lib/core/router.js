const utf8Encoder = new TextEncoder();

/**
 * Encode compact colon-separated callback_data within Telegram's 64-byte UTF-8 limit.
 * @param {...(string | number)} parts
 * @returns {string}
 */
export function encodeCallback(...parts) {
  const raw = parts.map((p) => String(p)).join(':');
  const byteLength = utf8Encoder.encode(raw).byteLength;
  if (byteLength === 0 || byteLength > 64) {
    throw new Error(`callback_data must be 1..64 UTF-8 bytes (got ${byteLength}): ${raw}`);
  }
  return raw;
}

/**
 * Decode colon-separated callback_data into `[prefix, action, ...args]`.
 * @param {unknown} data
 * @returns {string[]}
 */
export function decodeCallback(data) {
  if (typeof data !== 'string' || data.length === 0) return [];
  return data.split(':');
}

/**
 * Parse a Telegram slash command (supports `/cmd@BotName args`).
 * @param {unknown} text
 * @returns {{ command: string, name: string, argsText: string, args: string[] } | null}
 */
export function parseCommand(text) {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  const match = trimmed.match(/^\/([A-Za-z0-9_]{1,32})(?:@[A-Za-z0-9_]{3,64})?(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const name = match[1].toLowerCase();
  const argsText = (match[2] ?? '').trim();
  const args = argsText ? argsText.split(/\s+/) : [];
  return { command: `/${name}`, name, argsText, args };
}

/**
 * Lightweight command, callback-prefix, and active Dialog Session router.
 */
export function createRouter() {
  const commands = new Map();
  const callbacks = new Map();
  const sessions = new Map();
  let fallbackHandler = null;

  const router = {
    command(name, handler) {
      const normalized = String(name).replace(/^\//, '').toLowerCase();
      commands.set(normalized, handler);
      return router;
    },

    callback(prefix, handler) {
      callbacks.set(String(prefix), handler);
      return router;
    },

    session(moduleName, handler) {
      sessions.set(String(moduleName), handler);
      return router;
    },

    fallback(handler) {
      fallbackHandler = handler;
      return router;
    },

    middleware() {
      return async function routeUpdate(ctx, next) {
        if (ctx.type === 'callback_query') {
          const parts = decodeCallback(ctx.query?.data);
          const [prefix, action, ...rest] = parts;
          const handler = prefix ? callbacks.get(prefix) : undefined;
          if (handler) {
            ctx.callback = { prefix, action: action ?? '', args: rest, raw: ctx.query?.data ?? '' };
            await handler(ctx);
            return;
          }
        }

        if (ctx.type === 'message') {
          const parsed = parseCommand(ctx.message?.text);
          if (parsed) {
            const cmdHandler = commands.get(parsed.name);
            if (cmdHandler) {
              ctx.command = parsed;
              await cmdHandler(ctx);
              return;
            }
          }

          const activeModule = ctx.session?.module;
          if (activeModule && sessions.has(activeModule)) {
            await sessions.get(activeModule)(ctx);
            return;
          }
        }

        if (fallbackHandler) {
          await fallbackHandler(ctx);
          return;
        }

        if (next) await next();
      };
    },
  };

  return router;
}
