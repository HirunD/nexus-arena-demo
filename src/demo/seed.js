// Fictional sample data for the demo venue. Every name and phone number here
// is made up. History is generated relative to "now", and topped up on every
// visit, so the dashboards always have recent activity and stations "live now".
import { DEFAULT_RATES, DEFAULT_STATIONS } from "../config/stations";
import { OPEN_HOUR, CLOSE_HOUR } from "../config/hours";
import { PHONE_EMAIL_DOMAIN } from "../utils/authEmail";
import { Timestamp } from "./store";

export const DEMO_CUSTOMER = { phone: "0770000001", password: "demo123", name: "Kavindu Perera" };
export const DEMO_STAFF_PASSWORD = "demo";

const HISTORY_DAYS = 60;
const RACE = "Spa - GT3";

const NAMES = [
  "Kavindu Perera", "Nethmi Fernando", "Ravindu Silva", "Ishara Jayawardena", "Dulan Wickramasinghe",
  "Sachini Gunawardena", "Tharindu Bandara", "Amaya Rajapaksha", "Pasindu Herath", "Oshadi Dissanayake",
  "Chamod Ranasinghe", "Hiruni Senanayake", "Yasith Abeysekara", "Dinithi Karunaratne", "Malith Wijesinghe",
  "Sanduni Weerasinghe", "Kasun Liyanage", "Thilini Samarasinghe", "Lahiru Gamage", "Nadeesha Ekanayake",
  "Arjun Krishnan", "Priya Shanmugam", "Rizwan Hameed", "Fathima Nazeer", "Ashen De Silva",
  "Vihanga Mendis", "Shenal Peiris", "Ruwini Kumari",
];
const SCHOOLS = ["Richmond College", "Mahinda College", "Southlands College", "Sangamitta College", "St. Aloysius' College", null, null];

const rand = (n) => Math.floor(Math.random() * n);
const pick = (arr) => arr[rand(arr.length)];
const chance = (p) => Math.random() < p;
const iso = (d) => new Date(d).toISOString();
const utcDay = (d) => new Date(d).toISOString().split("T")[0];

const priceFor = (station, party, hours, isRace) => {
  if (isRace) return DEFAULT_RATES.singleRace;
  if (hours === 0.5) return party >= 2 ? DEFAULT_RATES.halfHourDouble : DEFAULT_RATES.halfHourSolo;
  return (party >= 2 ? DEFAULT_RATES.hourlyDouble : DEFAULT_RATES.hourlySolo) * hours;
};

const lapStr = (ms) => {
  const m = Math.floor(ms / 60000);
  const s = ((ms % 60000) / 1000).toFixed(3).padStart(6, "0");
  return `${m}:${s}`;
};

// Weighted random pick: items[i] chosen with probability weights[i] / sum.
const pickWeighted = (items, weights) => {
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) { r -= weights[i]; if (r < 0) return items[i]; }
  return items[items.length - 1];
};

// Realistic patterns so the analytics have something to find:
// evenings are busiest on weekdays, afternoons on weekends; the PS5 is the
// most popular station; a few regulars drive most visits; some players have
// lapsed; a handful joined recently.
const WEEKDAY_HOUR_WEIGHTS = [2, 2, 3, 3, 5, 7, 9, 8, 5]; // 12:00 .. 20:00
const WEEKEND_HOUR_WEIGHTS = [5, 6, 8, 8, 8, 9, 9, 7, 4];
const STATION_WEIGHTS = { Simulator: 3, PS5: 4, "PS4 #1": 2.5, "PS4 #2": 1.5 };
const LAPSED = { 3: 24, 7: 19, 10: 30, 13: 17 }; // player index -> stopped visiting N days ago
const RECENT_JOINERS = [20, 21, 22, 23, 24, 25, 26, 27];

const playerIndex = (uid) => (uid === "demo_player_kavindu" ? 0 : Number(String(uid).slice(-2)) || 0);
const playerWeight = (uid) => {
  const i = playerIndex(uid);
  if (i === 0 || i % 4 === 0) return 6;
  if (i % 3 === 0) return 3;
  return 1;
};

const pickStation = () => pickWeighted(DEFAULT_STATIONS, DEFAULT_STATIONS.map((s) => STATION_WEIGHTS[s.name] || 1));

