// Demo backend: a tiny in-browser stand-in for Firestore + Firebase Auth.
// Everything lives in localStorage, so each visitor gets their own private
// sandbox and nothing ever reaches a real database. Open the site in two tabs
// (customer + front desk) and changes sync between them.
import { buildSeed, refreshLiveData } from "./seed";

// Bump the version whenever the seed changes, so returning visitors get fresh data.
const KEY = "nl-demo-db-v3";

export class Timestamp {
  constructor(ms) { this._ms = ms; }
  static now() { return new Timestamp(Date.now()); }
  static fromDate(d) { return new Timestamp(d.getTime()); }
  static fromMillis(ms) { return new Timestamp(ms); }
  get seconds() { return Math.floor(this._ms / 1000); }
  get nanoseconds() { return (this._ms % 1000) * 1e6; }
  toDate() { return new Date(this._ms); }
  toMillis() { return this._ms; }
  toJSON() { return { __ts: this._ms }; }
}

const reviver = (_k, v) => (v && typeof v === "object" && typeof v.__ts === "number" ? new Timestamp(v.__ts) : v);
const serialize = (x) => JSON.stringify(x);
const parse = (s) => JSON.parse(s, reviver);
export const clone = (x) => (x === undefined ? undefined : parse(serialize(x)));

let state = null;
const listeners = new Set();

const load = () => {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return parse(raw);
  } catch { /* fall through to a fresh seed */ }
  return null;
};

const persist = () => {
  try { localStorage.setItem(KEY, serialize(state)); } catch { /* private mode: in-memory only */ }
};

export const getState = () => {
  if (!state) {
    state = load() || buildSeed();
    refreshLiveData(state); // keep "live now" sessions and upcoming bookings current
    persist();
  }
  return state;
};

export const commit = () => {
  persist();
  notify();
};

export const notify = () => listeners.forEach((fn) => fn());
export const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const resetDemo = () => {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  state = null;
  getState();
  notify();
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY || !e.newValue) return;
    try { state = parse(e.newValue); notify(); } catch { /* ignore */ }
  });
}
