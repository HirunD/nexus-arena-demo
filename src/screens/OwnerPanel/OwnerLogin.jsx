import React, { useState } from "react";
import { inputStyle } from "./shared";

const OwnerLogin = ({ onUnlock }) => {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  return (
    <div className="section" style={{ background: "#050505", minHeight: "100vh", display: "flex", alignItems: "center" }}>
      <form
        className="box"
        style={{ width: "100%", maxWidth: "400px", margin: "auto", background: "#1a1a1a", border: "1px solid #333" }}
        onSubmit={(e) => {
          e.preventDefault();
          const ownerPassword = import.meta.env.VITE_OWNER_PASSWORD;
          if (ownerPassword && password === ownerPassword) onUnlock();
          else setError("Incorrect password.");
        }}
      >
        <div className="has-text-centered mb-5">
          <h1 className="title is-4 has-text-white">Owner Access</h1>
          <p className="subtitle is-7 has-text-grey">Dashboard, stations, offers &amp; prices</p>
        </div>
        {error && <div className="notification is-danger is-light py-2 is-size-7">{error}</div>}
        <input
          className="input mb-4"
          style={inputStyle}
          type="password"
          placeholder="Owner password"
          autoFocus
          value={password}
          onChange={(e) => { setPassword(e.target.value); setError(""); }}
        />
        <button className="button is-primary is-fullwidth has-text-weight-bold">Unlock</button>
      </form>
    </div>
  );
};

export default OwnerLogin;
