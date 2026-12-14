import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { __mock, apiCalls, db, EndpointError, enqueuedTasks } from 'sdk';
import { eq } from 'sdk/db';
import { donations, outbox, users } from '../tgcloud/schema.js';
import getProfile from '../tgcloud/endpoints/getProfile.js';
import handleMessage from '../tgcloud/handlers/message.js';
import handleCallbackQuery from '../tgcloud/handlers/callback_query.js';
import handlePreCheckoutQuery from '../tgcloud/handlers/pre_checkout_query.js';
import sendBroadcast from '../tgcloud/tasks/sendBroadcast.js';
import sendReminder from '../tgcloud/tasks/sendReminder.js';

describe('Handlers, Feature Modules & Broadcast Task', () => {
  beforeEach((t) => {
    __mock.resetAll();
    t.mock.method(Date, 'now', () => __mock.getNow() * 1000);
  });

  it('handles /start with deep link, HTML-escapes user name, and skips duplicate update_id', async () => {
    const msg = {
      message_id: 1,
      chat: { id: 1001, type: 'private' },
      from: { id: 1001, first_name: '<b>Alice</b>', username: 'alice' },
      text: '/start promo_1',
    };

    await handleMessage(msg, { update: { update_id: 555 } });
    assert.equal(apiCalls.length, 1);
    assert.match(apiCalls[0].params.text, /&lt;b&gt;Alice&lt;\/b&gt;/);
    assert.match(apiCalls[0].params.text, /promo_1/);

    const saved = await db.select().from(users).where(eq(users.id, 1001)).get();
    assert.equal(saved.username, 'alice');

    // Duplicate update_id ignored
    await handleMessage(msg, { update: { update_id: 555 } });
    assert.equal(apiCalls.length, 1);
  });

  it('releases update_id on transient failure so Telegram retry succeeds', async () => {
    __mock.onApi('sendMessage', async () => {
      throw new Error('Transient network failure');
    });

    await assert.rejects(
      () =>
        handleMessage(
          { message_id: 1, chat: { id: 1009, type: 'private' }, from: { id: 1009 }, text: '/start' },
          { update: { update_id: 888 } }
        ),
      /Transient network failure/
    );

    __mock.advanceTime(1);
    __mock.onApi('sendMessage', async () => ({ message_id: 2 }));
    await handleMessage(
      { message_id: 1, chat: { id: 1009, type: 'private' }, from: { id: 1009 }, text: '/start' },
      { update: { update_id: 888 } }
    );
    assert.equal(apiCalls.length, 2);
  });

  it('handles /menu and menu:page callback and blocks non-owner clicks in groups', async () => {
    await handleMessage(
      { message_id: 1, chat: { id: -1002, type: 'group' }, from: { id: 1002 }, text: '/menu' },
      { update: { update_id: 556 } }
    );
    assert.equal(apiCalls[0].method, 'sendMessage');

    // Non-owner user 2002 cannot paginate user 1002's menu
    __mock.advanceTime(1);
    await handleCallbackQuery(
      {
        id: 'cb_menu_other',
        from: { id: 2002 },
        data: 'menu:page:1:1002',
        message: { chat: { id: -1002, type: 'group' }, message_id: 10 },
      },
      { update: { update_id: 557 } }
    );
    assert.equal(apiCalls.at(-1).method, 'answerCallbackQuery');
    assert.match(apiCalls.at(-1).params.text, /Only the requester/);

    __mock.advanceTime(1);
    await handleCallbackQuery(
      {
        id: 'cb_menu_1',
        from: { id: 1002 },
        data: 'menu:page:1:1002',
        message: { chat: { id: -1002, type: 'group' }, message_id: 10 },
      },
      { update: { update_id: 558 } }
    );

    const methods = apiCalls.slice(2).map((c) => c.method);
    assert.deepEqual(methods, ['editMessageText', 'answerCallbackQuery']);
    assert.match(apiCalls[2].params.text, /Page 2\/3/);
  });

  it('runs multi-step /feedback Dialog Session in sdk/kv and isolates group users', async () => {
    await handleMessage(
      { message_id: 1, chat: { id: -1001, type: 'group' }, from: { id: 77 }, text: '/feedback' },
      { update: { update_id: 601 } }
    );

    // Another user running /cancel in the same group does NOT cancel user 77's session
    __mock.advanceTime(1);
    await handleMessage(
      { message_id: 2, chat: { id: -1001, type: 'group' }, from: { id: 88 }, text: '/cancel' },
      { update: { update_id: 6011 } }
    );
    assert.match(apiCalls.at(-1).params.text, /Nothing active/);

    await handleCallbackQuery(
      {
        id: 'cb_fb_1',
        from: { id: 77 },
        data: 'fb:topic:bug',
        message: { chat: { id: -1001, type: 'group' }, message_id: 11 },
      },
      { update: { update_id: 602 } }
    );

    __mock.advanceTime(1);
    await handleMessage(
      { message_id: 3, chat: { id: -1001, type: 'group' }, from: { id: 77 }, text: 'Button spinner stuck <test>' },
      { update: { update_id: 603 } }
    );

    // Another user tries to confirm user 77's session -> rejected
    __mock.advanceTime(1);
    await handleCallbackQuery(
      {
        id: 'cb_fb_other',
        from: { id: 88 },
        data: 'fb:confirm',
        message: { chat: { id: -1001, type: 'group' }, message_id: 12 },
      },
      { update: { update_id: 604 } }
    );
    assert.match(apiCalls.at(-1).params.text, /No active feedback session/);

    // Original user confirms
    __mock.advanceTime(1);
    await handleCallbackQuery(
      {
        id: 'cb_fb_confirm',
        from: { id: 77 },
        data: 'fb:confirm',
        message: { chat: { id: -1001, type: 'group' }, message_id: 12 },
      },
      { update: { update_id: 605 } }
    );
    assert.equal(apiCalls.at(-1).params.text, 'Submitted!');
  });

  it('gates /broadcast to admins and paginates non-blocked recipients via sendBroadcast', async () => {
    await db.insert(users).values([
      { id: 1, chatId: 1, role: 'admin', isBlocked: false },
      { id: 2, chatId: 2, role: 'user', isBlocked: false },
      { id: 3, chatId: 3, role: 'user', isBlocked: true },
    ]).run();

    // Non-admin rejected
    await handleMessage(
      { message_id: 1, chat: { id: 2, type: 'private' }, from: { id: 2 }, text: '/broadcast hi' },
      { update: { update_id: 701 } }
    );
    assert.equal(apiCalls.at(-1).params.text, 'Admin access required.');
    assert.equal(enqueuedTasks.length, 0);

    // Admin allowed -> enqueues sendBroadcast
    await handleMessage(
      { message_id: 2, chat: { id: 1, type: 'private' }, from: { id: 1 }, text: '/broadcast Hello all!' },
      { update: { update_id: 702 } }
    );
    assert.equal(enqueuedTasks[0].name, 'sendBroadcast');

    const bcResult = await sendBroadcast(enqueuedTasks[0].input, { task: { name: 'sendBroadcast' } });
    assert.equal(bcResult.enqueued, 2); // user 1 & 2, skipped blocked user 3
    assert.equal(await db.$count(outbox), 2);
  });

  it('schedules /remind via sdk/tasks, enforces bounds & rate limit, and delivers via sendReminder', async () => {
    await handleMessage(
      { message_id: 1, chat: { id: 201, type: 'private' }, from: { id: 201 }, text: '/remind 2 too short' },
      { update: { update_id: 801 } }
    );
    assert.match(apiCalls.at(-1).params.text, /Delay must be between/);
    assert.equal(enqueuedTasks.length, 0);

    __mock.advanceTime(1);
    await handleMessage(
      { message_id: 2, chat: { id: 201, type: 'private' }, from: { id: 201 }, text: '/remind 30 Check <logs>' },
      { update: { update_id: 802 } }
    );
    assert.equal(enqueuedTasks.length, 1);
    assert.equal(enqueuedTasks[0].name, 'sendReminder');
    assert.equal(enqueuedTasks[0].options.delay, 30);
    assert.match(apiCalls.at(-1).params.text, /Check &lt;logs&gt;/);

    // 4th reminder within 60s hits per-user rate limit
    for (let i = 0; i < 3; i++) {
      __mock.advanceTime(1);
      await handleMessage(
        { message_id: 3 + i, chat: { id: 201, type: 'private' }, from: { id: 201 }, text: '/remind 10 ping' },
        { update: { update_id: 803 + i } }
      );
    }
    assert.match(apiCalls.at(-1).params.text, /Rate limit reached/);

    // Task execution delivers HTML-escaped reminder
    __mock.advanceTime(1);
    const taskRes = await sendReminder(enqueuedTasks[0].input);
    assert.deepEqual(taskRes, { delivered: true });
    assert.match(apiCalls.at(-1).params.text, /Reminder:.*Check &lt;logs&gt;/s);
  });

  it('renders /whoami HTML-escaped identity card and reply forward origin', async () => {
    await handleMessage(
      {
        message_id: 10,
        chat: { id: -10055, type: 'supergroup' },
        from: { id: 404, first_name: '<Neo>', username: 'neo_dev', language_code: 'en' },
        text: '/whoami',
        reply_to_message: {
          from: { id: 505, first_name: 'Trinity' },
          forward_origin: { type: 'channel', chat: { id: -10099 } },
        },
      },
      { update: { update_id: 820 } }
    );

    const whoamiCall = apiCalls.at(-1);
    const text = whoamiCall.params.text;
    assert.match(text, /<b>User ID:<\/b> <code>404<\/code>/);
    assert.match(text, /<b>Name:<\/b> &lt;Neo&gt;/);
    assert.match(text, /<b>Username:<\/b> @neo_dev/);
    assert.match(text, /<b>Language:<\/b> <code>en<\/code>/);
    assert.match(text, /<b>Chat Type:<\/b> <code>supergroup<\/code>/);
    assert.match(text, /<b>Chat ID:<\/b> <code>-10055<\/code>/);
    assert.match(text, /Trinity/);
    assert.match(text, /-10099/);
    assert.equal(whoamiCall.params.reply_markup.inline_keyboard[0][0].callback_data, 'home:open:404');

    __mock.advanceTime(2);
    await handleCallbackQuery(
      { id: 'cb-home', from: { id: 404, first_name: 'Neo' }, message: { message_id: 11, chat: { id: -10055, type: 'supergroup' } }, data: 'home:open:404' },
      { update: { update_id: 821 } }
    );
    const homeEdit = apiCalls.find((c) => c.method === 'editMessageText');
    assert.match(homeEdit.params.text, /Hello, Neo!/);
    assert.equal(homeEdit.params.reply_markup.inline_keyboard[1][0].callback_data, 'whoami:open:404');
  });

  it('gates /export to admins and returns paginated JSON export', async () => {
    await db
      .insert(users)
      .values([
        { id: 1, chatId: 1, firstName: 'Admin', role: 'admin', isBlocked: false, createdAt: 100, updatedAt: 100 },
        { id: 2, chatId: 2, firstName: 'Bob', role: 'user', isBlocked: false, createdAt: 101, updatedAt: 101 },
      ])
      .run();

    await handleMessage(
      { message_id: 1, chat: { id: -100, type: 'supergroup' }, from: { id: 1 }, text: '/export' },
      { update: { update_id: 900 } }
    );
    assert.match(apiCalls.at(-1).params.text, /only works in a private chat/);

    await handleMessage(
      { message_id: 1, chat: { id: 2, type: 'private' }, from: { id: 2 }, text: '/export' },
      { update: { update_id: 901 } }
    );
    assert.match(apiCalls.at(-1).params.text, /Admin access required/);

    await handleMessage(
      { message_id: 2, chat: { id: 1, type: 'private' }, from: { id: 1 }, text: '/export' },
      { update: { update_id: 902 } }
    );
    const exportText = apiCalls.at(-1).params.text;
    assert.ok(exportText.length <= 4096);
    assert.match(exportText, /Data Export/);
    assert.match(exportText, /&quot;users&quot;: 2/);
    assert.match(exportText, /&quot;firstName&quot;: &quot;Bob&quot;/);

    __mock.advanceTime(2);
    await handleMessage(
      { message_id: 3, chat: { id: 1, type: 'private' }, from: { id: 1 }, text: '/export 1' },
      { update: { update_id: 903 } }
    );
    const pagedText = apiCalls.at(-1).params.text;
    assert.doesNotMatch(pagedText, /&quot;firstName&quot;: &quot;Admin&quot;/);
    assert.match(pagedText, /&quot;firstName&quot;: &quot;Bob&quot;/);

    __mock.advanceTime(2);
    await handleMessage(
      { message_id: 4, chat: { id: 1, type: 'private' }, from: { id: 1 }, text: '/export abc' },
      { update: { update_id: 904 } }
    );
    assert.match(apiCalls.at(-1).params.text, /Usage: \/export/);
  });

  it('serves Mini App getProfile endpoint and rejects missing initData', async () => {
    await assert.rejects(
      () => getProfile({}, {}),
      (err) => err instanceof EndpointError && err.parameters?.code === 'UNAUTHORIZED'
    );

    const unregistered = await getProfile({}, { initData: { user: { id: 88, first_name: 'New' } } });
    assert.equal(unregistered.id, 88);
    assert.equal(unregistered.registered, false);
    assert.equal(unregistered.role, 'user');

    await db
      .insert(users)
      .values({ id: 77, chatId: 77, firstName: 'Neo', username: 'neo', role: 'user', isBlocked: false, createdAt: 500, updatedAt: 500 })
      .run();

    const profile = await getProfile({}, { initData: { user: { id: 77, first_name: 'Neo', username: 'neo' } } });
    assert.equal(profile.id, 77);
    assert.equal(profile.registered, true);
    assert.equal(profile.role, 'user');
    assert.equal(profile.createdAt, 500);
  });

  it('handles /donate XTR one-time & recurring flows, pre_checkout_query, and successful_payment', async () => {
    __mock.onApi('createInvoiceLink', async (_m, params) => {
      assert.equal(params.currency, 'XTR');
      assert.equal(params.provider_token, '');
      assert.equal(params.subscription_period, 2592000);
      return 'https://t.me/$sub_link_test';
    });

    await handleMessage(
      { message_id: 1, chat: { id: 50, type: 'private' }, from: { id: 50 }, text: '/donate' },
      { update: { update_id: 950 } }
    );
    assert.match(apiCalls.at(-1).params.text, /Telegram Stars \(XTR\)/);

    __mock.advanceTime(2);
    await handleCallbackQuery(
      { id: 'cb-d1', from: { id: 50 }, message: { chat: { id: 50, type: 'private' } }, data: 'donate:tip:50:50' },
      { update: { update_id: 951 } }
    );
    const invCall = apiCalls.find((c) => c.method === 'sendInvoice');
    assert.equal(invCall.params.currency, 'XTR');
    assert.equal(invCall.params.provider_token, '');
    assert.equal(invCall.params.prices[0].amount, 50);

    __mock.advanceTime(2);
    await handleCallbackQuery(
      { id: 'cb-d2', from: { id: 50 }, message: { chat: { id: 50, type: 'private' } }, data: 'donate:sub:50:50' },
      { update: { update_id: 952 } }
    );
    assert.equal(
      apiCalls.at(-1).params.reply_markup.inline_keyboard[0][0].url,
      'https://t.me/$sub_link_test'
    );

    await handlePreCheckoutQuery({
      id: 'pcq-ok',
      from: { id: 50 },
      currency: 'XTR',
      total_amount: 50,
      invoice_payload: 'donate:sub:50:50',
    });
    assert.equal(apiCalls.at(-1).params.ok, true);

    await handlePreCheckoutQuery({
      id: 'pcq-bad',
      from: { id: 50 },
      currency: 'XTR',
      total_amount: 1,
      invoice_payload: 'donate:once:50:50',
    });
    assert.equal(apiCalls.at(-1).params.ok, false);

    __mock.advanceTime(2);
    await handleMessage({ message_id: 10, chat: { id: 50, type: 'private' }, from: { id: 50 }, text: '/feedback' }, { update: { update_id: 9520 } });
    __mock.advanceTime(2);
    await handleMessage(
      {
        message_id: 2,
        chat: { id: 50, type: 'private' },
        from: { id: 50 },
        successful_payment: {
          currency: 'XTR',
          total_amount: 50,
          invoice_payload: 'donate:sub:50:50',
          telegram_payment_charge_id: 'chg_123',
          is_recurring: true,
          subscription_expiration_date: 1799999999,
        },
      },
      { update: { update_id: 953 } }
    );
    assert.match(apiCalls.at(-1).params.text, /chg_123/);
    assert.equal(await db.$count(donations, eq(donations.chargeId, 'chg_123')), 1);

    __mock.advanceTime(2);
    await handleCallbackQuery(
      { id: 'cb-dclose', from: { id: 50 }, message: { message_id: 99, chat: { id: 50, type: 'private' } }, data: 'donate:close:50' },
      { update: { update_id: 954 } }
    );
    const closeEdit = apiCalls.at(-1);
    assert.equal(closeEdit.method, 'editMessageText');
    assert.match(closeEdit.params.text, /Donation menu closed/);
    assert.equal(closeEdit.params.reply_markup.inline_keyboard[0][0].callback_data, 'donate:open:50');
    assert.equal(closeEdit.params.reply_markup.inline_keyboard[0][1].callback_data, 'home:open:50');
  });
});
