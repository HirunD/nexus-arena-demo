import React, { useEffect, useMemo, useState } from "react";
import { auth, db } from "../../firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { doc, onSnapshot, collection, query, where } from "firebase/firestore";
import QRCode from "react-qr-code";
import { Link } from "react-router-dom";
import useVenueConfig from "../../hooks/useVenueConfig";
import { CLOSE_HOUR, OPEN_HOUR, isOpenNow } from "../../config/hours";
import { DAY_LABELS } from "../../config/offers";
import { VENUE_NAME, WHATSAPP_NUMBER } from "../../config/venue";
import PriceCalculator from "./PriceCalculator";
import GalleryStrip from "./GalleryStrip";
import ForcePasswordChange from "../../components/ForcePasswordChange";
import "./home.css";

// Real weekly headcount is shown as-is once it grows past this. Below it we
// show this floor instead, so a quiet week doesn't read as "nobody comes here".
const MIN_DISPLAYED_WEEKLY_PLAYERS = 10;
const RACE = "Spa - GT3";

const BASE = import.meta.env.BASE_URL;
const avatarSrc = (file) => `${BASE}avatars/${file || "1.png"}`;
const timeLabel = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const hourText = (h) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const wa = (text) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;
const stationIcon = (name) => (/sim/i.test(name) ? "fa-flag-checkered" : "fa-gamepad");

// "20% off · Mon–Thu · 12–3 PM" from an offer's conditions.
const describeOffer = (o) => {
  const deal = o.kind === "percent" ? `${o.value}% off` : o.kind === "amount" ? `Rs. ${o.value} off` : `Rs. ${o.value} flat`;
  const parts = [deal];
  if (o.durations?.length) parts.push(o.durations.map((h) => (h === 0.5 ? "30 min" : `${h} hour`)).join(" / "));
  if (o.partySize === 1) parts.push("solo");
  if (o.partySize === 2) parts.push("2 players");
  const days = [...(o.days || [])].sort();
  if (days.length && days.length < 7) {
    const consecutive = days.every((d, i) => i === 0 || d === days[i - 1] + 1);
    parts.push(consecutive && days.length > 2 ? `${DAY_LABELS[days[0]]}–${DAY_LABELS[days[days.length - 1]]}` : days.map((d) => DAY_LABELS[d]).join(", "));
  }
  if (o.startTime || o.endTime) {
    const h = (t, fallback) => (t ? hourText(Number(t.split(":")[0])) : fallback);
    parts.push(`${h(o.startTime, "open")}–${h(o.endTime, "close")}`);
  }
  if (o.stations?.length) parts.push(o.stations.join(", "));
  return parts.join(" · ");
};

