import React from "react";
import "./style.css";

const NavBar = () => {
    return (
        <nav className="navbar is-fixed-top glass-nav" role="navigation" aria-label="main navigation">
            <div className="container">
                <div className="navbar-brand">
                    <a className="navbar-item" href={import.meta.env.BASE_URL}>
                        <img
                            src={`${import.meta.env.BASE_URL}logo.svg`}
                            alt="NEXUS Gaming Arena"
                            style={{ maxHeight: '40px' }}
                        />
                    </a>
                </div>
            </div>
        </nav>
    );
};

export default NavBar;