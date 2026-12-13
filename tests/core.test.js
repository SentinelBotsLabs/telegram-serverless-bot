import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { __mock, BotApiError } from 'sdk';
import { compose } from '../tgcloud/lib/core/compose.js';
import {
  escapeHtml,
  formatErrorSummary,
  getRetryAfterSeconds,
  isMessageNotModified,
  isPermanentChatError,
} from '../tgcloud/lib/core/errors.js';
import { clearSession, getSession, setSession } from '../tgcloud/lib/core/fsm.js';
import { claimUpdate } from '../tgcloud/lib/core/idempotency.js';
import { createRouter, decodeCallback, encodeCallback, parseCommand } from '../tgcloud/lib/core/router.js';

describe('Core pipeline & helpers', () => {
  beforeEach(() => {
    __mock.resetAll();
  });

  it('compose executes middleware in onion order and prevents double next()', async () => {
    const order = [];
    const fn = compose([
      async (_ctx, next) => {
        order.push('a1');
        await next();
        order.push('a2');
      },
      async (_ctx, next) => {
        order.push('b1');
        await next();
        order.push('b2');
      },
    ]);

    await fn({});
    assert.deepEqual(order, ['a1', 'b1', 'b2', 'a2']);

    const broken = compose([
      async (_ctx, next) => {
        await next();
        await next();
      },
    ]);
    await assert.rejects(() => broken({}), /next\(\) called multiple times/);
  });

  it('router parses commands, enforces 64-byte callbacks, and prefers commands over session', async () => {
    assert.deepEqual(parseCommand('/Start@MyDemoBot arg1  arg2'), {
      command: '/start',
      name: 'start',
      argsText: 'arg1  arg2',
      args: ['arg1', 'arg2'],
    });
    assert.equal(parseCommand('hello'), null);

    const encoded = encodeCallback('menu', 'page', 2);
    assert.equal(encoded, 'menu:page:2');
    assert.deepEqual(decodeCallback(encoded), ['menu', 'page', '2']);
    assert.throws(() => encodeCallback('x', 'a'.repeat(65)), /1\.\.64 UTF-8 bytes/);
    // Multi-byte UTF-8 check
    assert.throws(() => encodeCallback('😀'.repeat(17)), /1\.\.64 UTF-8 bytes/);

    const hits = [];
    const router = createRouter()
      .command('cancel', async () => hits.push('cmd:cancel'))
      .session('feedback', async () => hits.push('session:feedback'));

    const mw = router.middleware();
    await mw({ type: 'message', message: { text: '/cancel' }, session: { module: 'feedback' } });
    await mw({ type: 'message', message: { text: 'some body' }, session: { module: 'feedback' } });

    assert.deepEqual(hits, ['cmd:cancel', 'session:feedback']);
  });

  it('idempotency claims update_id once and skips duplicates', async () => {
    assert.equal(await claimUpdate(1001), true);
    assert.equal(await claimUpdate(1001), false);
    assert.equal(await claimUpdate(1002), true);
    assert.equal(await claimUpdate(undefined), true);
  });

  it('fsm manages Dialog Sessions per (chatId, userId) in sdk/kv with TTL expiry', async () => {
    __mock.setNow(1700000000);
    await setSession(-100, 42, 'feedback', 'await_topic', { userId: 42 }, 60);
    await setSession(-100, 99, 'feedback', 'await_message', { userId: 99 }, 60);

    const s42 = await getSession(-100, 42);
    const s99 = await getSession(-100, 99);
    assert.equal(s42.step, 'await_topic');
    assert.equal(s99.step, 'await_message');

    __mock.advanceTime(61);
    assert.equal(await getSession(-100, 42), null);

    await setSession(-100, 42, 'feedback', 'await_message', { userId: 42 }, 60);
    assert.equal(await clearSession(-100, 42), true);
    assert.equal(await getSession(-100, 42), null);
  });

  it('errors utilities escape HTML, scrub tokens, and classify BotApiError codes', () => {
    assert.equal(escapeHtml('<a & "b">'), '&lt;a &amp; &quot;b&quot;&gt;');
    assert.equal(
      getRetryAfterSeconds(new BotApiError(429, 'Too Many Requests', 'sendMessage', { retry_after: 12 })),
      12
    );
    assert.equal(
      isMessageNotModified(new BotApiError(400, 'Bad Request: message is not modified', 'editMessageText')),
      true
    );
    assert.equal(isPermanentChatError(new BotApiError(403, 'Forbidden: bot was blocked by the user')), true);
    assert.equal(isPermanentChatError(new BotApiError(400, 'Bad Request: chat not found')), true);
    assert.equal(isPermanentChatError(new BotApiError(400, 'Bad Request: message is too long')), true);
    assert.equal(isPermanentChatError(new BotApiError(500, 'Internal error')), false);
    assert.doesNotMatch(
      formatErrorSummary(new Error('GET https://api.telegram.org/bot12345:AASECRET_TOKEN_XYZ/getMe failed')),
      /AASECRET_TOKEN_XYZ/
    );
  });
});
