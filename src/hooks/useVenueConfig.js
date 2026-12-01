import { useSyncExternalStore } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { DEFAULT_RATES, DEFAULT_STATIONS, MAX_CAPACITY, STATION_RATE_KEYS, ZERO_OK_RATES } from "../config/stations";
import { normalizeOffer } from "../config/offers";

// Everything the owner controls from /owner, live from Firestore:
//   rates          - venue-wide prices (DEFAULT_RATES shape)
//   stations       - every station, including closed ones, in display order
//   activeStations - stations open for booking
//   offers         - owner offers + the old settings/discount promo, if on
//   loaded         - true once every doc has answered at least once
//   error          - set if a listener failed (e.g. offline, rules)
//
// All screens share one set of listeners: they start with the first
// component that uses the hook and stop when the last one unmounts.
export const RATES_DOC = ["settings", "venueRates"];
export const STATIONS_DOC = ["settings", "stations"];
export const OFFERS_DOC = ["settings", "offers"];
// Pre-offers promo switch: { bool, percentage }. Still honoured so nothing
// changes for customers until the owner turns it off.
export const LEGACY_PROMO_DOC = ["settings", "discount"];

const SOURCES = { rates: RATES_DOC, stations: STATIONS_DOC, offers: OFFERS_DOC, promo: LEGACY_PROMO_DOC };

const normalizeRates = (data = {}) => {
  const out = { ...DEFAULT_RATES };
  Object.keys(DEFAULT_RATES).forEach((k) => {
    if (data[k] === undefined || data[k] === null || data[k] === "") return;
    const v = Number(data[k]);
    if (Number.isFinite(v) && (v > 0 || (v === 0 && ZERO_OK_RATES.includes(k)))) out[k] = v;
  });
  return out;
};

export const normalizeStation = (s = {}) => ({
  name: String(s.name || "").trim(),
  capacity: Math.min(MAX_CAPACITY, Math.max(1, Number(s.capacity) || 1)),
  active: s.active !== false,
  rates: Object.fromEntries(
    STATION_RATE_KEYS.filter((k) => Number(s.rates?.[k]) > 0).map((k) => [k, Number(s.rates[k])]),
  ),
});

const normalizeStations = (data = {}) => {
  const list = Array.isArray(data.list) ? data.list.map(normalizeStation).filter((s) => s.name) : [];
  return list.length ? list : DEFAULT_STATIONS;
};

const legacyPromoOffer = (data = {}) => {
  let pct = Number(data.percentage) || 0;
  if (pct > 0 && pct <= 1) pct *= 100; // stored as a fraction by older code
  if (!data.bool || !(pct > 0)) return null;
  return normalizeOffer({
    id: "legacy-promo",
    label: `${Math.round(pct)}% PROMO OFF`,
    kind: "percent",
    value: Math.round(pct),
    appliesTo: "all",
    audience: "nonMembers",
    legacy: true,
  });
};

const raw = {};
const answered = new Set();
let errorMsg = null;
let unsubs = null;
const subscribers = new Set();

const build = () => {
  const stations = normalizeStations(raw.stations);
  const promo = legacyPromoOffer(raw.promo);
  const offers = (Array.isArray(raw.offers?.list) ? raw.offers.list : []).map(normalizeOffer);
  return {
    rates: normalizeRates(raw.rates),
    stations,
    activeStations: stations.filter((s) => s.active),
    offers: promo ? [...offers, promo] : offers,
    loaded: answered.size === Object.keys(SOURCES).length,
    error: errorMsg,
  };
};

let snapshot = build();
const emit = () => {
  snapshot = build();
  subscribers.forEach((fn) => fn());
};

const start = () => {
  errorMsg = null;
  unsubs = Object.entries(SOURCES).map(([key, path]) =>
    onSnapshot(
      doc(db, ...path),
      (snap) => {
        raw[key] = snap.exists() ? snap.data() : {};
        answered.add(key);
        emit();
      },
      (err) => {
        console.error(`Venue settings (${key}) failed:`, err);
        errorMsg = "Couldn't load the latest prices — showing the last known values.";
        answered.add(key); // don't hang on "loading"; defaults stay in place
        emit();
      },
    ),
  );
};

const subscribe = (fn) => {
  subscribers.add(fn);
  if (!unsubs) start();
  return () => {
    subscribers.delete(fn);
    if (subscribers.size === 0 && unsubs) {
      unsubs.forEach((u) => u());
      unsubs = null;
    }
  };
};

const getSnapshot = () => snapshot;

const useVenueConfig = () => useSyncExternalStore(subscribe, getSnapshot);

export const findStation = (stations, name) => stations.find((s) => s.name === name);

// --- Writes (owner panel). Each returns the setDoc promise. ---
const stamp = () => ({ updatedAt: serverTimestamp() });

export const saveRates = (rates) =>
  setDoc(doc(db, ...RATES_DOC), { ...normalizeRates(rates), ...stamp() }, { merge: true });

export const saveStations = (stations) =>
  setDoc(doc(db, ...STATIONS_DOC), { list: stations.map(normalizeStation), ...stamp() });

// Firestore rejects undefined values, so every offer is re-normalised.
export const saveOffers = (offers) =>
  setDoc(doc(db, ...OFFERS_DOC), {
    list: offers.filter((o) => !o.legacy).map((o) => {
      const clean = normalizeOffer(o);
      delete clean.legacy;
      return clean;
    }),
    ...stamp(),
  });

export const turnOffLegacyPromo = () => setDoc(doc(db, ...LEGACY_PROMO_DOC), { bool: false }, { merge: true });

export default useVenueConfig;