// Hours left before closing, rounded down to the half hour.
const hoursUntilClose = (start) => {
  const close = new Date(start);
  close.setHours(CLOSE_HOUR, 0, 0, 0);
  return Math.floor(((close - start) / 3600000) * 2) / 2;
};

// Station bookings never overlap: one session per station at a time.
const sessionEnd = (s) => new Date(s.startTime).getTime() + (Number(s.duration) || 0) * 3600000;
const clashes = (state, machine, startMs, endMs) =>
  Object.values(state.db.users).some((u) =>
    (u.sessions || []).some((s) => s.machine === machine && new Date(s.startTime).getTime() < endMs && sessionEnd(s) > startMs),
  );

const makeSession = (user, start, { live = false, station = pickStation(), maxHours = 3 } = {}) => {
  const isRace = station.name === "Simulator" && !live && chance(0.35);
  const party = station.capacity > 1 && chance(0.45) ? 2 : 1;
  const wanted = isRace ? 0.1 : live ? pick([1, 1, 2]) : pick([0.5, 1, 1, 1, 2, 2, 3]);
  const hours = isRace ? 0.1 : Math.max(0.5, Math.min(wanted, maxHours));
  let amount = priceFor(station.name, party, hours, isRace);
  const member = user.isMember && new Date(user.membershipExpiry) > start;
  const original = amount;
  if (member && !isRace) amount = Math.round(amount * (1 - DEFAULT_RATES.memberDiscount / 100));
  const friend = party === 2 ? pick(NAMES).split(" ")[0] : null;
  return {
    startTime: iso(start),
    duration: hours,
    amountPaid: amount,
    method: chance(0.62) ? "CASH" : "CARD",
    machine: station.name,
    bestLap: station.name === "Simulator" && chance(0.6) ? lapStr(83000 + rand(9000)) : null,
    players: friend ? `${user.fullName} & ${friend}` : user.fullName,
    numberOfPeople: party,
    bonusApplied: false,
    isSingleRace: isRace,
    isMemberSession: !!member,
    originalPrice: original,
    offerApplied: member && !isRace ? `${DEFAULT_RATES.memberDiscount}% member` : null,
  };
};

// Fill sessions for each open day in [from, to).
const fillHistory = (state, from, to) => {
  const users = Object.values(state.db.users).filter((u) => u.uid && u.uid !== "guest_walkin");
  const guest = state.db.users.guest_walkin;
  const day = new Date(from);
  day.setHours(0, 0, 0, 0);
  const hours = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);
  const nowMs = Date.now();
  while (day < to) {
    const weekend = day.getDay() === 0 || day.getDay() === 6 || day.getDay() === 5;
    const daysAgo = (nowMs - day.getTime()) / 86400000;
    const growth = 1.12 - Math.min(1, daysAgo / HISTORY_DAYS) * 0.4; // ~40% busier now than 2 months ago
    const count = Math.round(((weekend ? 11 : 5) + rand(weekend ? 7 : 5)) * growth);
    for (let i = 0; i < count; i++) {
      const start = new Date(day);
      start.setHours(pickWeighted(hours, weekend ? WEEKEND_HOUR_WEIGHTS : WEEKDAY_HOUR_WEIGHTS), pick([0, 10, 15, 20, 30, 40, 45]), 0, 0);
      if (start < from || start >= to) continue;
      const eligible = users.filter((u) => {
        if (new Date(u.createdAt) > start) return false;
        const lapsedDays = LAPSED[playerIndex(u.uid)];
        return !(lapsedDays && start.getTime() > nowMs - lapsedDays * 86400000);
      });
      if (!eligible.length) continue;
      const maxHours = hoursUntilClose(start);
      if (maxHours < 0.5) continue;
      const u = pickWeighted(eligible, eligible.map((x) => playerWeight(x.uid)));
      // Try a few stations; skip the visit if they're all taken then.
      for (let attempt = 0; attempt < 4; attempt++) {
        const s = makeSession(u, start, { station: pickStation(), maxHours });
        if (!clashes(state, s.machine, start.getTime(), sessionEnd(s))) { u.sessions.push(s); break; }
      }
    }
    // A few 15-minute walk-ins a day
    for (let i = 0; i < rand(4); i++) {
      const start = new Date(day);
      start.setHours(OPEN_HOUR + rand(CLOSE_HOUR - OPEN_HOUR), rand(60), 0, 0);
      if (start < from || start >= to) continue;
      const price = chance(0.5) ? DEFAULT_RATES.quickCash1 : DEFAULT_RATES.quickCash2;
      guest.sessions.push({ startTime: iso(start), duration: 0.25, amountPaid: price, method: "CASH", machine: "Quick Cash", players: "Guest Walk-in", isQuickSession: true });
    }
    day.setDate(day.getDate() + 1);
  }
  users.forEach((u) => {
    u.sessions.sort((a, b) => a.startTime.localeCompare(b.startTime));
    u.totalHours = Math.round(u.sessions.reduce((s, x) => s + (Number(x.duration) || 0), 0) * 10) / 10;
  });
};

