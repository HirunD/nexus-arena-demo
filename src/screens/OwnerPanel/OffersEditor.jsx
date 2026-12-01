import React, { useState } from "react";
import { effectiveRates, formatHours, getStationPrice } from "../../config/stations";
import {
  APPLIES_TO, AUDIENCES, COMMON_DURATIONS, DAY_LABELS, OFFER_KINDS, OFFER_TEMPLATES,
  applyOffer, describeOffer, newOffer, normalizeOffer, offerStatus,
} from "../../config/offers";
import { saveOffers, turnOffLegacyPromo } from "../../hooks/useVenueConfig";
import { MoneyInput, Section, Toggle } from "./ui";
import { card, inputStyle, rs, runSave } from "./shared";

const STATUS_TAGS = {
  live: ["is-success", "Live"],
  scheduled: ["is-info", "Scheduled"],
  expired: ["is-dark", "Ended"],
  off: ["is-dark", "Off"],
};

// Segmented single choice from a { value: label } map.
const Choice = ({ options, value, onChange }) => (
  <div className="owner-chipset">
    {Object.entries(options).map(([k, label]) => (
      <button key={k} type="button" className={`button is-small ${String(value) === k ? "is-primary" : "is-dark"}`}
        onClick={() => onChange(k)}>
        {label}
      </button>
    ))}
  </div>
);

// Multi-select chips; nothing selected = "any".
const Chips = ({ items, selected, onChange, anyLabel }) => (
  <div className="owner-chipset">
    <button type="button" className={`button is-small ${selected.length === 0 ? "is-primary" : "is-dark"}`}
      onClick={() => onChange([])}>
      {anyLabel}
    </button>
    {items.map(({ value, label }) => {
      const on = selected.includes(value);
      return (
        <button key={String(value)} type="button" className={`button is-small ${on ? "is-primary" : "is-dark"}`}
          onClick={() => onChange(on ? selected.filter((v) => v !== value) : [...selected, value])}>
          {label}
        </button>
      );
    })}
  </div>
);

const Field = ({ label, hint, children }) => (
  <div className="mb-4">
    <p className="is-size-7 has-text-grey-light mb-2">
      {label}{hint && <span className="has-text-grey"> — {hint}</span>}
    </p>
    {children}
  </div>
);

const validate = (o) => {
  if (!o.label.trim()) return "Give the offer a name (shown to staff and on receipts).";
  if (!(Number(o.value) > 0)) return "Enter the discount amount.";
  if (o.kind === "percent" && Number(o.value) > 100) return "A percentage can't be more than 100.";
  if (o.startDate && o.endDate && o.endDate < o.startDate) return "The end date is before the start date.";
  return "";
};

// A few example prices so the owner sees what the offer actually does.
const previewRows = (o, stations, rates) => {
  const targets = (o.stations.length ? stations.filter((s) => o.stations.includes(s.name)) : stations).slice(0, 3);
  if (o.appliesTo === "race") return [{ label: "Single race", base: rates.singleRace }];
  const party = o.partySize === "any" ? 1 : o.partySize;
  const hours = o.durations[0] ?? 1;
  return targets.map((s) => ({
    label: `${s.name} · ${party === 2 ? "Double" : "Solo"} · ${formatHours(hours)}`,
    base: getStationPrice(Math.min(party, s.capacity), hours, effectiveRates(s, rates)),
  }));
};

