import { BotApiError, CacheError, KvError, TaskError, EndpointError } from './sdk-errors.js';
import { db, resetAllTables, __setDbNowFn } from './sdk-db.js';
import { createKvStore } from './sdk-kv-store.js';

let nowSec = Math.floor(Date.now() / 1000);
const getNowSec = () => nowSec;
__setDbNowFn(getNowSec);

export const cache = createKvStore({ isCache: true, ErrorClass: CacheError, getNowSec });
export const kv = createKvStore({ isCache: false, ErrorClass: KvError, getNowSec });

export const apiCalls = [];
const apiHandlers = new Map();

export const api = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      return async (params) => {
        apiCalls.push({ method: prop, params: structuredClone(params) });
        const handler = apiHandlers.get(prop) ?? apiHandlers.get('*');
        if (handler) {
          return await handler(prop, params);
        }
        return { ok: true, message_id: apiCalls.length };
      };
    },
  }
);

export const deployedTasks = new Set(['drainOutbox', 'sendBroadcast', 'sendReminder']);
export const enqueuedTasks = [];
let runEnqueueCount = 0;

export const tasks = {
  async enqueue(name, input = {}, options) {
    if (typeof name !== 'string' || !name) throw new TypeError('Task name required');
    if (!deployedTasks.has(name)) {
      throw new TaskError('TASK_NOT_FOUND', `Task '${name}' not deployed`);
    }
    if (options?.delay !== undefined && options?.at !== undefined) {
      throw new TypeError('Specify either delay or at, not both');
    }
    if (options?.at !== undefined) {
      const ts = options.at instanceof Date ? Math.floor(options.at.getTime() / 1000) : options.at;
      if (typeof ts === 'number' && ts > 1e11) {
        throw new TaskError('AT_MILLISECONDS', 'at must be unix seconds, not milliseconds');
      }
    }
    if (options?.delay !== undefined && options.delay > 86400) {
      throw new TaskError('LIMIT_EXCEEDED', 'delay exceeds 24 hours');
    }
    if (runEnqueueCount >= 10) {
      throw new TaskError('LIMIT_EXCEEDED', 'Max 10 enqueues per run');
    }
    runEnqueueCount++;
    enqueuedTasks.push({
      name,
      input: structuredClone(input ?? {}),
      options: options ? structuredClone(options) : undefined,
    });
  },
};

export class InputFile {
  constructor(bytes, filename, mimeTypeOrOpts) {
    this.bytes = bytes;
    this.filename = filename;
    this.type = typeof mimeTypeOrOpts === 'string' ? mimeTypeOrOpts : mimeTypeOrOpts?.type;
  }
}

export async function fetch() {
  throw new Error('Mock sdk/fetch not configured');
}
fetch.body = {
  json: (obj) => JSON.stringify(obj),
  form: (obj) => new URLSearchParams(obj).toString(),
  text: (str) => String(str),
};

export const __mock = {
  setNow(sec) {
    nowSec = Math.floor(sec);
  },
  advanceTime(deltaSec) {
    nowSec += Math.floor(deltaSec);
  },
  getNow() {
    return nowSec;
  },
  onApi(method, fn) {
    apiHandlers.set(method, fn);
  },
  resetRunEnqueues() {
    runEnqueueCount = 0;
  },
  resetAll() {
    nowSec = Math.floor(Date.now() / 1000);
    cache.__reset();
    kv.__reset();
    resetAllTables();
    apiCalls.length = 0;
    apiHandlers.clear();
    enqueuedTasks.length = 0;
    runEnqueueCount = 0;
    deployedTasks.clear();
    deployedTasks.add('drainOutbox');
    deployedTasks.add('sendBroadcast');
    deployedTasks.add('sendReminder');
  },
};

export {
  db,
  BotApiError,
  EndpointError,
  TaskError,
  CacheError,
  KvError,
};