export const buildSeed = () => {
  const now = new Date();
  const state = {
    meta: { createdAt: iso(now), filledUntil: iso(now) },
    auth: { accounts: {}, currentUid: null },
    db: {
      users: {},
      invoices: {},
      event_invoices: {},
      reservations: {},
      navigator_sessions: {},
      settings: {
        venueRates: { ...DEFAULT_RATES },
        stations: { list: DEFAULT_STATIONS },
        offers: {
          list: [
            { id: "offer_happyhour", label: "Happy hour", active: true, kind: "percent", value: 20, appliesTo: "time", stations: [], partySize: "any", durations: [], days: [1, 2, 3, 4], startTime: "12:00", endTime: "15:00", startDate: "", endDate: "", audience: "everyone" },
            { id: "offer_weekend3h", label: "Weekend 3 hour package", active: true, kind: "price", value: 900, appliesTo: "time", stations: [], partySize: 1, durations: [3], days: [0, 6], startTime: "", endTime: "", startDate: "", endDate: "", audience: "everyone" },
          ],
        },
        discount: { bool: false, percentage: 0 },
      },
    },
  };

  NAMES.forEach((fullName, i) => {
    const uid = i === 0 ? "demo_player_kavindu" : `demo_player_${String(i).padStart(2, "0")}`;
    const phone = i === 0 ? DEMO_CUSTOMER.phone : `07${pick([1, 2, 5, 6, 7, 8])}555${String(1000 + i * 37).slice(-4)}`;
    const joined = RECENT_JOINERS.includes(i)
      ? new Date(now.getTime() - (1 + (i - 20) * 5 + rand(4)) * 86400000)
      : new Date(now.getTime() - (HISTORY_DAYS + rand(60)) * 86400000);
    const user = {
      uid,
      fullName,
      email: null,
      phone,
      age: String(15 + rand(18)),
      school: pick(SCHOOLS),
      avatar: `${(i % 6) + 1}.png`,
      sessions: [],
      totalHours: 0,
      createdAt: iso(joined),
      rewardClaimed: true,
      bonusMinutes: 0,
    };
    // Members: the demo customer plus a handful of regulars (one lapsed)
    if (i === 0 || i % 5 === 1) {
      const paidDaysAgo = i === 16 ? 45 : rand(25);
      const paid = new Date(Math.max(joined.getTime(), now.getTime() - paidDaysAgo * 86400000));
      const expiry = new Date(paid.getTime() + DEFAULT_RATES.membershipDays * 86400000);
      user.isMember = true;
      user.membershipExpiry = iso(expiry);
      user.membershipType = "Standard 30-Day";
      state.db.invoices[`inv_${uid}`] = {
        userId: uid, userName: fullName, amountPaid: DEFAULT_RATES.membershipFee, type: "Membership",
        method: chance(0.5) ? "Cash" : "Card", expiryDate: iso(expiry), timestamp: Timestamp.fromDate(paid),
      };
    }
    // Sim racers get lap times for the leaderboard
    if (i < 14) {
      user.laps = Array.from({ length: 1 + rand(4) }, () => {
        const ms = 128000 + rand(14000);
        return { raceName: RACE, timeMs: ms, timeStr: lapStr(ms), date: iso(now.getTime() - rand(30) * 86400000) };
      });
    }
    state.db.users[uid] = user;
    state.auth.accounts[`${phone}@${PHONE_EMAIL_DOMAIN}`] = {
      uid, email: `${phone}@${PHONE_EMAIL_DOMAIN}`, password: i === 0 ? DEMO_CUSTOMER.password : "player123", displayName: fullName,
    };
  });

  state.db.users.guest_walkin = { sessions: [] };

  const events = [
    ["Nethmi's 12th Birthday", 8, "11:00 - 15:00", 9500, "CASH", "Cake table + 2 PS5 stations"],
    ["Richmond Gaming Club", 15, "13:00 - 18:00", 14000, "BANK_TRANSFER", "FIFA tournament, 16 players"],
    ["TechNova Team Outing", 23, "14:00 - 19:00", 18000, "CARD", "Company event, invoice to HR"],
    ["Ravindu's Birthday Party", 34, "12:00 - 16:00", 8000, "CASH", null],
    ["Galle Esports Qualifier", 47, "10:00 - 20:00", 25000, "BANK_TRANSFER", "Full venue booking"],
  ];
  events.forEach(([clientName, daysAgo, timeRange, amountPaid, method, notes], i) => {
    const d = new Date(now.getTime() - daysAgo * 86400000);
    state.db.event_invoices[`event_${i + 1}`] = {
      clientName, eventDate: utcDay(d), timeRange, amountPaid, method, notes, createdAt: iso(d.getTime() - 3 * 86400000),
    };
  });

  fillHistory(state, new Date(now.getTime() - HISTORY_DAYS * 86400000), now);
  return state;
};