const OfferForm = ({ initial, stations, rates, onSave, onCancel, saving }) => {
  const [o, setO] = useState(initial);
  const isNew = !initial.label;
  const [customHours, setCustomHours] = useState("");
  const set = (patch) => setO((prev) => ({ ...prev, ...patch }));
  const error = validate(o);
  const normalized = normalizeOffer(o);

  const durationItems = [...new Set([...COMMON_DURATIONS, ...o.durations])]
    .sort((a, b) => a - b)
    .map((h) => ({ value: h, label: formatHours(h) }));

  return (
    <div style={{ ...card, borderColor: "#00d1b2" }} className="mb-5">
      {isNew && (
        <Field label="Quick start" hint="optional, fills the form for you">
          <div className="owner-chipset">
            {OFFER_TEMPLATES.filter((t) => t.name !== "Blank").map((t) => (
              <button key={t.name} type="button" className="button is-small is-dark"
                onClick={() => setO(newOffer({ ...t.offer, id: o.id }))}>
                {t.name}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field label="Offer name">
        <input className="input is-small" style={inputStyle} placeholder="e.g. Happy hour" value={o.label}
          onChange={(e) => set({ label: e.target.value })} autoFocus />
      </Field>

      <Field label="Discount">
        <div className="owner-row">
          <Choice options={OFFER_KINDS} value={o.kind} onChange={(kind) => set({ kind })} />
          <MoneyInput width={130} value={o.value} suffix={o.kind === "percent" ? "%" : "Rs"}
            onChange={(value) => set({ value })} />
        </div>
        {o.kind === "price" && (
          <p className="is-size-7 has-text-grey mt-2">
            The total charged for the booking. Pick a duration below so it's clear what the price covers.
          </p>
        )}
      </Field>

      <Field label="Applies to">
        <Choice options={APPLIES_TO} value={o.appliesTo} onChange={(appliesTo) => set({ appliesTo })} />
      </Field>

      <Field label="Stations">
        <Chips anyLabel="All stations" selected={o.stations} onChange={(v) => set({ stations: v })}
          items={stations.map((s) => ({ value: s.name, label: s.active ? s.name : `${s.name} (closed)` }))} />
      </Field>

      {o.appliesTo !== "race" && (
        <>
          <Field label="Party size">
            <Choice options={{ any: "Any", 1: "Solo", 2: "Double" }} value={o.partySize}
              onChange={(v) => set({ partySize: v === "any" ? "any" : Number(v) })} />
          </Field>

          <Field label="Durations" hint="extra durations show up as package buttons at the front desk">
            <div className="owner-row">
              <Chips anyLabel="Any length" selected={o.durations} items={durationItems}
                onChange={(v) => set({ durations: v })} />
              <div className="field has-addons mb-0">
                <div className="control">
                  <input className="input is-small" style={{ ...inputStyle, width: 80 }} type="number" min="0.25" step="0.25"
                    placeholder="hrs" value={customHours} onChange={(e) => setCustomHours(e.target.value)} />
                </div>
                <div className="control">
                  <button type="button" className="button is-small is-dark" onClick={() => {
                    const h = Number(customHours);
                    if (h > 0 && !o.durations.includes(h)) set({ durations: [...o.durations, h] });
                    setCustomHours("");
                  }}>Add</button>
                </div>
              </div>
            </div>
          </Field>
        </>
      )}

      <Field label="Days">
        <Chips anyLabel="Every day" selected={o.days} onChange={(v) => set({ days: v })}
          items={DAY_LABELS.map((label, value) => ({ value, label }))} />
      </Field>

      <div className="columns mb-0">
        <div className="column owner-col">
          <Field label="Time of day" hint="blank = all day">
            <div className="owner-row">
              <input className="input is-small" type="time" style={{ width: 120 }} value={o.startTime}
                onChange={(e) => set({ startTime: e.target.value })} />
              <span className="is-size-7 has-text-grey">to</span>
              <input className="input is-small" type="time" style={{ width: 120 }} value={o.endTime}
                onChange={(e) => set({ endTime: e.target.value })} />
            </div>
          </Field>
        </div>
        <div className="column owner-col">
          <Field label="Dates" hint="blank = no limit">
            <div className="owner-row">
              <input className="input is-small" type="date" style={{ width: 150 }} value={o.startDate}
                onChange={(e) => set({ startDate: e.target.value })} />
              <span className="is-size-7 has-text-grey">to</span>
              <input className="input is-small" type="date" style={{ width: 150 }} value={o.endDate}
                onChange={(e) => set({ endDate: e.target.value })} />
            </div>
          </Field>
        </div>
      </div>

      <Field label="Who gets it" hint="members always get the better of this or their member discount">
        <Choice options={AUDIENCES} value={o.audience} onChange={(audience) => set({ audience })} />
      </Field>

      {!error && (
        <div className="mb-4 p-3" style={{ background: "#0a1f1c", borderRadius: 10 }}>
          <p className="is-size-7 has-text-grey mb-1">{describeOffer(normalized)}</p>
          {previewRows(normalized, stations, rates).map((r) => (
            <p key={r.label} className="is-size-7 has-text-white">
              {r.label}: <s className="has-text-grey">{rs(r.base)}</s> → <b className="has-text-primary">{rs(applyOffer(normalized, r.base))}</b>
            </p>
          ))}
        </div>
      )}

      {error && <p className="is-size-7 has-text-danger mb-3">{error}</p>}
      <div className="buttons">
        <button className={`button is-primary has-text-weight-bold ${saving ? "is-loading" : ""}`} disabled={!!error || saving}
          onClick={() => onSave(normalized)}>
          Save offer
        </button>
        <button className="button is-dark" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </div>
  );
};

const OffersEditor = ({ offers, stations, rates, loaded }) => {
  const [editing, setEditing] = useState(null); // offer being edited / created
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const legacy = offers.find((o) => o.legacy);
  const list = offers.filter((o) => !o.legacy);

  const persist = (next, success) => runSave(() => saveOffers(next), { setSaving, setMessage, success });

  const upsert = async (offer) => {
    const exists = list.some((o) => o.id === offer.id);
    const next = exists ? list.map((o) => (o.id === offer.id ? offer : o)) : [offer, ...list];
    if (await persist(next, `"${offer.label}" saved.`)) setEditing(null);
  };

  const start = (template) => {
    setMessage(null);
    setEditing(newOffer(template));
  };

  return (
    <Section
      title="Offers"
      subtitle="Build any deal: % off, Rs off or a fixed package price, limited by station, party size, length, day, time, dates or members. If several offers fit a booking, the customer gets the cheapest one — they never stack."
      actions={!editing && (
        <button className="button is-small is-primary" disabled={!loaded} onClick={() => start({})}>
          + New offer
        </button>
      )}
    >
      {editing && (
        <OfferForm key={editing.id} initial={editing} stations={stations} rates={rates} saving={saving}
          onSave={upsert} onCancel={() => setEditing(null)} />
      )}

      {message && <p className={`is-size-7 mb-3 ${message.error ? "has-text-danger" : "has-text-success"}`}>{message.text}</p>}

      {legacy && (
        <div style={{ ...card, borderColor: "#ff386088" }} className="mb-3">
          <div className="owner-row">
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="has-text-white has-text-weight-bold">{legacy.label} <span className="tag is-danger ml-1">Live</span></p>
              <p className="is-size-7 has-text-grey">Old promo switch — {describeOffer(legacy)}. Replace it with a new offer if you want to keep it.</p>
            </div>
            <button className="button is-small is-dark" onClick={() => turnOffLegacyPromo().catch(() => alert("Could not turn off the promo."))}>
              Turn off
            </button>
          </div>
        </div>
      )}

      {loaded && list.length === 0 && !editing && (
        <p className="is-size-7 has-text-grey">No offers yet. Click "New offer" to create one.</p>
      )}

      {list.map((o) => {
        const status = offerStatus(o);
        const [tagClass, tagText] = STATUS_TAGS[status];
        return (
          <div key={o.id} style={{ ...card, opacity: status === "live" ? 1 : 0.7 }} className="mb-3">
            <div className="owner-row">
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="has-text-white has-text-weight-bold">
                  {o.label} <span className={`tag ${tagClass} ml-1`}>{tagText}</span>
                </p>
                <p className="is-size-7 has-text-grey">{describeOffer(o)}</p>
              </div>
              <div className="buttons mb-0">
                <Toggle on={o.active} disabled={saving}
                  onChange={(active) => persist(list.map((x) => (x.id === o.id ? { ...x, active } : x)),
                    `"${o.label}" turned ${active ? "on" : "off"}.`)} />
                <button className="button is-small is-dark mb-0" disabled={saving} onClick={() => { setMessage(null); setEditing(o); }}>Edit</button>
                <button className="button is-small is-dark mb-0" disabled={saving}
                  onClick={() => start({ ...o, id: undefined, label: `${o.label} (copy)`, active: false })}>
                  Duplicate
                </button>
                <button className="button is-small is-danger is-outlined mb-0" disabled={saving}
                  onClick={() => window.confirm(`Delete "${o.label}"?`) &&
                    persist(list.filter((x) => x.id !== o.id), `"${o.label}" deleted.`)}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </Section>
  );
};

export default OffersEditor;
