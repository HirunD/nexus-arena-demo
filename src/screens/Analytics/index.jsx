import React, { useEffect, useMemo, useState } from "react";
import { db } from "../../firebase";
import { collection, onSnapshot } from "firebase/firestore";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import useNavigatorSales from "../../hooks/useNavigatorSales";
import useVenueConfig from "../../hooks/useVenueConfig";
import { VENUE_NAME } from "../../config/venue";
import { computeAnalytics, hourLabel, OPEN_HOURS, WEEKDAYS } from "./compute";
import "./analytics.css";

// Categorical slots (validated on the #1a1a1a card surface): revenue sources.
const SERIES = [
  { key: "sessions", label: "Sessions", color: "#3987e5" },
  { key: "memberships", label: "Memberships", color: "#d95926" },
  { key: "events", label: "Events", color: "#199e70" },
];
const MIX_COLORS = ["#3987e5", "#d95926", "#199e70", "#c98500"];
// Sequential blue ramp, dark mode: quiet = deep, busy = bright.
const HEAT_STEPS = ["#104281", "#184f95", "#1c5cab", "#256abf", "#2a78d6", "#3987e5", "#5598e7", "#86b6ef"];

const RANGES = [
  ["today", "Today"],
  ["week", "7 days"],
  ["month", "This month"],
  ["last30", "30 days"],
  ["lifetime", "All time"],
  ["custom", "Custom"],
];

const money = (n) => `Rs. ${Math.round(n).toLocaleString()}`;
const compact = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));
const fmt = (v, format) => {
  if (format === "money") return money(v);
  if (format === "pct") return `${v.toFixed(0)}%`;
  if (format === "hours") return `${v.toFixed(0)} h`;
  return Math.round(v).toLocaleString();
};
const daysAgo = (d) => {
  const n = Math.floor((Date.now() - d) / 86400000);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
};
const waLink = (phone, text) => {
  const digits = String(phone || "").replace(/\D/g, "");
  const intl = digits.startsWith("0") ? `94${digits.slice(1)}` : digits;
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
};

const Delta = ({ kpi }) => {
  if (kpi.change === null || kpi.change === undefined || !Number.isFinite(kpi.change)) {
    return <span className="an-delta is-flat">No earlier data</span>;
  }
  // Utilisation is already a %, so show the change in points.
  const value = kpi.format === "pct" ? kpi.value - kpi.prev : kpi.change;
  const unit = kpi.format === "pct" ? " pts" : "%";
  if (Math.abs(value) < 0.5) return <span className="an-delta is-flat"><i className="fas fa-minus"></i> Same as before</span>;
  const up = value > 0;
  return (
    <span className={`an-delta ${up ? "is-up" : "is-down"}`}>
      <i className={`fas fa-arrow-${up ? "up" : "down"}`}></i>
      {Math.abs(value).toFixed(0)}{unit} <span className="an-delta-vs">vs previous</span>
    </span>
  );
};

const TrendTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="an-tooltip">
      <p className="an-tooltip-title">{label}</p>
      {SERIES.filter((s) => row[s.key] > 0).map((s) => (
        <p key={s.key} className="an-tooltip-row">
          <span className="an-swatch" style={{ background: s.color }}></span>
          <span>{s.label}</span>
          <b>{money(row[s.key])}</b>
        </p>
      ))}
      <p className="an-tooltip-row is-total"><span></span><span>Total</span><b>{money(row.total)}</b></p>
      <p className="an-tooltip-foot">{row.visits} session{row.visits === 1 ? "" : "s"}</p>
    </div>
  );
};

const Card = ({ title, sub, right, children, className = "" }) => (
  <section className={`an-card ${className}`}>
    {(title || right) && (
      <header className="an-card-head">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {right}
      </header>
    )}
    {children}
  </section>
);

