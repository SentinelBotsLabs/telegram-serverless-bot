const SPECIFIER_MAP = new Map([
  ['sdk', new URL('./sdk.js', import.meta.url).href],
  ['sdk/db', new URL('./sdk-db.js', import.meta.url).href],
  ['sdk/api', new URL('./sdk-sub-api.js', import.meta.url).href],
  ['sdk/fetch', new URL('./sdk-sub-fetch.js', import.meta.url).href],
  ['sdk/cache', new URL('./sdk-sub-cache.js', import.meta.url).href],
  ['sdk/kv', new URL('./sdk-sub-kv.js', import.meta.url).href],
  ['sdk/tasks', new URL('./sdk-sub-tasks.js', import.meta.url).href],
]);

export async function resolve(specifier, context, nextResolve) {
  const mapped = SPECIFIER_MAP.get(specifier);
  if (mapped) {
    return { url: mapped, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
