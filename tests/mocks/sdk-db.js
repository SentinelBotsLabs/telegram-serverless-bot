// In-memory mock for 'sdk/db' DSL + async query builder.
let currentNowFn = () => Math.floor(Date.now() / 1000);

export function __setDbNowFn(fn) {
  currentNowFn = fn;
}

class SqlExpr {
  constructor(strings, values) {
    this.strings = strings;
    this.values = values;
  }
}

export function sql(strings, ...values) {
  return new SqlExpr(strings, values);
}
sql.raw = (text) => new SqlExpr([text], []);

function makeCol(tableObj, jsKey, sqlName, type, opts = {}) {
  const col = {
    __table: tableObj,
    __jsKey: jsKey,
    __sqlName: sqlName || jsKey,
    __type: type,
    __opts: opts,
    __primaryKey: false,
    __autoIncrement: false,
    __unique: false,
    __notNull: false,
    __hasDefault: false,
    __defaultValue: undefined,
    primaryKey(pkOpts = {}) {
      col.__primaryKey = true;
      col.__autoIncrement = Boolean(pkOpts.autoIncrement);
      return col;
    },
    notNull() {
      col.__notNull = true;
      return col;
    },
    unique() {
      col.__unique = true;
      return col;
    },
    default(v) {
      col.__hasDefault = true;
      col.__defaultValue = v;
      return col;
    },
    generatedAlwaysAs() {
      return col;
    },
    constraint() {
      return col;
    },
    deprecated() {
      return col;
    },
    references() {
      throw new Error('Foreign keys (.references()) are not supported on Telegram Serverless');
    },
  };
  return col;
}

// Column factories use chainable builders (below).

export function index(name) {
  return {
    name,
    on: (...cols) => ({ name, cols, where: () => ({ name, cols }) }),
  };
}
export const uniqueIndex = index;
export const unique = index;
export function primaryKey(cfg) {
  return cfg;
}
export function check(name, expr) {
  return { name, expr };
}
export function foreignKey() {
  throw new Error('foreignKey() is not supported on Telegram Serverless');
}

const registeredTables = new Set();

// Table builder resolved via resolveTable below.

// Intercept column builder factories so chained `.primaryKey().notNull()` works cleanly.
function makeBuilderFactory(type, defaultOpts) {
  return function (name, opts) {
    const pending = [];
    const colProxy = {
      __factory: type,
      name,
      opts: { ...defaultOpts, ...opts },
      __apply(tbl, jsKey) {
        const col = makeCol(tbl, jsKey, name, type, { ...defaultOpts, ...opts });
        for (const [m, args] of pending) {
          col[m](...args);
        }
        return col;
      },
    };
    for (const method of [
      'primaryKey',
      'notNull',
      'unique',
      'default',
      'generatedAlwaysAs',
      'constraint',
      'deprecated',
      'references',
    ]) {
      colProxy[method] = (...args) => {
        if (method === 'references') {
          throw new Error('Foreign keys (.references()) are not supported on Telegram Serverless');
        }
        pending.push([method, args]);
        return colProxy;
      };
    }
    return colProxy;
  };
}

// Rebind exported column factories to chainable factories
const _integer = makeBuilderFactory('integer');
const _text = makeBuilderFactory('text');
const _real = makeBuilderFactory('real');
const _numeric = makeBuilderFactory('numeric');
const _blob = makeBuilderFactory('blob');
const _boolean = makeBuilderFactory('integer', { mode: 'boolean' });
const _json = makeBuilderFactory('text', { mode: 'json' });

export {
  _integer as integer,
  _text as text,
  _real as real,
  _real as float,
  _numeric as numeric,
  _blob as blob,
  _boolean as boolean,
  _json as json,
};

// Override table() to call __apply on chainable factories
export function resetAllTables() {
  for (const tbl of registeredTables) {
    tbl.__rows = [];
    tbl.__nextId = 1;
  }
}

function resolveTable(tableName, columnSpecs, extras) {
  const tbl = {
    __tableName: tableName,
    __columns: {},
    __rows: [],
    __nextId: 1,
    strict() { return tbl; },
    withoutRowid() { return tbl; },
    constraint() { return tbl; },
    deprecated() { return tbl; },
  };

  for (const [jsKey, spec] of Object.entries(columnSpecs)) {
    const col = typeof spec?.__apply === 'function' ? spec.__apply(tbl, jsKey) : spec;
    tbl[jsKey] = col;
    tbl.__columns[jsKey] = col;
  }

  if (typeof extras === 'function') {
    extras(tbl);
  }

  registeredTables.add(tbl);
  return tbl;
}

// Replace exported `table` binding with `resolveTable`
export { resolveTable as table };

