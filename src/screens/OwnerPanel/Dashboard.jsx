import React from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { Stat } from "./ui";
import { card, rs } from "./shared";

const Dashboard = ({ stats, liveNow, loading, errorText, retry, stationCount }) => {
  const max = stats.stationRows[0]?.revenue || 1;
  const nothingThisMonth = stats.stationRows.every((r) => r.revenue === 0);

  return (
    <>
      {errorText && (
        <div className="notification is-danger is-light py-3 is-size-7 is-flex is-justify-content-space-between is-align-items-center" style={{ gap: 12 }}>
          <span>{errorText}</span>
          <button className="button is-small is-danger" onClick={retry}>Retry</button>
        </div>
      )}

      <div className="columns is-multiline mb-2">
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Today" value={rs(stats.today)} color="has-text-success"
            sub={`💵 ${rs(stats.cashToday)} · 💳 ${rs(stats.cardToday)}`} />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Last 7 days" value={rs(stats.week)} color="has-text-info"
            sub={`Avg ${rs(stats.week / 7)} / day`} />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="This month" value={rs(stats.month)}
            sub={`Memberships: ${rs(stats.membershipMonth)}`} />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Lifetime" value={rs(stats.lifetime)}
            sub={`${stats.lifetimeHours.toFixed(1)} hrs played${stats.navigatorLifetime > 0 ? ` · Navigator event: ${rs(stats.navigatorLifetime)}` : ""}`} />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Sessions today" value={stats.sessionsToday}
            sub={`${stats.hoursToday.toFixed(1)} hrs booked`} />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Live right now" value={`${liveNow} / ${stationCount}`}
            color={liveNow > 0 ? "has-text-warning" : "has-text-white"} sub="Open stations in use" />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Earned per played hour" color="has-text-primary"
            value={stats.lifetimeHours > 0 ? rs(stats.sessionLifetime / stats.lifetimeHours) : "—"}
            sub="Lifetime, sessions only" />
        </div>
        <div className="column is-6-tablet is-3-desktop">
          <Stat loading={loading} label="Discounts given" value={rs(stats.discountMonth)} color="has-text-danger"
            sub="This month — offers & member prices" />
        </div>
      </div>

      <div className="columns">
        <div className="column is-8 owner-col">
          <div style={card}>
            <p className="heading has-text-grey mb-4">Revenue — last 14 days</p>
            {loading ? (
              <div className="owner-skeleton" style={{ height: 260 }} />
            ) : (
              <ResponsiveContainer width="100%" height={260} minWidth={0}>
                <BarChart data={stats.days} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#222" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: "#888", fontSize: 11 }} axisLine={{ stroke: "#333" }} tickLine={false} />
                  <YAxis tick={{ fill: "#888", fontSize: 11 }} axisLine={false} tickLine={false} width={48}
                    tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : v)} />
                  <Tooltip cursor={{ fill: "#ffffff0d" }}
                    contentStyle={{ background: "#1a1a1a", border: "1px solid #333", borderRadius: 8 }}
                    labelStyle={{ color: "#ccc" }} itemStyle={{ color: "#00d1b2" }}
                    formatter={(v) => [rs(v), "Revenue"]} />
                  <Bar dataKey="revenue" fill="#00d1b2" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
        <div className="column is-4 owner-col">
          <div style={card}>
            <p className="heading has-text-grey mb-4">This month by station</p>
            {loading ? (
              [0, 1, 2, 3].map((i) => <div key={i} className="owner-skeleton mb-3" style={{ height: 22 }} />)
            ) : nothingThisMonth ? (
              <p className="is-size-7 has-text-grey">No sales recorded yet this month.</p>
            ) : (
              stats.stationRows.map((row) => (
                <div key={row.name} className="mb-3">
                  <div className="is-flex is-justify-content-space-between is-size-7 mb-1">
                    <span className="has-text-grey-light">{row.name}</span>
                    <span className="has-text-white">{rs(row.revenue)}</span>
                  </div>
                  <div style={{ background: "#222", borderRadius: 4, height: 6 }}>
                    <div style={{ width: `${(row.revenue / max) * 100}%`, background: "#00d1b2", height: 6, borderRadius: 4 }} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {!loading && stats.offerRows.length > 0 && (
        <div style={{ ...card, height: "auto" }} className="mt-3">
          <p className="heading has-text-grey mb-3">Offers used this month</p>
          {stats.offerRows.map((o) => (
            <div key={o.label} className="is-flex is-justify-content-space-between is-size-7 mb-2" style={{ gap: 12 }}>
              <span className="has-text-grey-light">{o.label}</span>
              <span className="has-text-white">{o.count} × · {rs(o.given)} off</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

export default Dashboard;
