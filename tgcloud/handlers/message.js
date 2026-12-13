import { handleUpdate } from '../lib/registry.js';

export default async function (message, ctx) {
  await handleUpdate('message', message, ctx);
}
