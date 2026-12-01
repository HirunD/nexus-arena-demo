import React, { useState } from "react";
import { DEFAULT_RATES, ZERO_OK_RATES } from "../../config/stations";
import { saveRates } from "../../hooks/useVenueConfig";
import { MoneyInput, SaveBar, Section } from "./ui";
import { runSave } from "./shared";

// To give the owner a new price to control: add it to DEFAULT_RATES in
// src/config/stations.js, list it here, then read it from useVenueConfig().rates.
const RATE_FIELDS = [
  { group: "Default station prices — per hour", hint: "Used by every station that doesn't set its own.", fields: [
    { key: "hourlySolo", label: "Solo (1 player)" },
    { key: "hourlyDouble", label: "Double (2 players)" },
  ] },
  { group: "Default station prices — 30 minutes (flat)", fields: [
    { key: "halfHourSolo", label: "Solo (1 player)" },
    { key: "halfHourDouble", label: "Double (2 players)" },
  ] },
  { group: "Simulator & walk-ins", fields: [
    { key: "singleRace", label: "Single race" },
    { key: "quickCash1", label: "Quick walk-in (button 1)" },
    { key: "quickCash2", label: "Quick walk-in (button 2)" },
  ] },
  { group: "Membership", fields: [
    { key: "memberDiscount", label: "Member discount on bookings", suffix: "%", hint: "0 turns it off" },
    { key: "membershipFee", label: "Membership fee" },
    { key: "membershipDays", label: "Membership length", suffix: "days" },
  ] },
  { group: "Events", fields: [
    { key: "eventPerHour", label: "Birthday / event per hour" },
  ] },
];

const KEYS = Object.keys(DEFAULT_RATES);

const fieldError = (key, value) => {
  const n = Number(value);
  if (value === "" || !Number.isFinite(n)) return true;
  if (key === "memberDiscount") return n < 0 || n > 100;
  return ZERO_OK_RATES.includes(key) ? n < 0 : n <= 0;
};

const GeneralPrices = ({ rates, loaded }) => {
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const editing = draft ?? rates;
  const dirty = draft !== null && KEYS.some((k) => Number(draft[k]) !== rates[k]);
  const invalid = draft !== null && KEYS.some((k) => fieldError(k, draft[k]))
    ? "Every price must be a number above 0 (member discount: 0–100%)."
    : "";

  const save = async () => {
    const payload = Object.fromEntries(KEYS.map((k) => [k, Number(draft[k])]));
    const ok = await runSave(() => saveRates(payload), {
      setSaving, setMessage,
      success: "Prices updated. The website, front desk and membership signup now use them.",
    });
    if (ok) setDraft(null);
  };

  return (
    <Section
      title="Prices & membership"
      subtitle="Changes apply instantly everywhere. Past sessions keep the price they were charged."
    >
      {!loaded && <p className="is-size-7 has-text-grey mb-3">Loading current prices…</p>}
      <div className="columns is-multiline">
        {RATE_FIELDS.map((group) => (
          <div key={group.group} className="column is-6 owner-col">
            <p className="heading has-text-primary mb-1">{group.group}</p>
            {group.hint && <p className="is-size-7 has-text-grey mb-3">{group.hint}</p>}
            {group.fields.map((f) => (
              <div key={f.key} className="owner-row mb-3">
                <label className="is-size-7 has-text-grey-light">
                  {f.label}
                  {f.hint && <span className="has-text-grey"> ({f.hint})</span>}
                </label>
                <MoneyInput
                  suffix={f.suffix ?? "Rs"}
                  disabled={!loaded}
                  value={editing[f.key]}
                  onChange={(v) => { setMessage(null); setDraft({ ...editing, [f.key]: v }); }}
                />
              </div>
            ))}
          </div>
        ))}
      </div>

      <SaveBar dirty={dirty} invalid={invalid} saving={saving} message={message}
        onSave={save} onUndo={() => { setDraft(null); setMessage(null); }} saveLabel="Save prices" />
    </Section>
  );
};

export default GeneralPrices;