// Query operators
export const eq = (col, val) => ({ op: 'eq', col, val });
export const ne = (col, val) => ({ op: 'ne', col, val });
export const gt = (col, val) => ({ op: 'gt', col, val });
export const gte = (col, val) => ({ op: 'gte', col, val });
export const lt = (col, val) => ({ op: 'lt', col, val });
export const lte = (col, val) => ({ op: 'lte', col, val });
export const isNull = (col) => ({ op: 'isNull', col });
export const isNotNull = (col) => ({ op: 'isNotNull', col });
export const inArray = (col, arr) => ({ op: 'inArray', col, arr });
export const notInArray = (col, arr) => ({ op: 'notInArray', col, arr });
export const and = (...conds) => ({ op: 'and', conds: conds.filter(Boolean) });
export const or = (...conds) => ({ op: 'or', conds: conds.filter(Boolean) });
export const not = (cond) => ({ op: 'not', cond });
export const asc = (col) => ({ dir: 'asc', col });
export const desc = (col) => ({ dir: 'desc', col });
export const count = () => ({ agg: 'count' });
export const sum = (col) => ({ agg: 'sum', col });
export const avg = (col) => ({ agg: 'avg', col });
export const min = (col) => ({ agg: 'min', col });
export const max = (col) => ({ agg: 'max', col });

function evalCond(row, cond) {
  if (!cond) return true;
  if (cond instanceof SqlExpr) {
    // Handle `sql`${outbox.expiresAt} > ${now}`` used in outbox claimDueBatch
    const textJoined = cond.strings.join('?').trim();
    if (cond.values.length === 2 && cond.values[0]?.__jsKey && textJoined.includes('>')) {
      return row[cond.values[0].__jsKey] > cond.values[1];
    }
    return true;
  }

  const getVal = (v) => (v && v.__jsKey ? row[v.__jsKey] : v);

  switch (cond.op) {
    case 'eq': return row[cond.col.__jsKey] === getVal(cond.val);
    case 'ne': return row[cond.col.__jsKey] !== getVal(cond.val);
    case 'gt': return row[cond.col.__jsKey] > getVal(cond.val);
    case 'gte': return row[cond.col.__jsKey] >= getVal(cond.val);
    case 'lt': return row[cond.col.__jsKey] < getVal(cond.val);
    case 'lte': return row[cond.col.__jsKey] <= getVal(cond.val);
    case 'isNull': return row[cond.col.__jsKey] === null || row[cond.col.__jsKey] === undefined;
    case 'isNotNull': return row[cond.col.__jsKey] !== null && row[cond.col.__jsKey] !== undefined;
    case 'inArray': return cond.arr.includes(row[cond.col.__jsKey]);
    case 'notInArray': return !cond.arr.includes(row[cond.col.__jsKey]);
    case 'and': return cond.conds.every((c) => evalCond(row, c));
    case 'or': return cond.conds.some((c) => evalCond(row, c));
    case 'not': return !evalCond(row, cond.cond);
    default: return true;
  }
}

function evalSetValue(row, val) {
  if (!(val instanceof SqlExpr)) return val;
  const joined = val.strings.join(' ').trim();
  // `CASE WHEN col > 0 THEN col - 1 ELSE 0 END`
  if (joined.includes('CASE WHEN') && val.values[0]?.__jsKey) {
    const cur = row[val.values[0].__jsKey] ?? 0;
    return cur > 0 ? cur - 1 : 0;
  }
  // `col + 1` or `col + N`
  if (val.values[0]?.__jsKey && joined.includes('+')) {
    const cur = row[val.values[0].__jsKey] ?? 0;
    const addend = typeof val.values[1] === 'number' ? val.values[1] : 1;
    return cur + addend;
  }
  return val;
}

function projectRow(row, projection) {
  if (!projection) return structuredClone(row);
  const out = {};
  for (const [alias, colRef] of Object.entries(projection)) {
    out[alias] = colRef?.__jsKey ? row[colRef.__jsKey] : row[alias];
  }
  return structuredClone(out);
}

function applyDefaults(tbl, inputRow) {
  const row = {};
  const now = currentNowFn();

  for (const [jsKey, col] of Object.entries(tbl.__columns)) {
    if (inputRow[jsKey] !== undefined) {
      row[jsKey] = structuredClone(inputRow[jsKey]);
    } else if (col.__autoIncrement) {
      row[jsKey] = tbl.__nextId++;
    } else if (col.__hasDefault) {
      if (col.__defaultValue instanceof SqlExpr) {
        row[jsKey] = now;
      } else {
        row[jsKey] = structuredClone(col.__defaultValue);
      }
    } else {
      row[jsKey] = null;
    }
  }
  return row;
}

function findConflict(tbl, candidateRow, targetCol) {
  const uniqueCols = targetCol
    ? [targetCol]
    : Object.values(tbl.__columns).filter((c) => c.__primaryKey || c.__unique);

  for (const existing of tbl.__rows) {
    for (const col of uniqueCols) {
      const val = candidateRow[col.__jsKey];
      if (val !== null && val !== undefined && existing[col.__jsKey] === val) {
        return existing;
      }
    }
  }
  return null;
}

