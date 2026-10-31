const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Only the external Firestore/push boundaries are doubled. Transactions retry
// on changed document/query revisions and stage writes until successful commit.
function serverFlow(seed, { cloud = false, failCommit = false, imports: extraImports = {} } = {}) {
  const records = new Map(Object.entries(structuredClone(seed)));
  const revisions = new Map();
  const notices = [];
  let serial = 0;
  let gate;
  const snapshot = key => {
    const data = structuredClone(records.get(key));
    return { id: key.split('/').at(-1), ref: ref(key), exists: records.has(key), data: () => data };
  };
  const querySnapshot = query => {
    const docs = [...records.keys()].filter(key => key.startsWith(query.name + '/') &&
      key.slice(query.name.length + 1).indexOf('/') < 0 &&
      query.filters.every(([field, value]) => records.get(key)[field] === value)).map(snapshot);
    return { docs, empty: !docs.length, size: docs.length, forEach: fn => docs.forEach(fn) };
  };
  async function read(target) {
    const result = target.name ? querySnapshot(target) : snapshot(target.path);
    if (gate && (target.path === gate.path || target.name === gate.path)) {
      const current = gate; gate = undefined; current.started(); await current.wait;
    }
    return result;
  }
  function query(name, filters = []) {
    return { name, filters, where: (field, _op, value) => query(name, [...filters, [field, value]]), select() { return this; }, limit() { return this; }, get() { return read(this); } };
  }
  function ref(key) {
    return { path: key, id: key.split('/').at(-1), get() { return read(this); },
      update: async data => apply(key, data), set: async data => apply(key, data, true),
      collection: name => collection(key + '/' + name) };
  }
  function collection(name) { return { ...query(name), doc: (id = `new-${++serial}`) => ref(name + '/' + id), add: async data => {
    const target = ref(name + '/new-' + ++serial); await target.set(data); return target;
  } }; }
  function apply(key, data, create = false) {
    const value = create ? {} : structuredClone(records.get(key));
    if (!value) throw new Error('Cannot update missing ' + key);
    for (const [field, next] of Object.entries(data)) {
      const parts = field.split('.');
      let cursor = value;
      for (const part of parts.slice(0, -1)) cursor = cursor[part] ??= {};
      const last = parts.at(-1);
      cursor[last] = next?.__increment !== undefined ? (cursor[last] ?? 0) + next.__increment
        : next?.__arrayUnion ? [...(cursor[last] ?? []), ...next.__arrayUnion] : structuredClone(next);
    }
    records.set(key, value);
    revisions.set(key, (revisions.get(key) ?? 0) + 1);
    const parent = key.slice(0, key.lastIndexOf('/'));
    revisions.set(parent, (revisions.get(parent) ?? 0) + 1);
  }
  const db = { collection, runTransaction: async fn => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const seen = new Map(); const writes = []; let writing = false;
      const value = await fn({
        get: async target => {
          if (writing) throw new Error('Firestore reads must precede writes');
          const key = target.name ?? target.path;
          seen.set(key, revisions.get(key) ?? 0);
          return read(target);
        },
        update: (target, data) => { writing = true; writes.push([target.path, data, false]); },
        set: (target, data) => { writing = true; writes.push([target.path, data, true]); },
        create: (target, data) => { writing = true; writes.push([target.path, data, true]); },
      });
      if ([...seen].some(([key, rev]) => (revisions.get(key) ?? 0) !== rev)) continue;
      if (failCommit) throw new Error('Injected commit failure');
      for (const args of writes) apply(...args);
      return value;
    }
    throw new Error('Transaction retry exhausted');
  } };
  class FnError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const notify = async (...args) => notices.push(args);
  const imports = {
    'firebase-admin/firestore': { FieldValue: {
      serverTimestamp: () => 'server-now', increment: n => ({ __increment: n }), arrayUnion: (...values) => ({ __arrayUnion: values }),
    }, Timestamp: { now: () => 'now', fromDate: date => { if (Number.isNaN(date.getTime())) throw new Error('Invalid date'); return date.toISOString(); } } },
    '@/lib/firebase-admin': { adminDb: db }, '../lib/admin': { db },
    '@/lib/api-fn': { FnError, defineFn: (fn, options) => (ctx, input) => fn(ctx, options.schema.parse(input)) },
    'firebase-functions/v2/https': { HttpsError, onCall: (_options, fn) => fn },
    '@/lib/notifications': { sendPushNotification: notify, notifyAllAdmins: notify },
    '../notifications/send': { sendPushNotification: notify, notifyAllAdmins: notify },
    ...extraImports,
  };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const mod = { exports: {} }; cache.set(file, mod.exports);
    const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText;
    new Function('require', 'module', 'exports', compiled)(name => {
      if (imports[name]) return imports[name];
      if (name.startsWith('@/lib/')) return load(path.resolve(__dirname, '../../lib', name.slice(6) + '.ts'));
      if (name.startsWith('.')) return load(path.resolve(path.dirname(file), name + '.ts'));
      return require(name);
    }, mod, mod.exports);
    return mod.exports;
  }
  function handler(name, folder) {
    const file = cloud ? path.resolve(__dirname, '../../../functions/src', folder, name + '.ts')
      : path.resolve(__dirname, '../../app/api/fn', name, 'route.ts');
    const fn = load(file)[cloud ? name : 'POST'];
    return async (input, uid = 'admin') => cloud ? fn({ auth: { uid }, data: input }) : fn({ uid, role: uid === 'admin' ? 'admin' : 'customer' }, input);
  }
  return { records, notices, handler, module: load, pause(path) {
    let started, release;
    const start = new Promise(resolve => started = resolve);
    const wait = new Promise(resolve => release = resolve);
    gate = { path, started, wait };
    return { started: start, release };
  } };
}
module.exports = { serverFlow };