const HomePage = () => {
  const [user, setUser] = useState(null);
  const [userData, setUserData] = useState(null);
  const [players, setPlayers] = useState([]);
  const [upcomingReservations, setUpcomingReservations] = useState([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [bookStation, setBookStation] = useState("");
  const [now, setNow] = useState(() => new Date());

  const { activeStations: STATIONS, offers, rates } = useVenueConfig();

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    const tick = setInterval(() => setNow(new Date()), 30000);
    return () => { unsubscribeAuth(); clearInterval(tick); };
  }, []);

  useEffect(() => {
    const unsubGlobal = onSnapshot(collection(db, "users"), (snapshot) => {
      setPlayers(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    // Today onward, so the station cards and the planner's per-date clash
    // check share one live list.
    const today = new Date().toISOString().split("T")[0];
    const qRes = query(collection(db, "reservations"), where("date", ">=", today));
    const unsubRes = onSnapshot(qRes, (snap) => {
      const list = [];
      snap.forEach((d) => list.push(d.data()));
      setUpcomingReservations(list.sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)));
    });
    const unsubUser = user
      ? onSnapshot(doc(db, "users", user.uid), (docSnap) => {
          if (docSnap.exists()) setUserData(docSnap.data());
        })
      : () => {};
    return () => { unsubGlobal(); unsubRes(); unsubUser(); };
  }, [user]);

  // Live sessions (one per station), weekly headcount and lap records.
  const { livePlayers, weeklyPlayerCount, podium } = useMemo(() => {
    const live = [];
    let weekly = 0;
    const weekAgo = now.getTime() - 7 * 24 * 3600000;
    const laps = [];
    players.forEach((p) => {
      (p.sessions || []).forEach((s) => {
        const start = new Date(s.startTime);
        const end = new Date(start.getTime() + (parseFloat(s.duration) || 0) * 3600000);
        if (now >= start && now < end) {
          live.push({
            name: (s.players || p.fullName || "Guest").split(" ")[0],
            withFriend: (s.numberOfPeople || 1) > 1,
            machine: s.machine,
            avatar: p.avatar,
            start,
            end,
            timeLeft: Math.max(1, Math.round((end - now) / 60000)),
            endsAt: timeLabel(end),
          });
        }
        if (start.getTime() >= weekAgo && start <= now) weekly += s.numberOfPeople || 1;
      });
      const best = (p.laps || []).filter((l) => l.raceName === RACE).sort((a, b) => a.timeMs - b.timeMs)[0];
      if (best && p.fullName) laps.push({ name: p.fullName, avatar: p.avatar, time: best.timeStr, ms: best.timeMs });
    });
    // If two records ever overlap on a station, show the one ending last.
    const byStation = {};
    live.forEach((l) => { if (!byStation[l.machine] || l.end > byStation[l.machine].end) byStation[l.machine] = l; });
    return {
      livePlayers: Object.values(byStation).sort((a, b) => a.timeLeft - b.timeLeft),
      weeklyPlayerCount: weekly,
      podium: laps.sort((a, b) => a.ms - b.ms).slice(0, 3),
    };
  }, [players, now]);

  const open = isOpenNow(now);
  const today = new Date().toISOString().split("T")[0];
  const todaysBookings = upcomingReservations.filter((r) => r.date === today);
  const freeCount = STATIONS.filter((s) => !livePlayers.some((p) => p.machine === s.name)).length;
  const playingNow = livePlayers.reduce((n, p) => n + (p.withFriend ? 2 : 1), 0);
  const publicOffers = offers.filter((o) => o.active && o.value > 0 && o.audience !== "members");
  const isMember = userData?.isMember && userData?.membershipExpiry && new Date(userData.membershipExpiry) > now;

  const goBook = (stationName) => {
    if (stationName) setBookStation(stationName);
    document.getElementById("book")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (authLoading) return <div className="hp-loading"><i className="fas fa-circle-notch fa-spin"></i></div>;

  return (
    <div className="hp">
      {user && userData?.mustChangePassword && <ForcePasswordChange />}

      {/* HERO */}
      <header className="hp-hero">
        <div className="hp-hero-glow" aria-hidden="true"></div>
        <div className="hp-wrap">
          <p className={`hp-status ${open ? "is-open" : "is-closed"}`}>
            <span className="hp-dot"></span>
            {open ? `Open now · until ${hourText(CLOSE_HOUR)}` : `Closed · opens ${hourText(OPEN_HOUR)}`}
          </p>
          <h1 className="hp-title">
            Race. Play.<br /><span>Respawn.</span>
          </h1>
          <p className="hp-lede">
            A racing simulator and PlayStation stations at {VENUE_NAME}. Walk in, or book ahead in a minute.
          </p>

          <div className="hp-stats">
            {open ? (
              <div>
                <b className="is-good">{freeCount}<small>/{STATIONS.length}</small></b>
                <span>free now</span>
              </div>
            ) : (
              <div>
                <b>{STATIONS.length}</b>
                <span>stations</span>
              </div>
            )}
            <div>
              <b>{playingNow}</b>
              <span>playing now</span>
            </div>
            <div>
              <b>{Math.max(weeklyPlayerCount, MIN_DISPLAYED_WEEKLY_PLAYERS)}+</b>
              <span>this week</span>
            </div>
          </div>

          <div className="hp-ctas">
            <button className="hp-btn is-primary" onClick={() => goBook()}>
              <i className="fas fa-calendar-check"></i> Book a station
            </button>
            {user ? (
              <button className="hp-btn is-ghost" onClick={() => setShowPass(true)}>
                <i className="fas fa-qrcode"></i> Check-in pass
              </button>
            ) : (
              <Link to="/signup" className="hp-btn is-ghost">
                <i className="fas fa-id-card"></i> Get a Player ID
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="hp-wrap hp-main">
        {/* PLAYER CARD */}
        {user && (
          <section className={`hp-player ${isMember ? "is-member" : ""}`}>
            <Link to="/blast" className="hp-player-main">
              <img src={avatarSrc(userData?.avatar)} alt="" className="hp-player-avatar" />
              <div className="hp-player-text">
                <p className="hp-eyebrow">{isMember ? "👑 Pro member" : "Player profile"}</p>
                <h2>{userData?.fullName?.split(" ")[0] || "Player"}</h2>
                <p className="hp-player-meta">
                  {userData?.totalHours || 0} hours played
                  {isMember && <span className="hp-chip is-gold">{rates.memberDiscount}% off</span>}
                </p>
                {userData?.membershipExpiry && (
                  <p className="hp-player-sub">
                    {isMember ? "Membership until " : "Membership ended "}
                    {new Date(userData.membershipExpiry).toLocaleDateString([], { day: "numeric", month: "short" })}
                  </p>
                )}
              </div>
              <i className="fas fa-chevron-right hp-player-arrow"></i>
            </Link>
            <button className="hp-pass-btn" onClick={() => setShowPass(true)}>
              <i className="fas fa-qrcode"></i>
              <span>Check-in pass</span>
            </button>
          </section>
        )}

        {!user && (
          <section className="hp-join">
            <div>
              <h2>Track your best laps</h2>
              <p>Get a free Player ID: check in with a QR code, see your hours and climb the leaderboard.</p>
            </div>
            <Link to="/signup" className="hp-btn is-light">Create Player ID</Link>
          </section>
        )}

        {/* LIVE FLOOR */}
        <section className="hp-section">
          <div className="hp-section-head">
            <h2><span className="hp-live-dot"></span>Right now</h2>
            <span className="hp-muted">{open ? `Updated ${timeLabel(now)}` : "Venue closed"}</span>
          </div>
          <div className="hp-stations">
            {STATIONS.map((s) => {
              const busy = livePlayers.find((p) => p.machine === s.name);
              const next = todaysBookings.find((r) => r.machine === s.name && r.startTime >= `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
              const pct = busy ? Math.min(100, Math.max(4, ((now - busy.start) / (busy.end - busy.start)) * 100)) : 0;
              return (
                <article key={s.name} className={`hp-station ${busy ? "is-busy" : "is-free"}`}>
                  <div className="hp-station-top">
                    <span className="hp-station-icon"><i className={`fas ${stationIcon(s.name)}`}></i></span>
                    <span className={`hp-chip ${busy ? "is-busy" : open ? "is-free" : ""}`}>{busy ? "In use" : open ? "Free" : "Closed"}</span>
                  </div>
                  <h3>{s.name}</h3>
                  <p className="hp-station-cap">{s.capacity > 1 ? `Up to ${s.capacity} players` : "Solo"}</p>
                  {busy ? (
                    <>
                      <div className="hp-station-player">
                        <img src={avatarSrc(busy.avatar)} alt="" />
                        <span>{busy.name}{busy.withFriend ? " +1" : ""}</span>
                      </div>
                      <div className="hp-progress" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={`${s.name} session progress`}>
                        <span style={{ width: `${pct}%` }}></span>
                      </div>
                      <p className="hp-station-when">Free at <b>{busy.endsAt}</b> · {busy.timeLeft}m</p>
                      <a className="hp-station-action" href={wa(`Hi! Let me know when ${s.name} is free (busy till ${busy.endsAt}).`)} target="_blank" rel="noreferrer">
                        <i className="far fa-bell"></i> Notify me
                      </a>
                    </>
                  ) : (
                    <>
                      <p className="hp-station-when">{next ? <>Booked at <b>{next.startTime}</b></> : open ? "No bookings for the rest of today" : `Opens ${hourText(OPEN_HOUR)}`}</p>
                      <button className="hp-station-action is-primary" onClick={() => goBook(s.name)}>
                        {open ? "Play now" : "Book ahead"} <i className="fas fa-arrow-right"></i>
                      </button>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        {/* BOOKING / PRICES */}
        <section className="hp-section" id="book">
          <PriceCalculator
            livePlayers={livePlayers}
            reservations={upcomingReservations}
            station={bookStation}
            onStationChange={setBookStation}
          />
        </section>

        {/* OFFERS */}
        {publicOffers.length > 0 && (
          <section className="hp-section">
            <div className="hp-section-head"><h2>Deals</h2></div>
            <div className="hp-offers">
              {publicOffers.map((o) => (
                <article key={o.id} className="hp-offer">
                  <i className="fas fa-tag"></i>
                  <div>
                    <h3>{o.label}</h3>
                    <p>{describeOffer(o)}</p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* MEMBERSHIP */}
        {!isMember && rates.memberDiscount > 0 && (
          <section className="hp-member">
            <p className="hp-eyebrow">👑 Membership</p>
            <h2>{rates.memberDiscount}% off every session</h2>
            <p>Rs. {rates.membershipFee.toLocaleString()} for {rates.membershipDays} days. Pays for itself in about {Math.max(1, Math.ceil(rates.membershipFee / (rates.hourlySolo * rates.memberDiscount / 100)))} hours of play.</p>
            <a className="hp-btn is-gold" href={wa(`Hi! I'd like to become a ${VENUE_NAME} member.`)} target="_blank" rel="noreferrer">Join at the desk or on WhatsApp</a>
          </section>
        )}

        {/* LAP RECORDS */}
        {podium.length > 0 && (
          <section className="hp-section">
            <div className="hp-section-head">
              <h2><i className="fas fa-flag-checkered"></i> Lap records</h2>
              <Link to="/leaderboard" className="hp-link">Full board <i className="fas fa-arrow-right"></i></Link>
            </div>
            <ol className="hp-podium">
              {podium.map((p, i) => (
                <li key={p.name}>
                  <span className={`hp-rank is-${i + 1}`}>{i + 1}</span>
                  <img src={avatarSrc(p.avatar)} alt="" />
                  <span className="hp-podium-name">{p.name}</span>
                  <b>{p.time}</b>
                </li>
              ))}
            </ol>
            <p className="hp-muted hp-podium-note">Spa · GT3 on the racing sim. Beat a time and it's on the board.</p>
          </section>
        )}

        <GalleryStrip />

        {/* CONTACT */}
        <section className="hp-contact">
          <h2>Questions? Message us.</h2>
          <p>Open daily {hourText(OPEN_HOUR)} – {hourText(CLOSE_HOUR)}</p>
          <div className="hp-contact-btns">
            <a className="hp-btn is-wa" href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noreferrer"><i className="fab fa-whatsapp"></i> WhatsApp</a>
            <a className="hp-btn is-ghost" href={`tel:+${WHATSAPP_NUMBER}`}><i className="fas fa-phone"></i> Call</a>
          </div>
        </section>

        <div className="hp-account">
          {user ? (
            <button onClick={() => signOut(auth)} className="hp-link-btn">Log out</button>
          ) : (
            <span>Already have a Player ID? <Link to="/login" className="hp-link">Log in</Link></span>
          )}
        </div>
      </main>

      {/* CHECK-IN PASS SHEET */}
      {showPass && user && (
        <div className="hp-sheet-scrim" onClick={() => setShowPass(false)}>
          <div className="hp-sheet" role="dialog" aria-modal="true" aria-label="Check-in pass" onClick={(e) => e.stopPropagation()}>
            <div className="hp-sheet-grip" aria-hidden="true"></div>
            <p className="hp-eyebrow">Check-in pass</p>
            <h2>{userData?.fullName || "Player"}</h2>
            <p className="hp-muted">Show this at the front desk.</p>
            <div className="hp-qr"><QRCode value={JSON.stringify({ uid: user.uid })} size={200} /></div>
            <button className="hp-btn is-ghost" onClick={() => setShowPass(false)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default HomePage;
