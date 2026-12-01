import React, { useEffect, useState } from "react";
import { resetDemo } from "../../demo/store";
import { DEMO_CUSTOMER, DEMO_STAFF_PASSWORD } from "../../demo/seed";
import "./style.css";

// Shown on every page of the demo: what this is, the logins, and a tour of
// every screen. Sales reps can open this on a phone or laptop in front of
// the owner and jump straight to the screen they're talking about.
const SECTIONS = [
  {
    title: "Customer side",
    note: "What players see on their phone",
    links: [
      ["/", "Home", "Live station status, who's playing, price calculator, today's bookings"],
      ["/login", "Player login", `Phone ${DEMO_CUSTOMER.phone} · password ${DEMO_CUSTOMER.password}`],
      ["/signup", "Sign up", "Players create their own ID with an avatar"],
      ["/blast", "Player profile", "Animated player card (log in first)"],
      ["/leaderboard", "Leaderboard", "Best lap times on the racing sim"],
    ],
  },
  {
    title: "Front desk",
    note: `Staff password: ${DEMO_STAFF_PASSWORD}`,
    links: [
      ["/admin", "Console", "Find a player, pick a station, take cash/card, print receipt, live timers"],
      ["/reserve", "Reservations", "Book stations by date and time, with clash checks"],
      ["/members", "Memberships", `Sell a membership (try phone ${DEMO_CUSTOMER.phone})`],
      ["/users", "Player database", "Every registered player, searchable"],
      ["/eventbilling", "Events & parties", "Bill birthdays and private events"],
      ["/admin/transaction", "Transactions", "Every payment, with edit and void"],
      ["/admin/analytics", "Analytics ★", "Plain-English insights, busy-times heatmap, station utilisation, regulars to win back"],
      ["/revenue", "Revenue", "Revenue dashboard"],
      ["/report/demo_player_kavindu", "Player report", "One player's full history"],
    ],
  },
  {
    title: "Owner",
    note: `Owner password: ${DEMO_STAFF_PASSWORD}`,
    links: [["/owner", "Owner dashboard", "Takings, busiest hours, and edit stations, prices and offers"]],
  },
];

const DemoBar = () => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.classList.add("has-demo-bar");
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const reset = () => {
    if (!window.confirm("Reset all demo data back to the starting sample data?")) return;
    try {
      sessionStorage.removeItem("ownerAuth");
      localStorage.removeItem("adminAuth");
    } catch { /* ignore */ }
    resetDemo();
    window.location.href = import.meta.env.BASE_URL;
  };

  return (
    <>
      {open && <div className="demo-scrim" onClick={() => setOpen(false)} />}
      <div className={`demo-bar ${open ? "is-open" : ""}`} role="region" aria-label="Demo guide">
        {open && (
          <div className="demo-panel" id="demo-panel">
            <div className="demo-panel-head">
              <div>
                <p className="demo-kicker">Live demo · sample data</p>
                <h2>Take a tour</h2>
                <p className="demo-sub">
                  Everything here is clickable and saves in this browser only. Open it in two tabs (one as a player, one at the
                  front desk) and watch them update together.
                </p>
              </div>
              <button className="demo-x" onClick={() => setOpen(false)} aria-label="Close tour">
                <i className="fas fa-xmark"></i>
              </button>
            </div>
            {SECTIONS.map((s) => (
              <section key={s.title} className="demo-section">
                <div className="demo-section-head">
                  <h3>{s.title}</h3>
                  <span>{s.note}</span>
                </div>
                <ul>
                  {s.links.map(([href, label, desc]) => (
                    <li key={href}>
                      <a href={import.meta.env.BASE_URL + href.slice(1)} className={window.location.pathname === import.meta.env.BASE_URL + href.slice(1) ? "is-current" : ""}>
                        <b>{label}</b>
                        <small>{desc}</small>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <button className="demo-reset" onClick={reset}>
              <i className="fas fa-rotate-left"></i> Reset demo data
            </button>
          </div>
        )}
        <div className="demo-strip">
          <span className="demo-badge">DEMO</span>
          <span className="demo-strip-text">
            Built by <b>Nico Labs</b>
            <span className="demo-hide-sm"> · sample venue &amp; data · staff/owner password <code>{DEMO_STAFF_PASSWORD}</code></span>
          </span>
          <button className="demo-tour" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="demo-panel">
            <i className={`fas fa-${open ? "chevron-down" : "compass"}`}></i>
            {open ? "Close" : "Tour"}
          </button>
        </div>
      </div>
    </>
  );
};

export default DemoBar;
