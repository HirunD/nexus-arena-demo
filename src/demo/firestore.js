// Drop-in replacement for the parts of "firebase/firestore" the app uses.
// Vite aliases "firebase/firestore" to this file (see vite.config.js).
import { Timestamp, clone, commit, getState, subscribe } from "./store";

export { Timestamp };

const LATENCY = 60; // ms; a touch of delay so loading states look natural

export const getFirestore = () => ({ type: "firestore" });

const joinPath = (parts) => parts.flatMap((p) => String(p).split("/")).filter(Boolean);
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);

const colRef = (segs) => ({ type: "collection", path: segs.join("/"), id: segs[segs.length - 1] });
const docRef = (segs) => ({
  type: "document",
  path: segs.join("/"),
  id: segs[segs.length - 1],
  parent: colRef(segs.slice(0, -1)),
});

export const collection = (parent, ...rest) => {
  const base = parent?.type === "document" ? joinPath([parent.path]) : [];
  return colRef([...base, ...joinPath(rest)]);
};

export const doc = (parent, ...rest) => {
  if (parent?.type === "collection") {
    const id = rest.length ? joinPath(rest) : [newId()];
    return docRef([...joinPath([parent.path]), ...id]);
  }
  const base = parent?.type === "document" ? joinPath([parent.path]) : [];
  return docRef([...base, ...joinPath(rest)]);
};

// ---- storage helpers ----
const table = (colPath, create) => {
  const db = getState().db;
  if (!db[colPath] && create) db[colPath] = {};
  return db[colPath] || {};
};
const readDoc = (ref) => table(ref.parent.path)[ref.id];
const writeDoc = (ref, data) => { table(ref.parent.path, true)[ref.id] = data; };
const removeDoc = (ref) => { delete table(ref.parent.path, true)[ref.id]; };

// ---- sentinels ----
const SENTINEL = "__demoSentinel";
export const serverTimestamp = () => ({ [SENTINEL]: "ts" });
export const arrayUnion = (...items) => ({ [SENTINEL]: "union", items });
export const arrayRemove = (...items) => ({ [SENTINEL]: "remove", items });
export const increment = (n) => ({ [SENTINEL]: "inc", n });
export const deleteField = () => ({ [SENTINEL]: "delete" });

const DELETE = Symbol("delete");
const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Timestamp) && !(v instanceof Date);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const resolve = (prev, value) => {
  if (value && value[SENTINEL]) {
    const s = value[SENTINEL];
    if (s === "ts") return Timestamp.now();
    if (s === "delete") return DELETE;
    if (s === "inc") return (Number(prev) || 0) + value.n;
    const arr = Array.isArray(prev) ? [...prev] : [];
    if (s === "union") { value.items.forEach((it) => { if (!arr.some((x) => same(x, it))) arr.push(clone(it)); }); return arr; }
    if (s === "remove") return arr.filter((x) => !value.items.some((it) => same(x, it)));
  }
  if (value instanceof Date) return Timestamp.fromDate(value);
  if (Array.isArray(value)) return value.map((v) => resolve(undefined, v));
  if (isPlain(value)) {
    const out = {};
    Object.entries(value).forEach(([k, v]) => {
      if (v === undefined) return;
      const r = resolve(undefined, v);
      if (r !== DELETE) out[k] = r;
    });
    return out;
  }
  return value;
};

const deepMerge = (target, patch) => {
  const out = isPlain(target) ? { ...target } : {};
  Object.entries(patch).forEach(([k, v]) => {
    if (v === undefined) return;
    if (isPlain(v) && !v[SENTINEL]) out[k] = deepMerge(out[k], v);
    else {
      const r = resolve(out[k], v);
      if (r === DELETE) delete out[k];
      else out[k] = r;
    }
  });
  return out;
};

const setPath = (obj, path, value) => {
  const keys = path.split(".");
  let cur = obj;
  keys.slice(0, -1).forEach((k) => {
    if (!isPlain(cur[k])) cur[k] = {};
    cur = cur[k];
  });
  const last = keys[keys.length - 1];
  const r = resolve(cur[last], value);
  if (r === DELETE) delete cur[last];
  else cur[last] = r;
};

const notFound = (ref) => Object.assign(new Error(`No document to update: ${ref.path}`), { code: "not-found" });

// ---- raw (synchronous) writes, shared by normal calls and transactions ----
const rawSet = (ref, data, opts) => {
  writeDoc(ref, opts?.merge ? deepMerge(clone(readDoc(ref)) || {}, data) : resolve(undefined, data));
};
const rawUpdate = (ref, data) => {
  const current = readDoc(ref);
  if (!current) throw notFound(ref);
  const next = clone(current);
  Object.entries(data).forEach(([k, v]) => setPath(next, k, v));
  writeDoc(ref, next);
};

const later = (fn) => new Promise((res, rej) => setTimeout(() => { try { res(fn()); } catch (e) { rej(e); } }, LATENCY));

