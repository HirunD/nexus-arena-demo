import React, { useMemo, useState } from "react";
import useVenueConfig from "../../hooks/useVenueConfig";
import OwnerLogin from "./OwnerLogin";
import Dashboard from "./Dashboard";
import StationsEditor from "./StationsEditor";
import OffersEditor from "./OffersEditor";
import GeneralPrices from "./GeneralPrices";
import useOwnerStats from "./useOwnerStats";
import { ownerCss } from "./shared";

// Owner-only page, gated by its own password (VITE_OWNER_PASSWORD),
// separate from the shop manager's /admin. Everything sits on one scrolling
// page (no tabs) so nothing is hidden: dashboard, then each editor module.
// To add a section, write a self-contained component and render it below.
const SESSION_KEY = "ownerAuth";

const readSession = (key) => {
  try { return sessionStorage.getItem(key); } catch { return null; }
};
const writeSession = (key, value) => {
  try { value ? sessionStorage.setItem(key, value) : sessionStorage.removeItem(key); } catch { /* ignore */ }
};

const OwnerPanel = () => {
  const [isOwner, setIsOwner] = useState(() => readSession(SESSION_KEY) === "true");

  const venue = useVenueConfig();
  // Revenue is grouped under every station ever configured, open or not.
  const stationNames = useMemo(() => venue.stations.map((s) => s.name), [venue.stations]);
  const activeNames = useMemo(() => venue.activeStations.map((s) => s.name), [venue.activeStations]);
  const owner = useOwnerStats(isOwner, stationNames);

  if (!isOwner) return <OwnerLogin onUnlock={() => { writeSession(SESSION_KEY, "true"); setIsOwner(true); }} />;

  const lock = () => { writeSession(SESSION_KEY, null); setIsOwner(false); };

  return (
    <section className="section owner-panel" style={{ background: "#050505", minHeight: "100vh", color: "white", padding: "1.5rem 1rem" }}>
      <style>{ownerCss}</style>
      <div className="container" style={{ maxWidth: "1100px" }}>
        <div className="level is-mobile mb-4">
          <div className="level-left">
            <div>
              <h1 className="title is-3 has-text-white mb-1">Owner Dashboard</h1>
              <p className="subtitle is-6 has-text-primary">NEXUS Gaming Arena</p>
            </div>
          </div>
          <div className="level-right">
            <a className="button is-primary is-small mr-2 has-text-weight-bold" href={`${import.meta.env.BASE_URL}admin/analytics`}>📊 Full analytics</a>
            <button className="button is-dark is-small" onClick={lock}>🔒 Lock</button>
          </div>
        </div>

        {venue.error && <p className="is-size-7 has-text-warning mb-3">{venue.error}</p>}

        <Dashboard {...owner} stationCount={activeNames.length} />
        <OffersEditor offers={venue.offers} stations={venue.stations} rates={venue.rates} loaded={venue.loaded} />
        <StationsEditor stations={venue.stations} rates={venue.rates} loaded={venue.loaded} />
        <GeneralPrices rates={venue.rates} loaded={venue.loaded} />
      </div>
    </section>
  );
};

export default OwnerPanel;
