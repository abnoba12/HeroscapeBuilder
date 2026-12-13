import React, { useEffect } from "react";
import { Alert, Button, Snackbar } from "@mui/material";
import { useRegisterSW } from "virtual:pwa-register/react";
import { isAuthenticated } from "../../services/authService";
import { useOffline } from "../../services/connectivity";
import { warmOfflineData } from "../../services/offline-warm";

const UPDATE_CHECK_MS = 60 * 60 * 1000;

/** The offline banner and the "new version" prompt. Also starts saving data for offline use. */
const PwaStatus: React.FC = () => {
    const offline = useOffline();
    const {
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        onRegisteredSW(_url, registration) {
            // An installed app can stay open for days, so look for new builds while it runs.
            if (registration) {
                setInterval(() => { void registration.update().catch(() => { /* Offline. */ }); }, UPDATE_CHECK_MS);
            }
        },
    });

    // On first load, and again whenever the connection comes back.
    useEffect(() => {
        if (!offline) void warmOfflineData();
    }, [offline]);

    return (
        <>
            {offline && (
                <Alert severity="info" variant="filled" sx={{ mb: 2 }}>
                    {isAuthenticated()
                        ? "You're offline. You're seeing saved copies, and changes to your account can't be saved until you reconnect."
                        : "You're offline. Pages you've used before still work, and anything you save stays on this device."}
                </Alert>
            )}
            <Snackbar open={needRefresh} anchorOrigin={{ vertical: "top", horizontal: "center" }} sx={{ zIndex: 20000 }}>
                <Alert
                    severity="info"
                    variant="filled"
                    action={
                        <>
                            <Button color="inherit" size="small" onClick={() => void updateServiceWorker(true)}>Reload</Button>
                            <Button color="inherit" size="small" onClick={() => setNeedRefresh(false)}>Later</Button>
                        </>
                    }
                >
                    A new version of Heroscape Builder is ready.
                </Alert>
            </Snackbar>
        </>
    );
};

export default PwaStatus;
