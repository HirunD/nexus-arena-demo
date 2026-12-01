import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "../../firebase";
import { toDate } from "../../config/periods";
import { NAVIGATOR_COLLECTION, NAVIGATOR_MACHINE, toNavigatorSale } from "../../hooks/useNavigatorSales";

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const SOURCE_LABELS = { sessions: "sessions", invoices: "memberships", navigator: "Navigator sales" };

// Live sales data for the owner dashboard.
// Every source starts as null and the dashboard counts as loading until all
// three have answered, so it never shows a half-filled "Rs. 0" while the
// rest is still on its way. A failed listener is reported (with a retry)
// instead of silently leaving zeros on screen.
const useOwnerStats = (enabled, stationNames) => {
  const [sources, setSources] = useState({ sessions: null, invoices: null, navigator: null });
  const [errors, setErrors] = useState({});
  const [attempt, setAttempt] = useState(0);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;
    setErrors({});
    const set = (key) => (value) => setSources((prev) => ({ ...prev, [key]: value }));
    const fail = (key) => (err) => {
      console.error(`Owner dashboard: ${key} listener failed`, err);
      setErrors((prev) => ({ ...prev, [key]: err?.code || "error" }));
    };

    const unsubs = [
      onSnapshot(collection(db, "users"), (snapshot) => {
        const all = [];
        const seen = new Set();
        snapshot.forEach((d) => {
          const list = d.data().sessions;
          if (!Array.isArray(list)) return;
          list.forEach((s) => {
            const date = toDate(s.startTime);
            if (isNaN(date)) return;
            // Same de-dupe as the Admin Panel: a shared session is stored
            // on both players' docs.
            const key = `${s.machine}_${date.getTime()}`;
            if (seen.has(key)) return;
            seen.add(key);
            all.push({ ...s, date, amount: Number(s.amountPaid) || 0, hours: Number(s.duration) || 0 });
          });
        });
        set("sessions")(all);
      }, fail("sessions")),

      onSnapshot(collection(db, "invoices"), (snapshot) => {
        set("invoices")(snapshot.docs
          .map((d) => {
            const data = d.data();
            return { amount: Number(data.amountPaid) || 0, date: toDate(data.timestamp) };
          })
          .filter((x) => !isNaN(x.date)));
      }, fail("invoices")),

      onSnapshot(collection(db, NAVIGATOR_COLLECTION), (snapshot) => {
        set("navigator")(snapshot.docs
          .map((d) => {
            const x = toNavigatorSale(d.data());
            return { ...x, date: toDate(x.startTime), amount: x.amountPaid };
          })
          .filter((x) => !isNaN(x.date)));
      }, fail("navigator")),
    ];

    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => { unsubs.forEach((u) => u()); clearInterval(timer); };
  }, [enabled, attempt]);

  const loading = Object.values(sources).some((v) => v === null) && Object.keys(errors).length === 0;
  const today = dayKey(now);

  // Totals only change when data arrives or the day rolls over, not on
  // every 30s clock tick.
  const stats = useMemo(() => {
    const sessions = sources.sessions || [];
    const invoices = sources.invoices || [];
    const navigator = sources.navigator || [];

    const clock = new Date();
    const startToday = new Date(clock); startToday.setHours(0, 0, 0, 0);
    const weekAgo = new Date(startToday); weekAgo.setDate(weekAgo.getDate() - 6);
    const startMonth = new Date(clock.getFullYear(), clock.getMonth(), 1);
    const dayAgo = clock.getTime() - 24 * 3600000;

    const s = {
      today: 0, cashToday: 0, cardToday: 0, sessionsToday: 0, hoursToday: 0,
      week: 0, month: 0, lifetime: 0, sessionLifetime: 0, lifetimeHours: 0,
      membershipMonth: 0, navigatorLifetime: 0, discountMonth: 0,
      byStation: Object.fromEntries(stationNames.map((m) => [m, 0])),
      offerUse: {},
      recent: [], // last 24h of station sessions, for the live counter
    };

    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(startToday); d.setDate(d.getDate() - i);
      days.push({ key: dayKey(d), label: d.toLocaleDateString([], { day: "numeric", month: "short" }), revenue: 0 });
    }
    const dayIndex = Object.fromEntries(days.map((d, i) => [d.key, i]));
    const add = ({ date, amount }, station) => {
      s.lifetime += amount;
      if (date >= startToday) s.today += amount;
      if (date >= weekAgo) s.week += amount;
      if (date >= startMonth) {
        s.month += amount;
        if (station) s.byStation[station] = (s.byStation[station] || 0) + amount;
      }
      const i = dayIndex[dayKey(date)];
      if (i !== undefined) days[i].revenue += amount;
    };

    sessions.forEach((x) => {
      add(x, x.machine === "Quick Cash" ? "Quick walk-in" : x.machine || "Other");
      s.sessionLifetime += x.amount;
      s.lifetimeHours += x.hours;
      if (x.date >= startToday) {
        s.sessionsToday += 1;
        s.hoursToday += x.hours;
        if (x.method === "CASH") s.cashToday += x.amount;
        if (x.method === "CARD") s.cardToday += x.amount;
      }
      if (x.date >= startMonth) {
        const saved = (Number(x.originalPrice) || 0) - x.amount;
        if (saved > 0) s.discountMonth += saved;
        if (x.offerApplied) {
          const u = s.offerUse[x.offerApplied] || (s.offerUse[x.offerApplied] = { count: 0, given: 0 });
          u.count += 1;
          u.given += Math.max(0, saved);
        }
      }
      if (x.date.getTime() >= dayAgo) s.recent.push(x);
    });

    invoices.forEach((inv) => {
      add(inv);
      if (inv.date >= startMonth) s.membershipMonth += inv.amount;
    });

    // One-off Navigator event-stall takings (no cash/card split recorded).
    navigator.forEach((x) => {
      add(x, NAVIGATOR_MACHINE);
      s.navigatorLifetime += x.amount;
    });

    const stationRows = Object.entries(s.byStation)
      .map(([name, revenue]) => ({ name, revenue }))
      .sort((a, b) => b.revenue - a.revenue);
    const offerRows = Object.entries(s.offerUse)
      .map(([label, u]) => ({ label, ...u }))
      .sort((a, b) => b.count - a.count);

    return { ...s, days, stationRows, offerRows };
    // `today` re-runs this at midnight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sources, today, stationNames.join("|")]);

  const liveNow = useMemo(() => {
    const live = new Set();
    stats.recent.forEach((x) => {
      if (!stationNames.includes(x.machine)) return;
      const end = x.date.getTime() + x.hours * 3600000;
      if (now >= x.date && now.getTime() < end) live.add(x.machine);
    });
    return live.size;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats, now, stationNames.join("|")]);

  const errorText = Object.keys(errors).length
    ? `Couldn't load ${Object.keys(errors).map((k) => SOURCE_LABELS[k]).join(", ")}. Figures below may be incomplete.`
    : "";

  return { stats, liveNow, loading, errorText, retry: () => setAttempt((n) => n + 1) };
};

export default useOwnerStats;
