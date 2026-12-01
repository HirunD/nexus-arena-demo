// Owner-defined offers, stored in Firestore at settings/offers as
// { list: [offer] } and edited on /owner. An offer is a set of conditions
// (all must match) plus a price change. When several offers match - and for
// members, the member discount too - the customer gets the single cheapest
// result; offers never stack.
//
// Empty list / blank field = "no restriction" for that condition.
export const OFFER_KINDS = {
  percent: "% off",
  amount: "Rs off",
  price: "Fixed price",
};

export const APPLIES_TO = {
  time: "Timed sessions",
  race: "Single race",
  all: "Sessions & single race",
};

export const AUDIENCES = {
  everyone: "Everyone",
  nonMembers: "Non-members only",
  members: "Members only",
};

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Durations offered as quick picks in the offer editor; any other number of
// hours can still be typed in.
export const COMMON_DURATIONS = [0.5, 1, 2, 3];

const newId = () => `offer_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const newOffer = (overrides = {}) => ({
  label: "",
  active: true,
  kind: "percent",
  value: 10,
  appliesTo: "time",
  stations: [],
  partySize: "any", // "any" | 1 | 2
  durations: [],
  days: [],
  startTime: "", // "HH:MM", local time
  endTime: "",
  startDate: "", // "YYYY-MM-DD", inclusive
  endDate: "",
  audience: "everyone",
  ...overrides,
  id: overrides.id || newId(),
});

// Starting points for the "New offer" menu on /owner.
export const OFFER_TEMPLATES = [
  { name: "Happy hour", offer: { label: "Happy hour", kind: "percent", value: 20, startTime: "12:00", endTime: "15:00" } },
  { name: "Weekday deal", offer: { label: "Weekday deal", kind: "percent", value: 15, days: [1, 2, 3, 4, 5] } },
  { name: "Weekend special", offer: { label: "Weekend special", kind: "amount", value: 50, days: [0, 6] } },
  { name: "Package price", offer: { label: "3 hour package", kind: "price", value: 900, durations: [3] } },
  { name: "Limited-time sale", offer: { label: "Sale", kind: "percent", value: 10, appliesTo: "all" } },
  { name: "Blank", offer: {} },
];

const asArray = (v) => (Array.isArray(v) ? v : []);

// Firestore data -> a complete offer, whatever shape it was saved in.
export const normalizeOffer = (o = {}) => {
  const base = newOffer();
  const party = o.partySize === 1 || o.partySize === 2 ? o.partySize : Number(o.partySize) || "any";
  return {
    ...base,
    ...o,
    id: o.id || base.id,
    label: String(o.label || ""),
    active: o.active !== false,
    kind: OFFER_KINDS[o.kind] ? o.kind : "percent",
    value: Number(o.value) || 0,
    appliesTo: APPLIES_TO[o.appliesTo] ? o.appliesTo : "time",
    stations: asArray(o.stations).map(String),
    partySize: party === 1 || party === 2 ? party : "any",
    durations: asArray(o.durations).map(Number).filter((h) => h > 0),
    days: asArray(o.days).map(Number).filter((d) => d >= 0 && d <= 6),
    startTime: o.startTime || "",
    endTime: o.endTime || "",
    startDate: o.startDate || "",
    endDate: o.endDate || "",
    audience: AUDIENCES[o.audience] ? o.audience : "everyone",
  };
};

// Local "YYYY-MM-DD" (toISOString would shift to UTC).
export const localDateStr = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

// Is this offer usable for this booking?
// ctx: { station, partySize, hours, isSingleRace, isMember, at (Date),
//        ignoreTime (skip the hour-of-day window, e.g. for a future date) }
export const offerMatches = (offer, ctx) => {
  if (!offer.active || !(offer.value > 0)) return false;
  if (offer.appliesTo === "time" && ctx.isSingleRace) return false;
  if (offer.appliesTo === "race" && !ctx.isSingleRace) return false;
  if (offer.stations.length && !offer.stations.includes(ctx.station)) return false;
  if (offer.partySize !== "any" && offer.partySize !== ctx.partySize) return false;
  if (!ctx.isSingleRace && offer.durations.length && !offer.durations.includes(ctx.hours)) return false;
  if (offer.audience === "members" && !ctx.isMember) return false;
  if (offer.audience === "nonMembers" && ctx.isMember) return false;

  const at = ctx.at || new Date();
  const day = localDateStr(at);
  if (offer.startDate && day < offer.startDate) return false;
  if (offer.endDate && day > offer.endDate) return false;
  if (offer.days.length && !offer.days.includes(at.getDay())) return false;

  if (!ctx.ignoreTime && (offer.startTime || offer.endTime)) {
    const now = at.getHours() * 60 + at.getMinutes();
    const from = offer.startTime ? toMinutes(offer.startTime) : 0;
    const to = offer.endTime ? toMinutes(offer.endTime) : 24 * 60;
    // to < from means the window runs past midnight.
    const inside = from <= to ? now >= from && now < to : now >= from || now < to;
    if (!inside) return false;
  }
  return true;
};

export const applyOffer = (offer, base) => {
  let price = base;
  if (offer.kind === "percent") price = base * (1 - Math.min(offer.value, 100) / 100);
  else if (offer.kind === "amount") price = base - offer.value;
  else if (offer.kind === "price") price = offer.value;
  return Math.max(0, Math.round(price));
};

// The best price for a booking: { base, final, label, offerId, discounted }.
// A fixed-price offer that's dearer than the normal price is ignored.
export const quotePrice = (base, ctx, { offers = [], memberDiscount = 0 } = {}) => {
  let best = { base, final: Math.round(base), label: "", offerId: null };
  const consider = (final, label, offerId = null) => {
    if (final < best.final) best = { base, final, label, offerId };
  };
  if (ctx.isMember && memberDiscount > 0) {
    consider(Math.round(base * (1 - Math.min(memberDiscount, 100) / 100)), `${memberDiscount}% MEMBER OFF`);
  }
  offers.forEach((o) => {
    if (offerMatches(o, ctx)) consider(applyOffer(o, base), o.label || describeValue(o), o.id);
  });
  return { ...best, discounted: best.final < base };
};

// Extra durations (beyond the standard tiles) that some offer makes worth
// showing as their own button, e.g. a "3 hour package".
export const offerDurations = (offers, ctx, standard) => {
  const extra = new Set();
  offers.forEach((o) => o.durations.forEach((h) => {
    if (!standard.includes(h) && offerMatches(o, { ...ctx, hours: h, isSingleRace: false })) extra.add(h);
  }));
  return [...extra].sort((a, b) => a - b);
};

export const describeValue = (o) =>
  o.kind === "percent" ? `${o.value}% off` : o.kind === "amount" ? `Rs. ${o.value} off` : `Rs. ${o.value} flat`;

const formatDays = (days) => {
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join() === "1,2,3,4,5") return "Weekdays";
  if (sorted.join() === "0,6") return "Weekends";
  return sorted.map((d) => DAY_LABELS[d]).join(", ");
};

// One-line plain-English summary, e.g.
// "20% off · PS5 · Solo · 1h · Weekdays · 12:00–15:00 · Non-members only".
export const describeOffer = (o) => {
  const parts = [describeValue(o)];
  if (o.appliesTo !== "time") parts.push(APPLIES_TO[o.appliesTo]);
  parts.push(o.stations.length ? o.stations.join(", ") : "All stations");
  if (o.partySize !== "any") parts.push(o.partySize === 2 ? "Double" : "Solo");
  if (o.durations.length) parts.push(o.durations.map((h) => (h === 0.5 ? "30m" : `${h}h`)).join(" / "));
  if (o.days.length) parts.push(formatDays(o.days));
  if (o.startTime || o.endTime) parts.push(`${o.startTime || "open"}–${o.endTime || "close"}`);
  if (o.startDate || o.endDate) parts.push(`${o.startDate || "now"} → ${o.endDate || "no end"}`);
  if (o.audience !== "everyone") parts.push(AUDIENCES[o.audience]);
  return parts.join(" · ");
};

// "live" | "scheduled" (not yet started) | "expired" | "off"
export const offerStatus = (o, now = new Date()) => {
  if (!o.active) return "off";
  const today = localDateStr(now);
  if (o.endDate && today > o.endDate) return "expired";
  if (o.startDate && today < o.startDate) return "scheduled";
  return "live";
};
