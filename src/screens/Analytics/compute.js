// Pure analytics maths for the Analytics page. No React, no Firestore: give it
// the raw documents and a period, get every number the page shows back.
import { getPeriodRange, toDate } from "../../config/periods";
import { OPEN_HOUR, CLOSE_HOUR } from "../../config/hours";

const DAY = 86400000;
const HOUR = 3600000;

export const OPEN_HOURS = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]; // display order
const weekdayIndex = (d) => (d.getDay() + 6) % 7; // Mon = 0

export const hourLabel = (h) => {
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh} ${h < 12 ? "AM" : "PM"}`;
};

const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
const num = (v) => Number(v) || 0;
const midnight = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };

// Every session on every player, de-duplicated the same way as the front desk
// (a shared session can be stored on both players' docs).
export const flattenSessions = (users, navigatorSales = []) => {
  const seen = new Set();
  const out = [];
  users.forEach((u) => {
    (u.sessions || []).forEach((s) => {
      const date = toDate(s.startTime);
      if (isNaN(date)) return;
      const key = `${s.machine}_${date.getTime()}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        ...s,
        date,
        amount: num(s.amountPaid),
        hours: num(s.duration),
        userId: u.id,
        userName: u.fullName || s.players || "Guest",
        isGuest: !u.fullName,
      });
    });
  });
  navigatorSales.forEach((x) => {
    const date = toDate(x.startTime);
    if (!isNaN(date)) out.push({ ...x, date, amount: num(x.amountPaid), hours: num(x.duration), userName: x.players, isGuest: true });
  });
  return out.sort((a, b) => a.date - b.date);
};

export const sessionType = (s) => {
  if (s.isQuickSession) return "Walk-in (15 min)";
  if (s.isNavigator) return "Event stall";
  if (s.isSingleRace) return "Single race";
  if (num(s.numberOfPeople) >= 2) return "Double";
  return "Solo";
};

const methodLabel = (m) => {
  const v = String(m || "").toUpperCase();
  if (v === "CASH") return "Cash";
  if (v === "CARD") return "Card";
  if (v === "BANK_TRANSFER") return "Bank transfer";
  return "Other";
};

// The period actually covered so far (a "this month" range ends now, not at
// the end of time) plus the previous period of the same length.
export const resolvePeriod = (range, custom, now, earliest) => {
  const { start, end } = getPeriodRange(range, custom, now);
  const effStart = range === "lifetime" || range === "all" || (range === "custom" && !(custom.startDate && custom.endDate))
    ? midnight(earliest || now)
    : start;
  const effEnd = new Date(Math.min(end.getTime(), now.getTime()));
  const len = effEnd - effStart;

  // Same window, shifted back: yesterday up to this time, the 7 days before,
  // last month up to the same day, and so on.
  let prev = null;
  if (len > 0 && !(range === "lifetime" || range === "all")) {
    if (range === "month") {
      const ps = new Date(effStart.getFullYear(), effStart.getMonth() - 1, 1);
      prev = { start: ps, end: new Date(Math.min(ps.getTime() + len, effStart.getTime() - 1)) };
    } else {
      const shift = range === "today" ? DAY : range === "week" ? 7 * DAY : range === "last30" ? 30 * DAY : Math.ceil(len / DAY) * DAY;
      prev = { start: new Date(effStart - shift), end: new Date(Math.min(effEnd - shift, effStart - 1)) };
    }
  }
  return { start: effStart, end: effEnd, prev };
};

// Station-hours the venue was open inside [start, end].
const openStationHours = (start, end, stationCount) => {
  let total = 0;
  for (let d = midnight(start); d <= end; d = new Date(d.getTime() + DAY)) {
    const open = new Date(d); open.setHours(OPEN_HOUR, 0, 0, 0);
    const close = new Date(d); close.setHours(CLOSE_HOUR, 0, 0, 0);
    const from = Math.max(open, start);
    const to = Math.min(close, end);
    if (to > from) total += (to - from) / HOUR;
  }
  return total * stationCount;
};

