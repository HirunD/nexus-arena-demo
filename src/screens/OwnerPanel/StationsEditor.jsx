import React, { useState } from "react";
import { MAX_CAPACITY, STATION_RATE_KEYS } from "../../config/stations";
import { normalizeStation, saveStations } from "../../hooks/useVenueConfig";
import { MoneyInput, SaveBar, Section, Toggle } from "./ui";
import { card, inputStyle, rs, runSave } from "./shared";

const RATE_LABELS = {
  hourlySolo: "Solo / hour",
  hourlyDouble: "Double / hour",
  halfHourSolo: "Solo / 30 min",
  halfHourDouble: "Double / 30 min",
};

// Editable copy of a station: prices as strings so a field can be blank
// (= use the venue-wide price), plus the name it was loaded with.
const toDraft = (s) => ({
  ...s,
  originalName: s.name,
  rates: Object.fromEntries(STATION_RATE_KEYS.map((k) => [k, s.rates[k] ? String(s.rates[k]) : ""])),
});

const validate = (list) => {
  if (list.length === 0) return "Keep at least one station.";
  const names = list.map((s) => s.name.trim().toLowerCase());
  if (names.some((n) => !n)) return "Every station needs a name.";
  if (new Set(names).size !== names.length) return "Two stations have the same name.";
  const badPrice = list.some((s) => STATION_RATE_KEYS.some((k) => s.rates[k] !== "" && !(Number(s.rates[k]) > 0)));
  if (badPrice) return "Station prices must be above 0, or left blank to use the default.";
  return "";
};

const StationsEditor = ({ stations, rates, loaded }) => {
  const [draft, setDraft] = useState(null); // null = showing live values
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  const list = draft ?? stations.map(toDraft);
  const dirty = draft !== null &&
    JSON.stringify(draft.map(normalizeStation)) !== JSON.stringify(stations.map(normalizeStation));
  const invalid = draft ? validate(draft) : "";

  const update = (i, patch) => {
    setMessage(null);
    setDraft(list.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  };
  const move = (i, dir) => {
    const next = [...list];
    [next[i], next[i + dir]] = [next[i + dir], next[i]];
    setDraft(next);
  };
  const remove = (i) => {
    if (!window.confirm(`Remove ${list[i].name || "this station"}? Past sales for it are kept.`)) return;
    setDraft(list.filter((_, j) => j !== i));
  };
  const add = () => setDraft([...list, toDraft({ name: "", capacity: 2, active: true, rates: {} })]);

  const save = async () => {
    const ok = await runSave(() => saveStations(list), {
      setSaving, setMessage,
      success: "Stations updated. The front desk and website now use these settings.",
    });
    if (ok) setDraft(null);
  };

  return (
    <Section
      title="Stations"
      subtitle="Each station can have its own prices. Leave a price blank to use the default price from the Prices tab. Closed stations disappear from booking but keep their history."
      actions={<button className="button is-small is-primary is-outlined" disabled={!loaded} onClick={add}>+ Add station</button>}
    >
      {!loaded && <p className="is-size-7 has-text-grey mb-3">Loading current stations…</p>}

      <div className="columns is-multiline">
        {list.map((s, i) => {
          const renamed = s.originalName && s.name.trim() && s.name.trim() !== s.originalName;
          return (
            <div key={i} className="column is-6 owner-col">
              <div style={{ ...card, borderColor: s.active ? "#222" : "#ff386055" }}>
                <div className="owner-row mb-3">
                  <input
                    className="input is-small has-text-weight-bold"
                    style={{ ...inputStyle, flex: 1, minWidth: 120 }}
                    placeholder="Station name"
                    value={s.name}
                    disabled={!loaded}
                    onChange={(e) => update(i, { name: e.target.value })}
                  />
                  <Toggle on={s.active} disabled={!loaded} labelOn="Open" labelOff="Closed"
                    onChange={(active) => update(i, { active })} />
                </div>
                {renamed && (
                  <p className="is-size-7 has-text-warning mb-3">
                    Renaming won't change past sales — they stay under "{s.originalName}".
                  </p>
                )}

                <div className="owner-row mb-3">
                  <label className="is-size-7 has-text-grey-light">Players at once</label>
                  <div className="buttons has-addons mb-0">
                    {Array.from({ length: MAX_CAPACITY }, (_, n) => n + 1).map((c) => (
                      <button key={c} type="button" disabled={!loaded}
                        className={`button is-small mb-0 ${s.capacity === c ? "is-primary" : "is-dark"}`}
                        onClick={() => update(i, { capacity: c })}>
                        {c === 1 ? "Solo only" : `Up to ${c}`}
                      </button>
                    ))}
                  </div>
                </div>

                {STATION_RATE_KEYS
                  .filter((k) => s.capacity >= 2 || !k.endsWith("Double"))
                  .map((k) => (
                    <div key={k} className="owner-row mb-2">
                      <label className="is-size-7 has-text-grey-light">{RATE_LABELS[k]}</label>
                      <MoneyInput
                        value={s.rates[k]}
                        disabled={!loaded}
                        placeholder={`Default ${rates[k]}`}
                        onChange={(v) => update(i, { rates: { ...s.rates, [k]: v } })}
                      />
                    </div>
                  ))}

                <div className="is-flex is-justify-content-space-between is-align-items-center mt-3" style={{ gap: 8 }}>
                  <span className="is-size-7 has-text-grey">
                    {STATION_RATE_KEYS.some((k) => s.rates[k]) ? "Custom prices" : `Default prices (${rs(rates.hourlySolo)}/hr solo)`}
                  </span>
                  <div className="buttons mb-0">
                    <button className="button is-small is-dark mb-0" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                    <button className="button is-small is-dark mb-0" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                    <button className="button is-small is-danger is-outlined mb-0" onClick={() => remove(i)}>Remove</button>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <SaveBar dirty={dirty} invalid={invalid} saving={saving} message={message}
        onSave={save} onUndo={() => { setDraft(null); setMessage(null); }} saveLabel="Save stations" />
    </Section>
  );
};

export default StationsEditor;
