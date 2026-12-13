/**
 * Compose an array of async middlewares `(ctx, next) => Promise<void>` into
 * a single pipeline function (Koa / grammY style).
 *
 * @param {Array<(ctx: object, next: () => Promise<void>) => Promise<unknown>>} middlewares
 * @returns {(ctx: object, next?: () => Promise<void>) => Promise<void>}
 */
export function compose(middlewares) {
  if (!Array.isArray(middlewares)) {
    throw new TypeError('compose() expects an array of middleware functions');
  }
  for (const fn of middlewares) {
    if (typeof fn !== 'function') {
      throw new TypeError('compose() middleware must be a function');
    }
  }

  return function runPipeline(ctx, next) {
    let lastIndex = -1;

    async function dispatch(index) {
      if (index <= lastIndex) {
        throw new Error('next() called multiple times in the same middleware');
      }
      lastIndex = index;

      const fn = index < middlewares.length ? middlewares[index] : next;
      if (!fn) return;
      await fn(ctx, () => dispatch(index + 1));
    }

    return dispatch(0);
  };
}
