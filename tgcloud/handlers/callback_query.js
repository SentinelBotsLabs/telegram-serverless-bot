import { handleUpdate } from '../lib/registry.js';

export default async function (query, ctx) {
  await handleUpdate('callback_query', query, ctx);
}
