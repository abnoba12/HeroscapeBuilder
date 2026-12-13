import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import InstallApp from "../Pwa/InstallApp";
import UnitSearch from "../UnitSearch/UnitSearch";
import { getUser, hasRole, isAuthenticated } from "../../services/authService";
import { MY_ARMY_CHANGED_EVENT, getMyUnitCount } from "../../services/my_army-service";
import { useHasAccountFlag } from "../../services/local-db/use-has-account-flag";

const isDataPath = (path: string) => ["/data", "/units", "/species", "/generals", "/sets", "/power-ranking"].some(prefix => path.startsWith(prefix));

const Sidebar: React.FC = () => {
    const [isOpen, setIsOpen] = useState<boolean>(false); // Tracks if sidebar is open
    const [activeMenu, setActiveMenu] = useState<string | null>(null); // Tracks which menu is expanded
    const [mapsOpen, setMapsOpen] = useState<boolean>(false); // Maps sub-menu inside Game Play
    const location = useLocation(); // Get the current location
    // Re-checked on navigation so registering or logging in updates the menu.
    const hasAccountFlag = useHasAccountFlag(location.pathname);
    const [hasArmyUnits, setHasArmyUnits] = useState<boolean>(false); // ArmyBuilders need at least one unit in My Army
    const [armyVersion, setArmyVersion] = useState<number>(0); // Bumped when My Army is saved

    useEffect(() => {
        const onArmyChanged = () => setArmyVersion(version => version + 1);
        window.addEventListener(MY_ARMY_CHANGED_EVENT, onArmyChanged);
        return () => window.removeEventListener(MY_ARMY_CHANGED_EVENT, onArmyChanged);
    }, []);

    // Re-checked on navigation (covers login/logout) and after My Army changes.
    useEffect(() => {
        let cancelled = false;
        getMyUnitCount()
            .then(count => { if (!cancelled) setHasArmyUnits(count > 0); })
            .catch(() => { if (!cancelled) setHasArmyUnits(false); });
        return () => { cancelled = true; };
    }, [location.pathname, armyVersion]);

    const toggleSidebar = (): void => {
        setIsOpen(!isOpen);
    };

    const getColor = (): string => {
        if (location.pathname.startsWith("/army-cards")) {
            return "green";
        }
        if (isDataPath(location.pathname)) {
            return "blue";
        }
        if (location.pathname.startsWith("/game-play") || location.pathname.startsWith("/maps")) {
            return "purple";
        }
        if (location.pathname.startsWith("/my-heroscape")) {
            return "gold";
        }
        return "black";
    };

    // Automatically expand the parent menu if on a child route
    useEffect(() => {
        if (location.pathname.startsWith("/army-cards")) {
            setActiveMenu("army-cards");
        } else if (isDataPath(location.pathname)) {
            setActiveMenu("data");
        } else if (location.pathname.startsWith("/game-play") || location.pathname.startsWith("/maps")) {
            setActiveMenu("game-play");
            if (location.pathname.startsWith("/maps")) {
                setMapsOpen(true);
            }
        } else if (location.pathname.startsWith("/my-heroscape")) {
            setActiveMenu("my-heroscape");
        }
    }, [location.pathname]);

    const toggleSubmenu = (menuName: string): void => {
        if (activeMenu === menuName) {
            setActiveMenu(null); // Close the active menu
        } else {
            setActiveMenu(menuName); // Open the clicked menu
        }
    };
    return (
        <div className="navbar">
            <div className={`navbar-inner ${isOpen ? "nav-open" : ""}`}>
                <button type="button" className={`navbar-toggle ${isOpen ? "toggled" : ""}`} onClick={toggleSidebar} >
                    <span className="icon-bar bar1"></span>
                    <span className="icon-bar bar2"></span>
                    <span className="icon-bar bar3"></span>
                </button>
                <div className='sidebar' data-color={getColor()} data-active-color="info">
                    <div className="logo">
                        <a href="/" className="simple-text logo-mini">
                            <div className="logo-img"><img src="/assets/img/logo.webp" alt="Heroscape Builder logo" /></div>
                        </a>
                        <a href="/" className="simple-text logo-normal">Heroscape Builder</a>
                    </div>
                    <div className="sidebar-wrapper ps">
                        <UnitSearch onNavigate={() => setIsOpen(false)} />
                        <ul className="nav sidebar-links">
                            <li className={`nav-item ${activeMenu === 'user' ? 'active' : ''}`}>
                                <a href="#!" onClick={() => toggleSubmenu('user')}>
                                    <p>
                                        User
                                        {isAuthenticated() && (
                                            <>
                                                <span> - {getUser()?.email?.toString()}</span>
                                            </>
                                        )}
                                    </p>
                                </a>
                                {activeMenu === 'user' && (
                                    <ul className="submenu">
                                        {!isAuthenticated() && (
                                            <>
                                                <li><Link to="/user/Register" onClick={toggleSidebar}>Register</Link></li>
                                                <li><Link to="/user/Login" onClick={toggleSidebar}>Login</Link></li>
                                            </>
                                        )}
                                        {isAuthenticated() && (
                                            <>
                                                <li><Link to="/user/profile" onClick={toggleSidebar}>Profile</Link></li>
                                                <li><Link to="/user/Logout" onClick={toggleSidebar}>Logout</Link></li>
                                            </>
                                        )}
                                    </ul>
                                )}
                            </li>
                            <li className={`nav-item ${activeMenu === 'army-cards' ? 'active' : ''}`}>
                                <a href="#!" onClick={() => toggleSubmenu('army-cards')}><p>Army Cards</p></a>
                                {activeMenu === 'army-cards' && (
                                    <ul className="submenu">
                                        <li><Link to="/army-cards/standard" onClick={toggleSidebar}>Standard Cards</Link></li>
                                        <li><Link to="/army-cards/threebyfive" onClick={toggleSidebar}>3x5 Index Cards</Link></li>
                                        <li><Link to="/army-cards/playingcard" onClick={toggleSidebar}>Playing Cards</Link></li>
                                        <li><Link to="/army-cards/printing" onClick={toggleSidebar}>Printing Cards</Link></li>
                                        {hasRole("Admin") && (
                                            <li><Link to="/army-cards/standard/upload" onClick={toggleSidebar}>Upload Standard Card PDF</Link></li>
                                        )}
                                    </ul>
                                )}
                            </li>
                            <li className={`nav-item ${activeMenu === 'data' ? 'active' : ''}`}>
                                <a href="#!" onClick={() => toggleSubmenu('data')}><p>Data</p></a>
                                {activeMenu === 'data' && (
                                    <ul className="submenu">
                                        <li><Link to="/data/unit-data" onClick={toggleSidebar}>Unit Data</Link></li>
                                        <li><Link to="/species" onClick={toggleSidebar}>Species</Link></li>
                                        <li><Link to="/generals" onClick={toggleSidebar}>Generals</Link></li>
                                        <li><Link to="/sets" onClick={toggleSidebar}>Sets</Link></li>
                                        <li><Link to="/power-ranking" onClick={toggleSidebar}>Power Ranking</Link></li>
                                        {hasRole("Admin") && (
                                            <li><Link to="/power-ranking/balance" onClick={toggleSidebar}>Power vs. Points</Link></li>
                                        )}
                                    </ul>
                                )}
                            </li>
                            {(isAuthenticated() || hasAccountFlag === false) && (
                                <li className={`nav-item ${activeMenu === 'my-heroscape' ? 'active' : ''}`}>
                                    <a href="#!" onClick={() => toggleSubmenu('my-heroscape')}><p>My Heroscape</p></a>
                                    {activeMenu === 'my-heroscape' && (
                                        <ul className="submenu">
                                            <li><Link to="/my-heroscape/my-army" onClick={toggleSidebar}>My Collection</Link></li>
                                            <li><Link to="/my-heroscape/army-stats" onClick={toggleSidebar}>My Collection Stats</Link></li>
                                            <li><Link to="/my-heroscape/my-terrain" onClick={toggleSidebar}>My Terrain</Link></li>
                                            {hasArmyUnits && (
                                                <li><Link to="/my-heroscape/armybuilder" onClick={toggleSidebar}>My Armies</Link></li>
                                            )}
                                        </ul>
                                    )}
                                </li>
                            )}
                            <li className={`nav-item ${activeMenu === 'game-play' ? 'active' : ''}`}>
                                <a href="#!" onClick={() => toggleSubmenu('game-play')}><p>Game Play</p></a>
                                {activeMenu === 'game-play' && (
                                    <ul className="submenu">
                                        <li><Link to="/game-play/game-play-calc" onClick={toggleSidebar}>Game Play Calculator</Link></li>
                                        {hasRole("Admin") ? (
                                            <li>
                                                <a href="#!" onClick={() => setMapsOpen(open => !open)}>Maps</a>
                                                {mapsOpen && (
                                                    <ul className="submenu" style={{ paddingLeft: "1rem" }}>
                                                        <li><Link to="/maps" onClick={toggleSidebar}>Browse Maps</Link></li>
                                                        <li><Link to="/maps/upload" onClick={toggleSidebar}>Upload Map</Link></li>
                                                    </ul>
                                                )}
                                            </li>
                                        ) : (
                                            <li><Link to="/maps" onClick={toggleSidebar}>Maps</Link></li>
                                        )}
                                    </ul>
                                )}
                            </li>
                            <InstallApp />
                        </ul>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Sidebar;
