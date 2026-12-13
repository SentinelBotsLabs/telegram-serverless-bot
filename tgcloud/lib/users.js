import { db } from 'sdk';
import { and, asc, eq, gt } from 'sdk/db';
import { users } from '../schema.js';
import { BOT_CONFIG, isConfiguredAdmin } from './config.js';

/**
 * Upsert a Telegram user record on interaction and clear `isBlocked` flag.
 * @param {object | undefined | null} from
 * @param {number} chatId
 */
export async function upsertUser(from, chatId) {
  if (!from || !Number.isSafeInteger(from.id) || !Number.isSafeInteger(chatId)) {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  const configuredAdmin = isConfiguredAdmin(from.id);
  const updateSet = {
    chatId,
    username: from.username ?? null,
    firstName: from.first_name ?? null,
    isBlocked: false,
    updatedAt: now,
  };
  if (configuredAdmin) {
    updateSet.role = 'admin';
  }

  const [row] = await db
    .insert(users)
    .values({
      id: from.id,
      chatId,
      username: from.username ?? null,
      firstName: from.first_name ?? null,
      role: configuredAdmin ? 'admin' : 'user',
      isBlocked: false,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: updateSet,
    })
    .returning()
    .run();

  return row ?? null;
}

/**
 * Check server-side admin privileges.
 * When `BOT_CONFIG.adminIds` is populated, it acts as the sole source of truth
 * (so removing an ID immediately revokes access). When `adminIds` is empty,
 * falls back to SQLite `users.role === 'admin'`.
 *
 * @param {number | undefined | null} userId
 * @returns {Promise<boolean>}
 */
export async function isAdmin(userId) {
  if (!Number.isSafeInteger(userId)) return false;
  if (BOT_CONFIG.adminIds.length > 0) {
    return isConfiguredAdmin(userId);
  }

  const row = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .get();

  return row?.role === 'admin';
}

/**
 * Fetch the next page of active (non-blocked) recipient chats after `cursorId`.
 * @param {number} [cursorId=0]
 * @param {number} [limit=25]
 */
export async function getActiveRecipientsPage(cursorId = 0, limit = 25) {
  return await db
    .select({ id: users.id, chatId: users.chatId })
    .from(users)
    .where(and(eq(users.isBlocked, false), gt(users.id, cursorId)))
    .orderBy(asc(users.id))
    .limit(limit)
    .all();
}
