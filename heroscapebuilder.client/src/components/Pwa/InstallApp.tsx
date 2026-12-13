import React, { useState, useSyncExternalStore } from "react";
import { Link } from "react-router-dom";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { isAuthenticated } from "../../services/authService";
import { INSTALL_CHANGED_EVENT, clearInstallPrompt, getInstallPrompt, isIos, isStandalone } from "../../services/pwa";

const subscribe = (onChange: () => void) => {
    window.addEventListener(INSTALL_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(INSTALL_CHANGED_EVENT, onChange);
};

/** Sidebar entry for installing the site as an app. Shown only where installing is possible. */
const InstallApp: React.FC = () => {
    const prompt = useSyncExternalStore(subscribe, getInstallPrompt);
    const [showIosHelp, setShowIosHelp] = useState(false);

    if (isStandalone() || (!prompt && !isIos())) return null;

    const install = async () => {
        if (!prompt) {
            setShowIosHelp(true);
            return;
        }
        await prompt.prompt();
        clearInstallPrompt(); // A prompt can only be used once.
    };

    return (
        <li className="nav-item">
            <a href="#!" onClick={() => void install()}><p>Install app</p></a>
            <Dialog open={showIosHelp} onClose={() => setShowIosHelp(false)}>
                <DialogTitle>Install Heroscape Builder</DialogTitle>
                <DialogContent>
                    <p>Tap the Share button in your browser, then choose <strong>Add to Home Screen</strong>.</p>
                    {!isAuthenticated() && (
                        <p>
                            The installed app keeps its own storage, so anything you've saved here without an account
                            won't appear in it. <Link to="/user/register" onClick={() => setShowIosHelp(false)}>Sign up</Link> first
                            to take it with you.
                        </p>
                    )}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setShowIosHelp(false)}>Close</Button>
                </DialogActions>
            </Dialog>
        </li>
    );
};

export default InstallApp;
