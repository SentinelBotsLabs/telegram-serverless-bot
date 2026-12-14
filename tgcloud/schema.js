import {
  table,
  integer,
  text,
  boolean,
  json,
  index,
  sql,
} from 'sdk/db';

/**
 * Registered bot users and broadcast recipients.
 * Telegram Serverless runs with PRAGMA foreign_keys = OFF; relationships are
 * enforced in application code without .references() or foreignKey().
 */
export const users = table(
  'users',
  {
    id: integer('id').primaryKey(),
    chatId: integer('chat_id').notNull(),
    username: text('username'),
    firstName: text('first_name'),
    role: text('role').notNull().default('user'),
    isBlocked: boolean('is_blocked').notNull().default(false),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
    updatedAt: integer('updated_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    byBlocked: index('idx_users_blocked').on(t.isBlocked, t.id),
  })
);

/**
 * Durable SQLite Outbox for rate-limited, deferred, and broadcast Bot API deliveries.
 */
export const outbox = table(
  'outbox',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    chatId: integer('chat_id').notNull(),
    method: text('method').notNull().default('sendMessage'),
    payload: json('payload').notNull(),
    priority: integer('priority').notNull().default(5),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    runAfter: integer('run_after').notNull().default(sql`(unixepoch())`),
    expiresAt: integer('expires_at'),
    dedupeKey: text('dedupe_key').unique(),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
    updatedAt: integer('updated_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    dueIdx: index('idx_outbox_due').on(t.status, t.runAfter, t.priority, t.id),
    chatIdx: index('idx_outbox_chat').on(t.chatId, t.status),
  })
);

/**
 * Idempotency log preventing duplicate processing of retried Telegram updates.
 */
export const processedUpdates = table(
  'processed_updates',
  {
    updateId: integer('update_id').primaryKey(),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    createdIdx: index('idx_processed_updates_created').on(t.createdAt),
  })
);

/**
 * Recorded Telegram Stars (`XTR`) one-time and recurring donations.
 */
export const donations = table(
  'donations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').notNull(),
    chatId: integer('chat_id').notNull(),
    amountXtr: integer('amount_xtr').notNull(),
    isRecurring: boolean('is_recurring').notNull().default(false),
    subscriptionExpiration: integer('subscription_expiration'),
    chargeId: text('charge_id').notNull().unique(),
    payload: text('payload').notNull(),
    createdAt: integer('created_at').notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    userIdx: index('idx_donations_user').on(t.userId, t.createdAt),
  })
);