export const db = {
  select(projection) {
    const state = { tbl: null, conds: [], order: [], limitN: null, offsetN: 0 };
    const builder = {
      from(tbl) { state.tbl = tbl; return builder; },
      where(...conds) { state.conds.push(...conds.filter(Boolean)); return builder; },
      orderBy(...orders) { state.order.push(...orders); return builder; },
      limit(n) { state.limitN = n; return builder; },
      offset(n) { state.offsetN = n; return builder; },
      groupBy() { return builder; },
      having() { return builder; },
      distinct() { return builder; },
      async all() {
        let rows = state.tbl.__rows.filter((r) => state.conds.every((c) => evalCond(r, c)));
        if (state.order.length > 0) {
          rows = [...rows].sort((a, b) => {
            for (const o of state.order) {
              const av = a[o.col.__jsKey];
              const bv = b[o.col.__jsKey];
              if (av === bv) continue;
              const cmp = av < bv ? -1 : 1;
              return o.dir === 'desc' ? -cmp : cmp;
            }
            return 0;
          });
        }
        if (state.offsetN > 0) rows = rows.slice(state.offsetN);
        if (state.limitN !== null) rows = rows.slice(0, state.limitN);
        return rows.map((r) => projectRow(r, projection));
      },
      async get() {
        const rows = await builder.all();
        return rows[0] ?? null;
      },
      async values() {
        const rows = await builder.all();
        return rows.map((r) => Object.values(r));
      },
      then(resolve, reject) {
        return builder.all().then(resolve, reject);
      },
    };
    return builder;
  },

  async $count(tbl, whereCond) {
    return tbl.__rows.filter((r) => evalCond(r, whereCond)).length;
  },

  insert(tbl) {
    const state = { rows: [], conflictMode: null, conflictTarget: null, conflictSet: null, ret: undefined };
    const builder = {
      values(v) {
        state.rows = Array.isArray(v) ? v : [v];
        return builder;
      },
      onConflictDoNothing(opts) {
        state.conflictMode = 'ignore';
        state.conflictTarget = opts?.target ?? null;
        return builder;
      },
      onConflictDoUpdate(opts) {
        state.conflictMode = 'update';
        state.conflictTarget = opts?.target ?? null;
        state.conflictSet = opts?.set ?? {};
        return builder;
      },
      returning(proj) {
        state.ret = proj ?? null;
        return builder;
      },
      async run() {
        const affected = [];
        let lastRowId = 0;

        for (const raw of state.rows) {
          const candidate = applyDefaults(tbl, raw);
          const existing = findConflict(tbl, candidate, state.conflictTarget);

          if (existing) {
            if (state.conflictMode === 'ignore') {
              continue;
            }
            if (state.conflictMode === 'update') {
              for (const [k, v] of Object.entries(state.conflictSet)) {
                existing[k] = evalSetValue(existing, v);
              }
              affected.push(existing);
              continue;
            }
            throw new Error(`UNIQUE constraint failed on ${tbl.__tableName}`);
          }

          tbl.__rows.push(candidate);
          affected.push(candidate);
          if (typeof candidate.id === 'number') lastRowId = candidate.id;
        }

        if (state.ret !== undefined) {
          return affected.map((r) => projectRow(r, state.ret));
        }
        return { rowsAffected: affected.length, lastInsertRowid: lastRowId, rows: [] };
      },
      then(resolve, reject) {
        return builder.run().then(resolve, reject);
      },
    };
    return builder;
  },

  update(tbl) {
    const state = { changes: {}, conds: [], ret: undefined };
    const builder = {
      set(changes) { state.changes = changes; return builder; },
      where(...conds) { state.conds.push(...conds.filter(Boolean)); return builder; },
      returning(proj) { state.ret = proj ?? null; return builder; },
      async run() {
        const affected = [];
        for (const row of tbl.__rows) {
          if (state.conds.every((c) => evalCond(row, c))) {
            for (const [k, v] of Object.entries(state.changes)) {
              row[k] = evalSetValue(row, v);
            }
            affected.push(row);
          }
        }
        if (state.ret !== undefined) {
          return affected.map((r) => projectRow(r, state.ret));
        }
        return { rowsAffected: affected.length, lastInsertRowid: 0, rows: [] };
      },
      then(resolve, reject) {
        return builder.run().then(resolve, reject);
      },
    };
    return builder;
  },

  delete(tbl) {
    const state = { conds: [], ret: undefined };
    const builder = {
      where(...conds) { state.conds.push(...conds.filter(Boolean)); return builder; },
      returning(proj) { state.ret = proj ?? null; return builder; },
      async run() {
        const kept = [];
        const removed = [];
        for (const row of tbl.__rows) {
          if (state.conds.every((c) => evalCond(row, c))) {
            removed.push(row);
          } else {
            kept.push(row);
          }
        }
        tbl.__rows = kept;
        if (state.ret !== undefined) {
          return removed.map((r) => projectRow(r, state.ret));
        }
        return { rowsAffected: removed.length, lastInsertRowid: 0, rows: [] };
      },
      then(resolve, reject) {
        return builder.run().then(resolve, reject);
      },
    };
    return builder;
  },
};
