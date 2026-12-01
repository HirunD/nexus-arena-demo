import React, { useEffect, useState } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import AOS from "aos";
import HomePage from "./screens/HomePage";
import LoginPage from "./screens/LoginPage";
import SignUpPage from "./screens/SignUp";
import AdminPanel from "./screens/AdminPanel";
import PlayerReport from "./screens/PlayerReport";
import AnalyticsPage from "./screens/Analytics";
import RevenueDashboard from "./screens/RevenueDashboard/RevenueDashboard";
import Leaderboard from "./screens/Leaderboard/Leaderboard";
import OwnerPanel from "./screens/OwnerPanel";

import "./App.css";
import AdminReservations from "./screens/AdminReservations";
import TransactionsPage from "./screens/TransactionsPage";
import PlayersList from "./screens/PlayerList";
import MembershipSignup from "./screens/MembershipSignup";
import ProfileBlast from "./screens/ProfileBlast";
import EventBilling from "./screens/EventBilling";

const App = () => {
    const [isLoading, setIsLoading] = useState(true);
    const [isFading, setIsFading] = useState(false);

    useEffect(() => {
        AOS.init();

        // Short branded splash (kept brief so demos don't stall on every reload)
        const timer = setTimeout(() => {
            setIsFading(true); // Start the fade-out animation
            setTimeout(() => setIsLoading(false), 400); // Remove from DOM after animation
        }, 900);

        return () => clearTimeout(timer);
    }, []);

    return (
        <>
            {/* PRELOADER SECTION */}
            {isLoading && (
                <div className={`preloader ${isFading ? "fade-out" : ""}`}>
                    <img src={`${import.meta.env.BASE_URL}logo.svg`} alt="Loading NEXUS Gaming Arena" className="animate__animated animate__pulse animate__infinite" />
                </div>
            )}

            {/* MAIN APP CONTENT */}
            <div className={`app-content ${!isLoading ? "content-visible" : ""}`}>
                <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "") || "/"}>
                    <Routes>
                        <Route path="/" element={<HomePage />} />
                        <Route path="/signup" element={<SignUpPage />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/admin" element={<AdminPanel />} />
                        <Route path="/owner" element={<OwnerPanel />} />
                        <Route path="/reserve" element={<AdminReservations />} />
                        <Route path="/report/:uid" element={<PlayerReport />} />
                        <Route path="/admin/analytics" element={<AnalyticsPage />} />
                        <Route path="/revenue" element={<RevenueDashboard />} />
                        <Route path="/leaderboard" element={<Leaderboard />} />
                        <Route path="/admin/transaction" element={<TransactionsPage />} />
                        <Route path="/users" element={<PlayersList />} />
                        <Route path="/members" element={<MembershipSignup />} />
                        <Route path="/blast" element={<ProfileBlast />} />
                        <Route path="/eventbilling" element={<EventBilling />} />
                    </Routes>
                </BrowserRouter>
            </div>
        </>
    );
};

export default App;