// Runs on every visit: back-fills days since the last visit, keeps a couple of
// stations busy right now, and makes sure there are upcoming bookings.
export const refreshLiveData = (state) => {
  const now = new Date();
  const users = Object.values(state.db.users).filter((u) => u.uid);

  const filledUntil = new Date(state.meta?.filledUntil || now);
  const gapStart = new Date(Math.max(filledUntil.getTime(), now.getTime() - HISTORY_DAYS * 86400000));
  if (now - gapStart > 3600000) fillHistory(state, gapStart, now);
  state.meta = { ...state.meta, filledUntil: iso(now) };

  const busy = new Set();
  Object.values(state.db.users).forEach((u) =>
    (u.sessions || []).forEach((s) => {
      const start = new Date(s.startTime);
      const end = new Date(start.getTime() + (Number(s.duration) || 0) * 3600000);
      if (now >= start && now < end) busy.add(s.machine);
    }),
  );
  // Only fake "playing now" while the venue is actually open.
  const hourNow = now.getHours() + now.getMinutes() / 60;
  const open = hourNow >= OPEN_HOUR && hourNow < CLOSE_HOUR - 0.25;
  const want = open ? Math.max(0, 2 - busy.size) : 0;
  DEFAULT_STATIONS.filter((s) => !busy.has(s.name)).sort(() => Math.random() - 0.5).slice(0, want).forEach((station) => {
    const u = pick(users.filter((x) => x.uid !== "demo_player_kavindu"));
    const start = new Date(now.getTime() - (5 + rand(35)) * 60000);
    const maxHours = Math.max(0.5, hoursUntilClose(start));
    const s = makeSession(u, start, { live: true, station, maxHours });
    if (clashes(state, s.machine, start.getTime(), sessionEnd(s))) return;
    u.sessions.push(s);
  });

  const today = utcDay(now);
  const upcoming = Object.values(state.db.reservations).filter((r) => r.date >= today);
  if (upcoming.length < 3) {
    const plans = [[0, 3], [0, 5], [1, 1], [1, 4], [2, 2], [3, 6]];
    plans.forEach(([dayOffset, hourOffset], i) => {
      const d = new Date(now.getTime() + dayOffset * 86400000);
      const hour = Math.min(CLOSE_HOUR - 1, Math.max(OPEN_HOUR, (dayOffset === 0 ? now.getHours() : OPEN_HOUR) + hourOffset));
      const u = pick(users);
      const id = `res_${utcDay(d)}_${i}`;
      state.db.reservations[id] = {
        customerName: u.fullName,
        phone: u.phone,
        date: utcDay(d),
        startTime: `${String(hour).padStart(2, "0")}:00`,
        duration: String(pick([1, 1, 2])),
        machine: DEFAULT_STATIONS[i % DEFAULT_STATIONS.length].name,
        userId: u.uid,
        createdAt: iso(now),
        status: "booked",
      };
    });
  }
};