export const setDoc = (ref, data, opts) => later(() => { rawSet(ref, data, opts); commit(); });
export const updateDoc = (ref, data) => later(() => { rawUpdate(ref, data); commit(); });
export const deleteDoc = (ref) => later(() => { removeDoc(ref); commit(); });
export const addDoc = (col, data) => later(() => {
  const ref = doc(col);
  rawSet(ref, data);
  commit();
  return ref;
});

// ---- snapshots ----
const docSnapshot = (ref) => {
  const data = readDoc(ref);
  return {
    id: ref.id,
    ref,
    exists: () => data !== undefined,
    data: () => clone(data),
    get: (field) => clone(data?.[field]),
  };
};

const querySnapshot = (docs) => ({
  docs,
  size: docs.length,
  empty: docs.length === 0,
  forEach: (fn) => docs.forEach(fn),
});

// ---- queries ----
export const where = (field, op, value) => ({ kind: "where", field, op, value });
export const orderBy = (field, dir = "asc") => ({ kind: "orderBy", field, dir });
export const limit = (n) => ({ kind: "limit", n });
export const query = (ref, ...constraints) => ({ ...ref, type: "query", base: ref, constraints: [...(ref.constraints || []), ...constraints] });

const getField = (data, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), data);
const cmpVal = (v) => (v instanceof Timestamp ? v.toMillis() : v);
const test = (data, { field, op, value }) => {
  const a = cmpVal(getField(data, field));
  const b = cmpVal(value);
  switch (op) {
    case "==": return same(a, b);
    case "!=": return a !== undefined && !same(a, b);
    case "<": return a != null && a < b;
    case "<=": return a != null && a <= b;
    case ">": return a != null && a > b;
    case ">=": return a != null && a >= b;
    case "in": return b.some((x) => same(a, x));
    case "not-in": return a !== undefined && !b.some((x) => same(a, x));
    case "array-contains": return Array.isArray(a) && a.some((x) => same(x, b));
    case "array-contains-any": return Array.isArray(a) && a.some((x) => b.some((y) => same(x, y)));
    default: return false;
  }
};

const runQuery = (q) => {
  const colPath = q.type === "query" ? q.base.path : q.path;
  const rows = Object.entries(table(colPath));
  let ids = rows.map(([id]) => id).sort();
  const constraints = q.constraints || [];
  constraints.filter((c) => c.kind === "where").forEach((c) => {
    ids = ids.filter((id) => test(table(colPath)[id], c));
  });
  constraints.filter((c) => c.kind === "orderBy").reverse().forEach((c) => {
    const dir = c.dir === "desc" ? -1 : 1;
    ids = [...ids].sort((x, y) => {
      const a = cmpVal(getField(table(colPath)[x], c.field));
      const b = cmpVal(getField(table(colPath)[y], c.field));
      if (a === b) return 0;
      if (a === undefined) return 1;
      if (b === undefined) return -1;
      return (a < b ? -1 : 1) * dir;
    });
  });
  const lim = constraints.find((c) => c.kind === "limit");
  if (lim) ids = ids.slice(0, lim.n);
  return querySnapshot(ids.map((id) => docSnapshot(doc(colRef(joinPath([colPath])), id))));
};

export const getDoc = (ref) => later(() => docSnapshot(ref));
export const getDocs = (q) => later(() => runQuery(q));

export const onSnapshot = (target, next, onError) => {
  const read = () => (target.type === "document" ? docSnapshot(target) : runQuery(target));
  const key = (snap) => (snap.docs ? JSON.stringify(snap.docs.map((d) => [d.id, d.data()])) : JSON.stringify([snap.exists(), snap.data()]));
  let last = null;
  let active = true;
  const emit = () => {
    if (!active) return;
    try {
      const snap = read();
      const k = key(snap);
      if (k === last) return;
      last = k;
      next(snap);
    } catch (err) {
      if (onError) onError(err);
      else console.error(err);
    }
  };
  const timer = setTimeout(emit, LATENCY);
  const unsub = subscribe(() => setTimeout(emit, 0));
  return () => { active = false; clearTimeout(timer); unsub(); };
};

// ---- transactions & batches ----
export const runTransaction = (_db, fn) =>
  later(async () => {
    const writes = [];
    const tx = {
      get: async (ref) => docSnapshot(ref),
      set: (ref, data, opts) => { writes.push(() => rawSet(ref, data, opts)); return tx; },
      update: (ref, data) => { writes.push(() => rawUpdate(ref, data)); return tx; },
      delete: (ref) => { writes.push(() => removeDoc(ref)); return tx; },
    };
    const result = await fn(tx);
    writes.forEach((w) => w());
    commit();
    return result;
  }).then((p) => p);

export const writeBatch = () => {
  const writes = [];
  const batch = {
    set: (ref, data, opts) => { writes.push(() => rawSet(ref, data, opts)); return batch; },
    update: (ref, data) => { writes.push(() => rawUpdate(ref, data)); return batch; },
    delete: (ref) => { writes.push(() => removeDoc(ref)); return batch; },
    commit: () => later(() => { writes.forEach((w) => w()); commit(); }),
  };
  return batch;
};
