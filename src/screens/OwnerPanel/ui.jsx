import React from "react";
import { card, inputStyle, panel } from "./shared";

export const Stat = ({ label, value, sub, color = "has-text-white", loading }) => (
  <div style={card}>
    <p className="heading has-text-grey">{label}</p>
    {loading ? (
      <div className="owner-skeleton" style={{ height: 32, width: "70%", marginBottom: 8 }} />
    ) : (
      <p className={`title is-3 ${color} mb-2`}>{value}</p>
    )}
    {sub && !loading && <p className="is-size-7 has-text-grey-light">{sub}</p>}
  </div>
);

export const Section = ({ title, subtitle, actions, children }) => (
  <div className="box mt-5" style={panel}>
    <div className="is-flex is-justify-content-space-between is-align-items-flex-start mb-4" style={{ gap: 12, flexWrap: "wrap" }}>
      <div style={{ minWidth: 0 }}>
        <h2 className="title is-4 has-text-white mb-1">{title}</h2>
        {subtitle && <p className="is-size-7 has-text-grey">{subtitle}</p>}
      </div>
      {actions && <div className="buttons mb-0">{actions}</div>}
    </div>
    {children}
  </div>
);

// Rs-prefixed number input. Empty string is allowed so a field can mean
// "use the default"; the caller validates.
export const MoneyInput = ({ value, onChange, placeholder, disabled, width = 150, suffix = "Rs" }) => (
  <div className="control has-icons-left" style={{ width }}>
    <input
      className="input is-small"
      style={inputStyle}
      type="number"
      min="0"
      inputMode="decimal"
      placeholder={placeholder}
      disabled={disabled}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
    />
    <span className="icon is-small is-left has-text-grey is-size-7">{suffix}</span>
  </div>
);

export const Toggle = ({ on, onChange, labelOn = "On", labelOff = "Off", disabled }) => (
  <button
    type="button"
    disabled={disabled}
    className={`button is-small is-rounded ${on ? "is-success" : "is-dark"}`}
    onClick={() => onChange(!on)}
    aria-pressed={on}
  >
    {on ? labelOn : labelOff}
  </button>
);

// Save / Undo row with a status message, used by every editor.
export const SaveBar = ({ dirty, invalid, saving, message, onSave, onUndo, saveLabel = "Save changes" }) => (
  <>
    {invalid && <p className="is-size-7 has-text-danger mb-3">{invalid}</p>}
    {message && <p className={`is-size-7 mb-3 ${message.error ? "has-text-danger" : "has-text-success"}`}>{message.text}</p>}
    <div className="buttons">
      <button className={`button is-primary has-text-weight-bold ${saving ? "is-loading" : ""}`}
        disabled={!dirty || !!invalid || saving} onClick={onSave}>
        {saveLabel}
      </button>
      <button className="button is-dark" disabled={!dirty || saving} onClick={onUndo}>
        Undo changes
      </button>
    </div>
  </>
);
