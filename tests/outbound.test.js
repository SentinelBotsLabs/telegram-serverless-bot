import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { __mock, apiCalls, BotApiError, cache, db, enqueuedTasks } from 'sdk';
import { eq } from 'sdk/db';
import { outbox, users } from '../tgcloud/schema.js';
import { enqueueDelivery, reclaimStuckSending } from '../tgcloud/lib/outbound/outbox.js';
import { checkAndReserve, markCooldown } from '../tgcloud/lib/outbound/rateGate.js';
import { ackCallback, ackPreCheckout, enqueue, send } from '../tgcloud/lib/outbound/sender.js';
import drainOutbox from '../tgcloud/tasks/drainOutbox.js';

describe('Rate Gate, Hybrid Fast-Path & Durable Outbox', () => {
  beforeEach((t) => {
    __mock.resetAll();
    t.mock.method(Date, 'now', () => __mock.getNow() * 1000);
  });

  it('enforces per-chat (1/s), per-group (20/min), global (25/s), and cooldown limits', async () => {
    const nowSec = 1700000100;
    assert.equal((await checkAndReserve(101, { nowSec })).allowed, true);
    const secondSameChat = await checkAndReserve(101, { nowSec });
    assert.equal(secondSameChat.allowed, false);
    assert.equal(secondSameChat.reason, 'chat');

    // Group limit: 20/min across distinct seconds
    for (let i = 0; i < 20; i++) {
      const res = await checkAndReserve(-100999, { nowSec: nowSec + i });
      assert.equal(res.allowed, true);
    }
    const twentyFirst = await checkAndReserve(-100999, { nowSec: nowSec + 20 });
    assert.equal(twentyFirst.allowed, false);
    assert.equal(twentyFirst.reason, 'group');

    // Cooldown override
    await markCooldown(202, 15, { nowSec });
    const cd = await checkAndReserve(202, { nowSec: nowSec + 5 });
    assert.equal(cd.allowed, false);
    assert.equal(cd.reason, 'cooldown');
    assert.equal(cd.retryAfter, 10);

    // Global 25/s limit in a fresh second
    const globalSec = nowSec + 100;
    for (let i = 1; i <= 25; i++) {
      assert.equal((await checkAndReserve(5000 + i, { nowSec: globalSec })).allowed, true);
    }
    const twentySixth = await checkAndReserve(5026, { nowSec: globalSec });
    assert.equal(twentySixth.allowed, false);
    assert.equal(twentySixth.reason, 'global');

    // Bursting one chat >1/s does NOT burn global quota for other chats
    const burstSec = nowSec + 200;
    assert.equal((await checkAndReserve(9001, { nowSec: burstSec })).allowed, true);
    for (let i = 0; i < 30; i++) {
      assert.equal((await checkAndReserve(9001, { nowSec: burstSec })).reason, 'chat');
    }
    assert.equal((await checkAndReserve(9002, { nowSec: burstSec })).allowed, true);

    // @channel_username strings normalize cleanly for sdk/cache keys
    assert.equal((await checkAndReserve('@my_public_channel', { nowSec: burstSec })).allowed, true);
    assert.equal((await checkAndReserve('@my_public_channel', { nowSec: burstSec })).reason, 'chat');
  });

  it('reclaimStuckSending recovers abandoned sending rows', async () => {
    const baseSec = 1700001200;
    await db
      .insert(outbox)
      .values({
        chatId: 610,
        method: 'sendMessage',
        payload: { chat_id: 610, text: 'stuck' },
        status: 'sending',
        attempts: 1,
        maxAttempts: 5,
        updatedAt: baseSec - 200,
      })
      .run();

    const reclaimed = await reclaimStuckSending(120, baseSec);
    assert.equal(reclaimed, 1);
    const row = await db.select().from(outbox).get();
    assert.equal(row.status, 'pending');
  });

  it('drainOutbox applies exponential backoff on transient 5xx and marks failed at maxAttempts', async () => {
    const baseSec = 1700001000;
    __mock.setNow(baseSec);

    await enqueueDelivery({
      chatId: 901,
      method: 'sendMessage',
      payload: { chat_id: 901, text: 'retry me' },
      maxAttempts: 2,
      nowSec: baseSec,
    });

    __mock.onApi('sendMessage', async () => {
      throw new BotApiError(502, 'Bad Gateway', 'sendMessage');
    });

    const first = await drainOutbox();
    assert.equal(first.deferred, 1);
    assert.equal(first.failed, 0);

    // Advance past 2^1 = 2s backoff -> 2nd attempt hits maxAttempts (2) -> marked failed
    __mock.advanceTime(3);
    const second = await drainOutbox();
    assert.equal(second.failed, 1);

    const row = await db.select().from(outbox).get();
    assert.equal(row.status, 'failed');
    assert.match(row.lastError, /502/);
  });

  it('does not mark user blocked on 400 message is too long', async () => {
    const baseSec = 1700001500;
    __mock.setNow(baseSec);

    await db.insert(users).values({ id: 950, chatId: 950, isBlocked: false }).run();
    await enqueueDelivery({
      chatId: 950,
      method: 'sendMessage',
      payload: { chat_id: 950, text: 'x'.repeat(5000) },
      nowSec: baseSec,
    });

    __mock.onApi('sendMessage', async () => {
      throw new BotApiError(400, 'Bad Request: message is too long', 'sendMessage');
    });

    const res = await drainOutbox();
    assert.equal(res.failed, 1);

    const u950 = await db.select().from(users).where(eq(users.id, 950)).get();
    assert.equal(u950.isBlocked, false);
  });

  it('urgent acks bypass Rate Gate and Outbox', async () => {
    await markCooldown(500, 30);
    await ackCallback('cb_1', { text: 'OK' });
    await ackPreCheckout('pcq_1', true);
    assert.equal(apiCalls.length, 2);
    assert.equal(apiCalls[0].method, 'answerCallbackQuery');
    assert.equal(apiCalls[1].method, 'answerPreCheckoutQuery');
    assert.equal(await db.$count(outbox), 0);
  });

  it('sender fast-paths within budget and falls back to Outbox on 429 retry_after', async () => {
    __mock.setNow(1700000200);

    // 1st message succeeds inline
    const okRes = await send('sendMessage', { chat_id: 777, text: 'first' });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.queued, false);
    assert.equal(apiCalls.length, 1);

    // 2nd message in same second hits local Rate Gate -> queued in SQLite Outbox
    const gatedRes = await send('sendMessage', { chat_id: 777, text: 'second' }, { priority: 2 });
    assert.equal(gatedRes.ok, false);
    assert.equal(gatedRes.queued, true);
    assert.equal(gatedRes.reason, 'chat');
    assert.equal(await db.$count(outbox), 1);
    assert.equal(enqueuedTasks[0].name, 'drainOutbox');

    // Next second: Telegram returns 429 retry_after: 7 -> queued + cooldown recorded
    __mock.advanceTime(1);
    __mock.onApi('sendMessage', async () => {
      throw new BotApiError(429, 'Too Many Requests: retry after 7', 'sendMessage', { retry_after: 7 });
    });

    const res429 = await send('sendMessage', { chat_id: 888, text: 'flooded' });
    assert.equal(res429.queued, true);
    assert.equal(res429.reason, '429');
    assert.equal(res429.retryAfter, 7);
    assert.equal(await db.$count(outbox), 2);
  });

  it('drainOutbox sends in priority order, skips locked runs, handles 403 and 429 retries', async () => {
    const baseSec = 1700000500;
    __mock.setNow(baseSec);

    await db.insert(users).values({ id: 300, chatId: 300, isBlocked: false }).run();

    // Enqueue low priority (10) first, high priority (1) second
    await enqueue('sendMessage', { chat_id: 100, text: 'broadcast' }, { priority: 10, dedupeKey: 'k1', trigger: false });
    await enqueue('sendMessage', { chat_id: 200, text: 'interactive' }, { priority: 1, dedupeKey: 'k2', trigger: false });
    // Duplicate dedupeKey ignored
    const dup = await enqueueDelivery({ chatId: 200, method: 'sendMessage', payload: { chat_id: 200, text: 'dup' }, dedupeKey: 'k2' });
    assert.equal(dup.duplicate, true);
    // Blocked user row
    await enqueue('sendMessage', { chat_id: 300, text: 'blocked' }, { priority: 5, trigger: false });
    // Already expired row
    await enqueueDelivery({
      chatId: 400,
      method: 'sendMessage',
      payload: { chat_id: 400, text: 'stale' },
      expiresAt: baseSec - 10,
      nowSec: baseSec - 20,
    });

    // Lock held -> skipped
    await cache.add('lock:drain_outbox', 1, { ttl: 30 });
    const lockedRes = await drainOutbox();
    assert.deepEqual(lockedRes, { skipped: true, reason: 'lock_held' });
    await cache.delete('lock:drain_outbox');

    // Mock 403 for chat 300, 429 once for chat 100
    let hit100 = 0;
    __mock.onApi('sendMessage', async (_method, params) => {
      if (params.chat_id === 300) {
        throw new BotApiError(403, 'Forbidden: bot was blocked by the user', 'sendMessage');
      }
      if (params.chat_id === 100 && hit100 === 0) {
        hit100++;
        throw new BotApiError(429, 'Too Many Requests: retry after 5', 'sendMessage', { retry_after: 5 });
      }
      return { message_id: 99 };
    });

    const run1 = await drainOutbox();
    // Priority 1 (chat 200) sent first!
    assert.equal(apiCalls[0].params.chat_id, 200);
    assert.equal(run1.sent, 1);
    assert.equal(run1.failed, 1);
    assert.equal(run1.deferred, 1);

    // User 300 marked blocked
    const u300 = await db.select().from(users).where(eq(users.id, 300)).get();
    assert.equal(u300.isBlocked, true);

    // Expired row 400 marked expired
    const rows = await db.select().from(outbox).all();
    const row400 = rows.find((r) => r.chatId === 400);
    assert.equal(row400.status, 'expired');

    // Follow-up drainOutbox task scheduled for chat 100
    assert.equal(enqueuedTasks.at(-1).name, 'drainOutbox');
    assert.equal(enqueuedTasks.at(-1).options.delay, 5);

    // Advance 6 seconds -> chat 100 now succeeds
    __mock.advanceTime(6);
    const run2 = await drainOutbox();
    assert.equal(run2.sent, 1);
  });
});
