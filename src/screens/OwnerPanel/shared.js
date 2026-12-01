// Shared look for the owner panel modules.
export const rs = (n) => `Rs. ${Math.round(Number(n) || 0).toLocaleString()}`;

export const card = { background: "#121212", border: "1px solid #222", borderRadius: "15px", padding: "20px", height: "100%" };
export const panel = { background: "#0d0d0d", border: "1px solid #00d1b244", borderRadius: "20px" };
export const inputStyle = { background: "#252525", color: "white", border: "1px solid #444" };

// Runs a save, reporting success / failure through setMessage.
export const runSave = async (fn, { setSaving, setMessage, success }) => {
  setSaving(true);
  setMessage(null);
  try {
    await fn();
    setMessage({ text: success });
    return true;
  } catch (err) {
    console.error(err);
    setMessage({ error: true, text: "Save failed. Check your connection and try again." });
    return false;
  } finally {
    setSaving(false);
  }
};

export const ownerCss = `
  .owner-skeleton { background: linear-gradient(90deg, #1c1c1c 25%, #262626 50%, #1c1c1c 75%); background-size: 200% 100%; animation: owner-shimmer 1.2s infinite; border-radius: 6px; }
  @keyframes owner-shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
  .owner-chipset { display: flex; flex-wrap: wrap; gap: 6px; }
  .owner-chipset .button { margin: 0 !important; }
  .owner-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
  .owner-row > label { flex: 1; min-width: 140px; }
  .owner-panel select, .owner-panel input[type="time"], .owner-panel input[type="date"] { background: #252525; color: white; border: 1px solid #444; }
  .owner-panel input[type="time"], .owner-panel input[type="date"] { color-scheme: dark; }
  .owner-col { min-width: 0; }
`;
