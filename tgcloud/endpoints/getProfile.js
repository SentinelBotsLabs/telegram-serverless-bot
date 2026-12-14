import { db, EndpointError } from 'sdk';
import { eq } from 'sdk/db';
import { isAdmin } from '../lib/users.js';
import { users } from '../schema.js';

/**
 * Mini App endpoint (`POST /api/getProfile`) returning the authenticated
 * Telegram user's stored Starter Kit profile.
 *
 * @param {object} _input
 * @param {{ initData?: { user?: { id?: number, first_name?: string, username?: string } } }} ctx
 */
export default async function (_input, ctx) {
  const tgUser = ctx?.initData?.user;
  if (!tgUser || !Number.isSafeInteger(tgUser.id) || tgUser.id <= 0) {
    throw new EndpointError('Verified Telegram user required', { code: 'UNAUTHORIZED' });
  }

  const row = await db
    .select({
      id: users.id,
      firstName: users.firstName,
      username: users.username,
      role: users.role,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, tgUser.id))
    .get();

  const admin = await isAdmin(tgUser.id);

  return {
    id: tgUser.id,
    firstName: tgUser.first_name ?? row?.firstName ?? null,
    username: tgUser.username ?? row?.username ?? null,
    role: admin ? 'admin' : (row?.role ?? 'user'),
    registered: Boolean(row),
    createdAt: row?.createdAt ?? null,
  };
}