const pctChange = (cur, prev) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);

const inWindow = (d, w) => d >= w.start && d <= w.end;

export const computeAnalytics = ({ users, events, invoices, navigatorSales, stations, range, custom = {}, now = new Date() }) => {
  const players = users.filter((u) => u.fullName);
  const allSessions = flattenSessions(users, navigatorSales);
  const stationNames = stations.map((s) => s.name);
  const activeStations = stations.filter((s) => s.active !== false);

  const eventRows = events
    .map((e) => ({ ...e, date: toDate(e.eventDate ? `${e.eventDate}T00:00:00` : e.createdAt), amount: num(e.amountPaid) }))
    .filter((e) => !isNaN(e.date));
  const membershipRows = invoices
    .map((i) => ({ ...i, date: toDate(i.timestamp), amount: num(i.amountPaid) }))
    .filter((i) => !isNaN(i.date));

  const earliest = [allSessions[0]?.date, ...eventRows.map((e) => e.date), ...membershipRows.map((m) => m.date)]
    .filter(Boolean)
    .reduce((a, b) => (b < a ? b : a), now);
  const period = resolvePeriod(range, custom, now, earliest);

  const slice = (w) => {
    const sessions = allSessions.filter((s) => inWindow(s.date, w));
    const ev = eventRows.filter((e) => inWindow(e.date, w));
    const mem = membershipRows.filter((m) => inWindow(m.date, w));
    const stationSessions = sessions.filter((s) => stationNames.includes(s.machine));
    const playedHours = sum(stationSessions.filter((s) => !s.isSingleRace), (s) => s.hours);
    const capacity = openStationHours(w.start, w.end, activeStations.length);
    const sessionRevenue = sum(sessions, (s) => s.amount);
    const uniquePlayers = new Set(sessions.filter((s) => !s.isGuest).map((s) => s.userId));
    return {
      sessions, ev, mem, stationSessions,
      revenue: sessionRevenue + sum(ev, (e) => e.amount) + sum(mem, (m) => m.amount),
      sessionRevenue,
      eventRevenue: sum(ev, (e) => e.amount),
      membershipRevenue: sum(mem, (m) => m.amount),
      visits: sessions.length,
      avgSpend: sessions.length ? sessionRevenue / sessions.length : 0,
      uniquePlayers: uniquePlayers.size,
      playedHours,
      utilisation: capacity > 0 ? Math.min(100, (playedHours / capacity) * 100) : 0,
    };
  };

  const cur = slice(period);
  const prev = period.prev ? slice(period.prev) : null;

  const kpis = [
    { key: "revenue", label: "Revenue", value: cur.revenue, prev: prev?.revenue, format: "money" },
    { key: "visits", label: "Sessions", value: cur.visits, prev: prev?.visits, format: "int" },
    { key: "avgSpend", label: "Avg spend / session", value: cur.avgSpend, prev: prev?.avgSpend, format: "money" },
    { key: "uniquePlayers", label: "Players", value: cur.uniquePlayers, prev: prev?.uniquePlayers, format: "int" },
    { key: "playedHours", label: "Hours played", value: cur.playedHours, prev: prev?.playedHours, format: "hours" },
    { key: "utilisation", label: "Station utilisation", value: cur.utilisation, prev: prev?.utilisation, format: "pct", hint: "Share of open station-hours that were booked" },
  ].map((k) => ({ ...k, change: prev ? pctChange(k.value, k.prev) : null }));

  // ---- Revenue trend: hourly for one day, daily up to ~10 weeks, else weekly ----
  const spanDays = (period.end - period.start) / DAY;
  const mode = range === "today" ? "hour" : spanDays > 70 ? "week" : "day";
  const buckets = [];
  if (mode === "hour") {
    OPEN_HOURS.forEach((h) => {
      const s = new Date(period.start); s.setHours(h, 0, 0, 0);
      buckets.push({ start: s, end: new Date(s.getTime() + HOUR - 1), label: hourLabel(h) });
    });
  } else {
    const step = mode === "week" ? 7 * DAY : DAY;
    let s = midnight(period.start);
    if (mode === "week") s = new Date(s.getTime() - weekdayIndex(s) * DAY);
    for (; s <= period.end; s = new Date(s.getTime() + step)) {
      buckets.push({
        start: s,
        end: new Date(s.getTime() + step - 1),
        label: (mode === "week" ? "w/c " : "") + s.toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      });
    }
  }
  const trend = buckets.map((b) => {
    const w = { start: b.start, end: b.end };
    return {
      label: b.label,
      sessions: sum(cur.sessions.filter((s) => inWindow(s.date, w)), (s) => s.amount),
      memberships: sum(cur.mem.filter((m) => inWindow(m.date, w)), (m) => m.amount),
      events: sum(cur.ev.filter((e) => inWindow(e.date, w)), (e) => e.amount),
      visits: cur.sessions.filter((s) => inWindow(s.date, w)).length,
    };
  }).map((r) => ({ ...r, total: r.sessions + r.memberships + r.events }));

  // ---- Busy-times heatmap (weekday x opening hour), by sessions started ----
  // A pattern needs several weeks of data, so short periods (today, 7 days)
  // use the last 8 weeks instead of reading tea leaves from a single day.
  const HEAT_MIN_DAYS = 28;
  const heatWindow = (period.end - period.start) / DAY >= HEAT_MIN_DAYS
    ? period
    : { start: midnight(new Date(now.getTime() - 55 * DAY)), end: now };
  const heatLabel = heatWindow === period ? "In this period" : "Last 8 weeks";
  const heatSessions = allSessions.filter((s) => stationNames.includes(s.machine) && inWindow(s.date, heatWindow));
  const heat = WEEKDAYS.map(() => OPEN_HOURS.map(() => ({ visits: 0, revenue: 0 })));
  heatSessions.forEach((s) => {
    const h = s.date.getHours();
    const hi = OPEN_HOURS.indexOf(h);
    if (hi === -1) return;
    const cell = heat[weekdayIndex(s.date)][hi];
    cell.visits += 1;
    cell.revenue += s.amount;
  });
  // How many of each weekday the period contains, to show a per-day average.
  const weekdayCount = WEEKDAYS.map(() => 0);
  for (let d = midnight(heatWindow.start); d <= heatWindow.end; d = new Date(d.getTime() + DAY)) weekdayCount[weekdayIndex(d)] += 1;
  const heatmap = heat.map((row, di) => row.map((c, hi) => ({
    day: WEEKDAYS[di],
    hour: OPEN_HOURS[hi],
    visits: c.visits,
    revenue: c.revenue,
    avg: weekdayCount[di] ? c.visits / weekdayCount[di] : 0,
  })));
  const heatMax = Math.max(1, ...heatmap.flat().map((c) => c.visits));

  // ---- Stations ----
  const perStationCapacity = openStationHours(period.start, period.end, 1);
  const stationNamesSeen = [...new Set([...stationNames, ...cur.stationSessions.map((s) => s.machine)])];
  const stationStats = stationNamesSeen.map((name) => {
    const ss = cur.stationSessions.filter((s) => s.machine === name);
    const hours = sum(ss.filter((s) => !s.isSingleRace), (s) => s.hours);
    const revenue = sum(ss, (s) => s.amount);
    const active = stations.find((s) => s.name === name)?.active !== false;
    return {
      name,
      active,
      sessions: ss.length,
      hours,
      revenue,
      perHour: hours > 0 ? revenue / hours : 0,
      utilisation: perStationCapacity > 0 && active ? Math.min(100, (hours / perStationCapacity) * 100) : 0,
    };
  }).sort((a, b) => b.revenue - a.revenue);

  // ---- Mix ----
  const groupMoney = (rows, keyFn) => {
    const m = {};
    rows.forEach((r) => {
      const k = keyFn(r);
      m[k] = m[k] || { label: k, amount: 0, count: 0 };
      m[k].amount += r.amount;
      m[k].count += 1;
    });
    return Object.values(m).sort((a, b) => b.amount - a.amount);
  };
  const paymentMix = groupMoney([...cur.sessions, ...cur.ev, ...cur.mem], (r) => methodLabel(r.method));
  const typeMix = groupMoney(cur.sessions, sessionType);

  // ---- Players ----
  const firstVisit = {};
  const lastVisit = {};
  const lifetime = {};
  allSessions.forEach((s) => {
    if (s.isGuest || !s.userId) return;
    if (!firstVisit[s.userId] || s.date < firstVisit[s.userId]) firstVisit[s.userId] = s.date;
    if (!lastVisit[s.userId] || s.date > lastVisit[s.userId]) lastVisit[s.userId] = s.date;
    lifetime[s.userId] = lifetime[s.userId] || { visits: 0, spend: 0 };
    lifetime[s.userId].visits += 1;
    lifetime[s.userId].spend += s.amount;
  });
  const periodVisits = {};
  cur.sessions.forEach((s) => { if (!s.isGuest && s.userId) periodVisits[s.userId] = (periodVisits[s.userId] || 0) + 1; });
  const periodPlayerIds = Object.keys(periodVisits);
  const firstTimers = periodPlayerIds.filter((id) => firstVisit[id] >= period.start).length;
  const returning = periodPlayerIds.length - firstTimers;
  const repeaters = periodPlayerIds.filter((id) => periodVisits[id] >= 2).length;
  const newSignups = players.filter((u) => inWindow(toDate(u.createdAt), period)).length;
  const memberIds = new Set(players.filter((u) => u.isMember && new Date(u.membershipExpiry) > now).map((u) => u.id));
  const memberSessionRevenue = sum(cur.sessions.filter((s) => s.isMemberSession), (s) => s.amount);

  const playersSummary = {
    active: periodPlayerIds.length,
    firstTimers,
    returning,
    repeatRate: periodPlayerIds.length ? (repeaters / periodPlayerIds.length) * 100 : 0,
    avgVisits: periodPlayerIds.length ? sum(Object.values(periodVisits)) / periodPlayerIds.length : 0,
    newSignups,
    totalPlayers: players.length,
  };

  const membership = {
    active: memberIds.size,
    sold: cur.mem.length,
    soldRevenue: cur.membershipRevenue,
    memberShare: cur.sessionRevenue ? (memberSessionRevenue / cur.sessionRevenue) * 100 : 0,
    expiringSoon: players
      .filter((u) => u.isMember && u.membershipExpiry)
      .map((u) => ({ id: u.id, name: u.fullName, phone: u.phone, expiry: new Date(u.membershipExpiry) }))
      .filter((m) => m.expiry > now && m.expiry - now <= 7 * DAY)
      .sort((a, b) => a.expiry - b.expiry),
  };

  // Regulars who've gone quiet: 4+ lifetime visits, last seen 14-90 days ago.
  const atRisk = players
    .filter((u) => lifetime[u.id]?.visits >= 4 && lastVisit[u.id])
    .map((u) => ({
      id: u.id,
      name: u.fullName,
      phone: u.phone,
      visits: lifetime[u.id].visits,
      spend: lifetime[u.id].spend,
      lastVisit: lastVisit[u.id],
      daysAway: Math.floor((now - lastVisit[u.id]) / DAY),
    }))
    .filter((p) => p.daysAway >= 14 && p.daysAway <= 90)
    .sort((a, b) => b.spend - a.spend);

  // ---- Top customers in the period ----
  const spenderMap = {};
  cur.sessions.forEach((s) => {
    if (s.isGuest || !s.userId) return;
    const r = (spenderMap[s.userId] = spenderMap[s.userId] || { id: s.userId, name: s.userName, visits: 0, spend: 0, hours: 0, isEvent: false });
    r.visits += 1;
    r.spend += s.amount;
    r.hours += s.isSingleRace ? 0 : s.hours;
  });
  cur.mem.forEach((m) => { if (spenderMap[m.userId]) spenderMap[m.userId].spend += m.amount; });
  const topCustomers = [
    ...Object.values(spenderMap).map((r) => ({ ...r, isMember: memberIds.has(r.id), lastVisit: lastVisit[r.id] })),
    ...cur.ev.map((e) => ({ id: e.id, name: e.clientName, visits: 1, spend: e.amount, hours: 0, isEvent: true, lastVisit: e.date })),
  ].sort((a, b) => b.spend - a.spend);

  // ---- Plain-English insights ----
  const insights = [];
  const revKpi = kpis[0];
  if (revKpi.change !== null && Math.abs(revKpi.change) >= 1) {
    insights.push({
      tone: revKpi.change >= 0 ? "good" : "bad",
      icon: revKpi.change >= 0 ? "arrow-trend-up" : "arrow-trend-down",
      text: `Revenue is ${revKpi.change >= 0 ? "up" : "down"} ${Math.abs(revKpi.change).toFixed(0)}% on the previous period.`,
    });
  }
  const cells = heatmap.flat();
  if (heatSessions.length >= 30) {
    const busiest = cells.reduce((a, b) => (b.visits > a.visits ? b : a));
    insights.push({ tone: "info", icon: "fire", text: `Busiest time is ${busiest.day} ${hourLabel(busiest.hour)}–${hourLabel(busiest.hour + 1)}. Make sure the desk is staffed.` });
    const weekdayCells = cells.filter((c) => ["Mon", "Tue", "Wed", "Thu"].includes(c.day));
    const byHour = OPEN_HOURS.map((h) => ({ h, v: sum(weekdayCells.filter((c) => c.hour === h), (c) => c.visits) }));
    const quiet = [...byHour].sort((a, b) => a.v - b.v).slice(0, 2).map((x) => x.h).sort((a, b) => a - b);
    insights.push({
      tone: "idea",
      icon: "lightbulb",
      text: `Weekdays around ${hourLabel(quiet[0])}${quiet[1] === quiet[0] + 1 ? `–${hourLabel(quiet[1] + 1)}` : ""} are quietest. A happy-hour offer could fill those stations.`,
    });
  }
  const used = stationStats.filter((s) => s.active && s.sessions > 0);
  if (used.length >= 2 && cur.stationSessions.length >= 20) {
    const best = used[0]; // already sorted by revenue
    const low = [...used].sort((a, b) => a.utilisation - b.utilisation)[0];
    const share = cur.sessionRevenue ? (best.revenue / cur.sessionRevenue) * 100 : 0;
    insights.push({
      tone: "info",
      icon: "gamepad",
      text: low.name !== best.name
        ? `${best.name} is your top earner (${share.toFixed(0)}% of session revenue). ${low.name} is booked only ${low.utilisation.toFixed(0)}% of open hours. Try an offer on it.`
        : `${best.name} brings in ${share.toFixed(0)}% of session revenue.`,
    });
  }
  if (atRisk.length) {
    insights.push({ tone: "warn", icon: "user-clock", text: `${atRisk.length} regular${atRisk.length > 1 ? "s haven't" : " hasn't"} been back in 2+ weeks. A quick WhatsApp could bring them back.` });
  }
  if (membership.expiringSoon.length) {
    insights.push({ tone: "warn", icon: "crown", text: `${membership.expiringSoon.length} membership${membership.expiringSoon.length > 1 ? "s expire" : " expires"} in the next 7 days. Remind them to renew.` });
  }

  return { period, kpis, trend, trendMode: mode, heatmap, heatMax, heatLabel, stationStats, paymentMix, typeMix, playersSummary, membership, atRisk, topCustomers, insights, totals: cur };
};
