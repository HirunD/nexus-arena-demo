import React, { useState } from "react";
import { effectiveRates, formatHours as formatDuration, getStationRate, getStationPrice } from "../../config/stations";
import { offerMatches, quotePrice } from "../../config/offers";
import useVenueConfig, { findStation } from "../../hooks/useVenueConfig";
import { WHATSAPP_NUMBER } from "../../config/venue";

const DURATIONS = [0.5, 1, 2, 3];
const DAYS_AHEAD = 7;

// Same "YYYY-MM-DD" convention the reservations use.
const dayStr = (offset) => new Date(Date.now() + offset * 86400000).toISOString().split("T")[0];
const chipLabel = (offset) => {
  if (offset === 0) return ["Today", ""];
  if (offset === 1) return ["Tomorrow", ""];
  const d = new Date(Date.now() + offset * 86400000);
  return [d.toLocaleDateString([], { weekday: "short" }), d.toLocaleDateString([], { day: "numeric", month: "short" })];
};

// livePlayers: one live session per station, from HomePage.
// reservations: today-onward reservations, used to flag existing bookings
// on the picked date (informational: the desk confirms the actual slot).
// station / onStationChange: controlled by HomePage so station cards can
// pre-select a station here.
const PriceCalculator = ({ livePlayers, reservations, station: pickedStation, onStationChange }) => {
  const [mode, setMode] = useState("station"); // "station" | "event"
  const [dayOffset, setDayOffset] = useState(0);
  const [partySize, setPartySize] = useState(1);
  const [hours, setHours] = useState(1);
  const [eventHours, setEventHours] = useState(3);
  const { rates, activeStations, offers } = useVenueConfig();

  const date = dayStr(dayOffset);
  const isToday = dayOffset === 0;
  // Fall back to the first open station if the picked one was closed.
  const station = findStation(activeStations, pickedStation)?.name || activeStations[0]?.name || "";
  const stationRates = effectiveRates(findStation(activeStations, station), rates);
  const capacity = findStation(activeStations, station)?.capacity ?? 1;
  // A solo-only station never prices as Double.
  const effectivePartySize = partySize > capacity ? 1 : partySize;

  // Public estimate: non-member offers for the picked day. Today uses the
  // current time; other days ignore time-of-day windows and say so instead.
  const offerCtx = {
    station, partySize: effectivePartySize, hours, isSingleRace: false, isMember: false,
    at: isToday ? new Date() : new Date(`${date}T12:00:00`), ignoreTime: !isToday,
  };
  const quote = quotePrice(getStationPrice(effectivePartySize, hours, stationRates), offerCtx, { offers });
  const price = quote.final;
  const appliedOffer = offers.find((o) => o.id === quote.offerId);
  const timedNote = appliedOffer && !isToday && (appliedOffer.startTime || appliedOffer.endTime)
    ? ` (${appliedOffer.startTime || "open"}–${appliedOffer.endTime || "close"})`
    : "";
  const otherOffers = offers.filter((o) => o.id !== quote.offerId && o.audience !== "members" &&
    offerMatches(o, { ...offerCtx, hours: o.durations[0] ?? hours, partySize: o.partySize === "any" ? effectivePartySize : o.partySize, ignoreTime: true }));
  const eventPrice = Math.round(eventHours * rates.eventPerHour);

  const busySession = isToday ? livePlayers.find((p) => p.machine === station) : null;
  const bookingsThatDay = (reservations || [])
    .filter((r) => r.machine === station && r.date === date)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const dateLabel = isToday ? "today" : new Date(date + "T00:00:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

  const waMessage =
    mode === "station"
      ? `Hi! I'd like to book ${station} (${effectivePartySize === 2 ? "2 players" : "solo"}) for ${formatDuration(hours)} on ${dateLabel}. Estimated around Rs. ${price}${quote.discounted ? ` with the "${quote.label}" offer` : ""}.` +
        (bookingsThatDay.length > 0
          ? ` I see it already has booking(s) at ${bookingsThatDay.map((b) => b.startTime).join(", ")}. Could you suggest a good time?`
          : " Is it available?")
      : `Hi! I'm planning a party/event on ${dateLabel} (~${eventHours}h). Estimated around Rs. ${eventPrice.toLocaleString()}. Can you confirm availability and final pricing?`;
  const waLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(waMessage)}`;
  const notifyLink = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi! Let me know when ${station} is free today (busy till ${busySession?.endsAt}).`)}`;

  const availability = busySession
    ? { tone: "busy", icon: "fa-hourglass-half", text: `In use, free at ${busySession.endsAt}` }
    : bookingsThatDay.length > 0
      ? { tone: "warn", icon: "fa-calendar-day", text: `Booked at ${bookingsThatDay.map((b) => b.startTime).join(", ")}. Other times free` }
      : { tone: "good", icon: "fa-circle-check", text: isToday ? "Free now, no bookings yet" : `No bookings yet for ${dateLabel}` };

  return (
    <div className="pc">
      <div className="pc-head">
        <div>
          <p className="hp-eyebrow">Book &amp; prices</p>
          <h2>Plan your session</h2>
        </div>
      </div>

      <div className="pc-tabs" role="tablist">
        <button role="tab" aria-selected={mode === "station"} className={mode === "station" ? "is-active" : ""} onClick={() => setMode("station")}>
          <i className="fas fa-gamepad"></i> Stations
        </button>
        <button role="tab" aria-selected={mode === "event"} className={mode === "event" ? "is-active" : ""} onClick={() => setMode("event")}>
          <i className="fas fa-cake-candles"></i> Party / event
        </button>
      </div>

      <p className="pc-label">When</p>
      <div className="pc-dates" role="radiogroup" aria-label="Date">
        {Array.from({ length: DAYS_AHEAD }, (_, i) => {
          const [top, sub] = chipLabel(i);
          return (
            <button key={i} role="radio" aria-checked={dayOffset === i} className={`pc-date ${dayOffset === i ? "is-active" : ""}`} onClick={() => setDayOffset(i)}>
              <b>{top}</b>
              {sub && <small>{sub}</small>}
            </button>
          );
        })}
      </div>

      {mode === "station" ? (
        <>
          <p className="pc-label">Station</p>
          <div className="pc-grid is-2" role="radiogroup" aria-label="Station">
            {activeStations.map((s) => {
              const live = isToday && livePlayers.some((p) => p.machine === s.name);
              return (
                <button key={s.name} role="radio" aria-checked={station === s.name} className={`pc-opt ${station === s.name ? "is-active" : ""}`} onClick={() => onStationChange(s.name)}>
                  <b>{s.name}</b>
                  <small className={live ? "is-busy" : ""}>{live ? "In use" : s.capacity > 1 ? `Up to ${s.capacity}` : "Solo"}</small>
                </button>
              );
            })}
          </div>

          <p className="pc-label">Players</p>
          <div className="pc-grid is-2" role="radiogroup" aria-label="Players">
            <button role="radio" aria-checked={effectivePartySize === 1} className={`pc-opt ${effectivePartySize === 1 ? "is-active" : ""}`} onClick={() => setPartySize(1)}>
              <b>Solo</b>
              <small>Rs. {getStationRate(1, stationRates)}/hr</small>
            </button>
            <button role="radio" aria-checked={effectivePartySize === 2} disabled={capacity < 2} className={`pc-opt ${effectivePartySize === 2 ? "is-active" : ""}`} onClick={() => setPartySize(2)}>
              <b>With a friend</b>
              <small>{capacity < 2 ? `${station} is solo only` : `Rs. ${getStationRate(2, stationRates)}/hr`}</small>
            </button>
          </div>

          <p className="pc-label">How long</p>
          <div className="pc-grid is-4" role="radiogroup" aria-label="Duration">
            {DURATIONS.map((h) => (
              <button key={h} role="radio" aria-checked={hours === h} className={`pc-opt is-compact ${hours === h ? "is-active" : ""}`} onClick={() => setHours(h)}>
                <b>{formatDuration(h)}</b>
              </button>
            ))}
          </div>

          <div className="pc-summary">
            <div className="pc-summary-top">
              <div>
                <p className="pc-summary-label">{station} · {effectivePartySize === 2 ? "2 players" : "Solo"} · {formatDuration(hours)}</p>
                <p className="pc-price">
                  Rs. {price.toLocaleString()}
                  {quote.discounted && <s>Rs. {quote.base.toLocaleString()}</s>}
                </p>
              </div>
              {quote.discounted && <span className="pc-offer"><i className="fas fa-tag"></i> {quote.label}{timedNote}</span>}
            </div>
            <p className={`pc-avail is-${availability.tone}`}>
              <i className={`fas ${availability.icon}`}></i> {availability.text}
            </p>
            {otherOffers.length > 0 && (
              <p className="pc-also"><i className="fas fa-lightbulb"></i> Also on {dateLabel}: {otherOffers.map((o) => o.label).join(", ")}</p>
            )}
          </div>

          {busySession ? (
            <div className="pc-actions">
              <a href={waLink} target="_blank" rel="noreferrer" className="hp-btn is-wa"><i className="fab fa-whatsapp"></i> Book a later time</a>
              <a href={notifyLink} target="_blank" rel="noreferrer" className="hp-btn is-ghost"><i className="far fa-bell"></i> Notify me</a>
            </div>
          ) : (
            <a href={waLink} target="_blank" rel="noreferrer" className="hp-btn is-wa is-wide"><i className="fab fa-whatsapp"></i> Book on WhatsApp</a>
          )}
          <p className="pc-fine">Estimate only. We confirm your slot and price on WhatsApp.</p>
        </>
      ) : (
        <>
          <p className="pc-label">How long</p>
          <div className="pc-stepper">
            <button aria-label="Fewer hours" onClick={() => setEventHours((h) => Math.max(1, h - 0.5))} disabled={eventHours <= 1}><i className="fas fa-minus"></i></button>
            <span><b>{eventHours}</b> hours</span>
            <button aria-label="More hours" onClick={() => setEventHours((h) => Math.min(12, h + 0.5))}><i className="fas fa-plus"></i></button>
          </div>

          <div className="pc-summary">
            <p className="pc-summary-label">Birthday / party rate · Rs. {rates.eventPerHour.toLocaleString()}/hr · all stations</p>
            <p className="pc-price">Rs. {eventPrice.toLocaleString()}</p>
            <p className="pc-also">Final price depends on the size of the event. 15 minutes either side on the day is fine.</p>
          </div>

          <a href={waLink} target="_blank" rel="noreferrer" className="hp-btn is-wa is-wide"><i className="fab fa-whatsapp"></i> Ask about {dateLabel === "today" ? "today" : dateLabel}</a>
        </>
      )}
    </div>
  );
};

export default PriceCalculator;