const ProportionBar = ({ items, colors, format = money }) => {
  const total = items.reduce((s, x) => s + x.amount, 0) || 1;
  return (
    <>
      <div className="an-prop" role="img" aria-label={items.map((x) => `${x.label} ${Math.round((x.amount / total) * 100)}%`).join(", ")}>
        {items.map((x, i) => (
          <span key={x.label} style={{ flex: x.amount, background: colors[i % colors.length] }} title={`${x.label}: ${format(x.amount)}`}></span>
        ))}
      </div>
      <ul className="an-legend">
        {items.map((x, i) => (
          <li key={x.label}>
            <span className="an-swatch" style={{ background: colors[i % colors.length] }}></span>
            <span>{x.label}</span>
            <b>{Math.round((x.amount / total) * 100)}%</b>
            <small>{format(x.amount)}</small>
          </li>
        ))}
      </ul>
    </>
  );
};

const AnalyticsPage = () => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [password, setPassword] = useState("");
  const [users, setUsers] = useState(null);
  const [events, setEvents] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [range, setRange] = useState("last30");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [hoverCell, setHoverCell] = useState(null);
  const [showAllCustomers, setShowAllCustomers] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const navigatorSales = useNavigatorSales(isAdmin);
  const { stations } = useVenueConfig();

  // Live listeners, so the dashboard updates as the front desk takes payments.
  useEffect(() => {
    if (!isAdmin) return;
    const unsubs = [
      onSnapshot(collection(db, "users"), (s) => setUsers(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
      onSnapshot(collection(db, "event_invoices"), (s) => setEvents(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
      onSnapshot(collection(db, "invoices"), (s) => setInvoices(s.docs.map((d) => ({ id: d.id, ...d.data() })))),
    ];
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => { unsubs.forEach((u) => u()); clearInterval(timer); };
  }, [isAdmin]);

  const a = useMemo(() => {
    if (!users) return null;
    return computeAnalytics({ users, events, invoices, navigatorSales, stations, range, custom: { startDate, endDate }, now });
  }, [users, events, invoices, navigatorSales, stations, range, startDate, endDate, now]);

  const livePlayers = useMemo(() => {
    if (!users) return 0;
    let n = 0;
    users.forEach((u) => (u.sessions || []).forEach((s) => {
      const st = new Date(s.startTime);
      const en = new Date(st.getTime() + (Number(s.duration) || 0) * 3600000);
      if (now >= st && now < en) n += Number(s.numberOfPeople) || 1;
    }));
    return n;
  }, [users, now]);

  if (!isAdmin) return (
    <section className="section" style={{ background: "#0a0a0a", minHeight: "calc(100vh - var(--nav-height))", display: "flex", alignItems: "center" }}>
      <div className="container has-text-centered" style={{ width: "100%", minWidth: 0 }}>
        <form className="box" style={{ maxWidth: "400px", margin: "auto", background: "#1a1a1a", border: "1px solid #333" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (password === import.meta.env.VITE_ADMIN_PASSWORD) setIsAdmin(true);
            else alert("Wrong Access Key");
          }}>
          <h2 className="title has-text-white is-4">Analytics</h2>
          <p className="subtitle is-7 has-text-grey">Enter the admin key</p>
          <input className="input mb-4" style={{ background: "#252525", color: "white", border: "1px solid #444" }} type="password" placeholder="Key" onChange={(e) => setPassword(e.target.value)} autoFocus />
          <button className="button is-primary is-fullwidth has-text-weight-bold">Unlock</button>
        </form>
      </div>
    </section>
  );

  const periodText = a
    ? range === "today"
      ? a.period.start.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })
      : `${a.period.start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – ${a.period.end.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
    : "";

  const activeSeries = a ? SERIES.filter((s) => a.trend.some((r) => r[s.key] > 0)) : [];
  const customers = a
    ? a.topCustomers.filter((c) => c.name?.toLowerCase().includes(searchTerm.toLowerCase()))
    : [];
  const heatColor = (c) => {
    if (!c.visits) return "rgba(255,255,255,0.035)";
    const idx = Math.min(HEAT_STEPS.length - 1, Math.floor((c.visits / a.heatMax) * HEAT_STEPS.length));
    return HEAT_STEPS[idx];
  };
  const heatInk = (c) => (c.visits && Math.floor((c.visits / a.heatMax) * HEAT_STEPS.length) >= 6 ? "#0b0b0b" : "#f0efec");
  const typeMax = a ? Math.max(1, ...a.typeMix.map((t) => t.count)) : 1;

  return (
    <div className="an-page">
      <div className="an-wrap">
        {/* HEADER */}
        <header className="an-header">
          <div>
            <p className="an-kicker"><a href={`${import.meta.env.BASE_URL}admin`} className="an-back"><i className="fas fa-arrow-left"></i> Console</a> · {VENUE_NAME}</p>
            <h1>Analytics</h1>
            <p className="an-period">
              {periodText}
              <span className="an-live"><span className="an-live-dot"></span>{livePlayers} playing now</span>
            </p>
          </div>
          <div className="an-filters">
            <div className="an-seg" role="group" aria-label="Date range">
              {RANGES.map(([k, label]) => (
                <button key={k} className={range === k ? "is-active" : ""} aria-pressed={range === k} onClick={() => setRange(k)}>{label}</button>
              ))}
            </div>
            {range === "custom" && (
              <div className="an-custom">
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="From" />
                <span>to</span>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} aria-label="To" />
              </div>
            )}
          </div>
        </header>

        {!a ? (
          <div className="an-loading"><i className="fas fa-circle-notch fa-spin"></i> Loading…</div>
        ) : (
          <>
            {/* INSIGHTS */}
            {a.insights.length > 0 && (
              <section className="an-insights" aria-label="Key insights">
                {a.insights.map((ins, i) => (
                  <div key={i} className={`an-insight is-${ins.tone}`}>
                    <i className={`fas fa-${ins.icon}`}></i>
                    <p>{ins.text}</p>
                  </div>
                ))}
              </section>
            )}

            {/* KPI TILES */}
            <section className="an-kpis">
              {a.kpis.map((k) => (
                <div key={k.key} className="an-kpi" title={k.hint || ""}>
                  <p className="an-kpi-label">{k.label}</p>
                  <p className="an-kpi-value">{fmt(k.value, k.format)}</p>
                  <Delta kpi={k} />
                </div>
              ))}
            </section>

            {/* REVENUE TREND */}
            <Card
              title="Revenue over time"
              sub={`${a.trendMode === "hour" ? "By hour" : a.trendMode === "week" ? "By week" : "By day"} · ${money(a.totals.revenue)} total`}
              right={
                <ul className="an-legend is-inline">
                  {activeSeries.map((s) => (
                    <li key={s.key}><span className="an-swatch" style={{ background: s.color }}></span><span>{s.label}</span></li>
                  ))}
                </ul>
              }
            >
              <div className="an-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={a.trend} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap="18%">
                    <CartesianGrid stroke="#2c2c2a" vertical={false} />
                    <XAxis dataKey="label" stroke="#898781" fontSize={11} tickLine={false} axisLine={{ stroke: "#383835" }} interval="preserveStartEnd" minTickGap={14} />
                    <YAxis stroke="#898781" fontSize={11} tickLine={false} axisLine={false} tickFormatter={compact} width={44} />
                    <Tooltip content={<TrendTooltip />} cursor={{ fill: "rgba(255,255,255,0.05)" }} />
                    {activeSeries.map((s) => (
                      <Bar key={s.key} dataKey={s.key} name={s.label} stackId="rev" fill={s.color} stroke="#1a1a1a" strokeWidth={1} maxBarSize={36} isAnimationActive={false} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details className="an-table-toggle">
                <summary>Show as table</summary>
                <div className="an-table-wrap">
                  <table className="an-table">
                    <thead><tr><th>{a.trendMode === "hour" ? "Hour" : a.trendMode === "week" ? "Week" : "Day"}</th><th className="is-num">Sessions</th>{SERIES.map((s) => <th key={s.key} className="is-num">{s.label}</th>)}<th className="is-num">Total</th></tr></thead>
                    <tbody>
                      {a.trend.map((r) => (
                        <tr key={r.label}><td>{r.label}</td><td className="is-num">{r.visits}</td>{SERIES.map((s) => <td key={s.key} className="is-num">{money(r[s.key])}</td>)}<td className="is-num"><b>{money(r.total)}</b></td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </Card>

            <div className="an-grid">
              {/* BUSY TIMES HEATMAP */}
              <Card title="When are you busy?" sub={`Sessions started, by day and hour · ${a.heatLabel}`}>
                <div className="an-heat" onMouseLeave={() => setHoverCell(null)}>
                  <div className="an-heat-row is-head">
                    <span></span>
                    {OPEN_HOURS.map((h) => <span key={h}>{hourLabel(h).replace(" ", "")}</span>)}
                  </div>
                  {a.heatmap.map((row, di) => (
                    <div key={WEEKDAYS[di]} className="an-heat-row">
                      <span className="an-heat-day">{WEEKDAYS[di]}</span>
                      {row.map((c) => (
                        <button
                          key={c.hour}
                          className={`an-heat-cell ${hoverCell === c ? "is-hover" : ""}`}
                          style={{ background: heatColor(c), color: heatInk(c) }}
                          onMouseEnter={() => setHoverCell(c)}
                          onFocus={() => setHoverCell(c)}
                          onClick={() => setHoverCell(c)}
                          aria-label={`${c.day} ${hourLabel(c.hour)}: ${c.visits} sessions, ${money(c.revenue)}`}
                        >
                          {c.visits || ""}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="an-heat-foot">
                  {hoverCell ? (
                    <p>
                      <b>{hoverCell.day} {hourLabel(hoverCell.hour)}–{hourLabel(hoverCell.hour + 1)}</b> · {hoverCell.visits} session{hoverCell.visits === 1 ? "" : "s"}
                      {" "}(avg {hoverCell.avg.toFixed(1)} per {hoverCell.day}) · {money(hoverCell.revenue)}
                    </p>
                  ) : (
                    <p className="an-muted">Hover or tap a square for details.</p>
                  )}
                  <div className="an-heat-scale" aria-hidden="true">
                    <span>Quiet</span>
                    {HEAT_STEPS.map((c) => <i key={c} style={{ background: c }}></i>)}
                    <span>Busy</span>
                  </div>
                </div>
              </Card>

              {/* STATIONS */}
              <Card title="Station performance" sub="Utilisation = booked hours ÷ open hours">
                <div className="an-stations">
                  {a.stationStats.map((s) => (
                    <div key={s.name} className={`an-station ${s.active ? "" : "is-closed"}`}>
                      <div className="an-station-top">
                        <b>{s.name}{!s.active && <small> (closed)</small>}</b>
                        <span>{money(s.revenue)}</span>
                      </div>
                      <div className="an-meter" title={`${s.utilisation.toFixed(0)}% utilised`}>
                        <span style={{ width: `${Math.max(s.utilisation, s.utilisation > 0 ? 1.5 : 0)}%` }}></span>
                      </div>
                      <div className="an-station-meta">
                        <span><b>{s.utilisation.toFixed(0)}%</b> utilised</span>
                        <span>{s.sessions} sessions</span>
                        <span>{s.hours.toFixed(0)} h</span>
                        <span>{money(s.perHour)}/h</span>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* MONEY MIX */}
              <Card title="How people pay" sub="All revenue in the period">
                {a.paymentMix.length ? <ProportionBar items={a.paymentMix} colors={MIX_COLORS} /> : <p className="an-muted">No payments in this period.</p>}
                <h3 className="an-subhead">What they buy</h3>
                <ul className="an-bars">
                  {a.typeMix.map((t) => (
                    <li key={t.label}>
                      <span className="an-bars-label">{t.label}</span>
                      <span className="an-bars-track"><span style={{ width: `${(t.count / typeMax) * 100}%` }}></span></span>
                      <span className="an-bars-val"><b>{t.count}</b> · {money(t.amount)}</span>
                    </li>
                  ))}
                </ul>
              </Card>

              {/* PLAYERS + MEMBERS */}
              <Card title="Players & members">
                <div className="an-minis">
                  <div><p className="an-mini-value">{a.playersSummary.active}</p><p className="an-mini-label">Players visited</p></div>
                  <div><p className="an-mini-value">{a.playersSummary.newSignups}</p><p className="an-mini-label">New sign-ups</p></div>
                  <div><p className="an-mini-value">{a.playersSummary.repeatRate.toFixed(0)}%</p><p className="an-mini-label">Came back 2+ times</p></div>
                  <div><p className="an-mini-value">{a.playersSummary.avgVisits.toFixed(1)}</p><p className="an-mini-label">Visits per player</p></div>
                </div>
                {a.playersSummary.active > 0 && (
                  <ProportionBar
                    items={[
                      { label: "Returning players", amount: a.playersSummary.returning },
                      { label: "First visit", amount: a.playersSummary.firstTimers },
                    ].filter((x) => x.amount > 0)}
                    colors={MIX_COLORS}
                    format={(n) => `${n} player${n === 1 ? "" : "s"}`}
                  />
                )}
                <h3 className="an-subhead">Memberships</h3>
                <div className="an-minis">
                  <div><p className="an-mini-value">{a.membership.active}</p><p className="an-mini-label">Active members</p></div>
                  <div><p className="an-mini-value">{a.membership.sold}</p><p className="an-mini-label">Sold this period</p></div>
                  <div><p className="an-mini-value">{a.membership.memberShare.toFixed(0)}%</p><p className="an-mini-label">Session revenue from members</p></div>
                </div>
                {a.membership.expiringSoon.length > 0 && (
                  <ul className="an-people">
                    {a.membership.expiringSoon.map((m) => (
                      <li key={m.id}>
                        <div><b>{m.name}</b><small>Expires {m.expiry.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</small></div>
                        {m.phone && (
                          <a className="an-wa" target="_blank" rel="noreferrer" href={waLink(m.phone, `Hi ${m.name.split(" ")[0]}! Your ${VENUE_NAME} membership ends on ${m.expiry.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}. Renew at the desk to keep your member discount.`)}>
                            <i className="fab fa-whatsapp"></i> Remind
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {/* WIN-BACK */}
            {a.atRisk.length > 0 && (
              <Card title="Regulars to win back" sub="4+ visits, but not seen in the last 2 weeks" className="is-warn">
                <ul className="an-people is-grid">
                  {a.atRisk.slice(0, 8).map((p) => (
                    <li key={p.id}>
                      <div>
                        <b>{p.name}</b>
                        <small>Last visit {daysAgo(p.lastVisit)} · {p.visits} visits · {money(p.spend)} spent</small>
                      </div>
                      {p.phone && (
                        <a className="an-wa" target="_blank" rel="noreferrer" href={waLink(p.phone, `Hi ${p.name.split(" ")[0]}! We've missed you at ${VENUE_NAME}. Come in this week for a game on us: show this message at the desk for 30 minutes free.`)}>
                          <i className="fab fa-whatsapp"></i> Message
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            )}

            {/* TOP CUSTOMERS */}
            <Card
              title="Top customers"
              sub="Players and event clients, by spend in this period"
              right={<input className="an-search" type="search" placeholder="Search name…" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} aria-label="Search customers" />}
            >
              <div className="an-table-wrap">
                <table className="an-table">
                  <thead>
                    <tr><th>#</th><th>Name</th><th className="is-num">Visits</th><th className="is-num">Hours</th><th>Last visit</th><th className="is-num">Spent</th></tr>
                  </thead>
                  <tbody>
                    {customers.length === 0 && <tr><td colSpan={6} className="an-muted" style={{ textAlign: "center", padding: "1.5rem" }}>No customers in this period.</td></tr>}
                    {(showAllCustomers ? customers : customers.slice(0, 10)).map((c, i) => (
                      <tr key={`${c.id}-${i}`}>
                        <td className="an-muted">{i + 1}</td>
                        <td>
                          {c.isEvent ? (
                            <span><i className="fas fa-briefcase an-muted"></i> {c.name} <span className="an-tag">Event</span></span>
                          ) : (
                            <a href={`${import.meta.env.BASE_URL}report/${c.id}`} className="an-link">{c.name}</a>
                          )}
                          {c.isMember && <span className="an-tag is-gold"><i className="fas fa-crown"></i> Member</span>}
                        </td>
                        <td className="is-num">{c.visits}</td>
                        <td className="is-num">{c.hours ? c.hours.toFixed(1) : "—"}</td>
                        <td className="an-muted">{c.lastVisit ? daysAgo(c.lastVisit) : "—"}</td>
                        <td className="is-num"><b>{money(c.spend)}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {customers.length > 10 && (
                <button className="an-more" onClick={() => setShowAllCustomers(!showAllCustomers)}>
                  {showAllCustomers ? "Show top 10" : `Show all ${customers.length}`}
                </button>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
};

export default AnalyticsPage;
