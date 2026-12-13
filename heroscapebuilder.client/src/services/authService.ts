import { jwtDecode } from "jwt-decode";
import AxiosSingletonService from "./AxiosSingletonService";
import { AxiosError, isAxiosError } from "axios";
import { isOffline } from "./connectivity";
import { clearUserCopies } from "./offline-cache";
import { isStandalone } from "./pwa";

interface JwtPayload {
    sub: string;
    exp: number;
    roles?: string[];
    [key: string]: any;
}

const api = AxiosSingletonService.getInstance();

export const register = async (email: string, password: string): Promise<void> => {
    await api.post(`/auth/register`, { email, password });
};

export const login = async (email: string, password: string): Promise<void> => {
    const response = await api.post<{ token: string; refreshToken: string }>(`/auth/login`, {
        email,
        password,
    });
    saveToken(response.data.token);
    saveRefreshToken(response.data.refreshToken);
};

const REFRESH_TIMEOUT_MS = 8000;

export const refreshToken = async (): Promise<void> => {
    try {
        const storedRefreshToken = getRefreshToken();
        if (!storedRefreshToken) {
            throw new Error("No refresh token available to refresh.");
        }

        const response = await api.post<{ token: string; refreshToken: string }>(`/auth/refresh`, {
            refreshToken: storedRefreshToken,
        }, { timeout: REFRESH_TIMEOUT_MS });
        saveToken(response.data.token);
        saveRefreshToken(response.data.refreshToken);
    } catch (error) {
        console.error("Failed to refresh token", error);
        // Only end the session when the server actually refused it, not when it couldn't be reached.
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (!isAxiosError(error) || (status && status >= 400 && status < 500 && status !== 408 && status !== 429)) {
            clearTokens();
        }
        throw error; // Ensure the error propagates
    }
};

export const saveToken = (token: string): void => {
    localStorage.setItem("jwt", token);
};

export const getToken = (): string | null => {
    return localStorage.getItem("jwt");
};

export const saveRefreshToken = (token: string): void => {
    localStorage.setItem("refreshToken", token);
};

export const getRefreshToken = (): string | null => {
    return localStorage.getItem("refreshToken");
};

export const getUser = (): JwtPayload | null => {
    const token = getToken();
    if (token) {
        return jwtDecode<JwtPayload>(token);
    }
    return null;
};

const clearTokens = (): void => {
    localStorage.removeItem("jwt");
    localStorage.removeItem("refreshToken");
};

/** A logout the user asked for: also erases the copies of their data kept for offline use. */
export const logout = (): void => {
    clearTokens();
    void clearUserCopies();
};

export const isAuthenticated = (): boolean => {
    const token = getToken();
    if (!token) return false;

    const { exp } = jwtDecode<JwtPayload>(token);
    if (Date.now() < exp * 1000) return true;

    // An expired token can't be renewed without a connection, and the installed app is expected to stay signed in.
    // Both still hold the refresh token; the next request renews with it, and a refusal ends the session.
    return !!getRefreshToken() && (isOffline() || isStandalone());
};

export const hasRole = (role: string): boolean => {
    const user = getUser();
    return user?.roles?.includes(role) ?? false;
};

let pendingRefresh: Promise<void> | null = null;

/** Renews the tokens once, however many callers are waiting. */
const renewTokens = (): Promise<void> => {
    pendingRefresh ??= refreshToken().finally(() => { pendingRefresh = null; });
    return pendingRefresh;
};

/**
 * Called once before the app is drawn. An expired session is renewed first, so pages don't mistake a signed-in
 * user for a visitor; if the server can't be reached, this is also how that gets noticed (see isAuthenticated).
 */
export const restoreSession = async (): Promise<void> => {
    try {
        const token = getToken();
        if (token && getRefreshToken() && jwtDecode<JwtPayload>(token).exp * 1000 <= Date.now()) {
            await renewTokens();
        }
    } catch {
        // Offline, or the session is over; either way the app can start.
    }
};

api.interceptors.request.use(async (config) => {
    // Skip interceptor for login or refresh requests
    if (
        config.url?.includes(`/auth/login`) ||
        config.url?.includes(`/auth/refresh`)
    ) {
        return config;
    }

    const token = getToken();
    if (token) {
        const { exp } = jwtDecode<JwtPayload>(token);

        // Check if the token is about to expire
        if (exp * 1000 - Date.now() < 60 * 1000) {
            try {
                await renewTokens();
            } catch (error) {
                // Couldn't reach the server: fail like any other network error, so a saved copy can be used.
                if (getToken()) throw new AxiosError("Could not renew the session.", AxiosError.ERR_NETWORK, config);
                throw error;
            }
        }

        // Add the token to the request headers
        config.headers.Authorization = `Bearer ${getToken()}`;
    }

    return config;
}, (error) => {
    return Promise.reject(error);
});

// Track user activity so an idle tab is allowed to expire, while an active one renews silently.
const ACTIVITY_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
const ACTIVE_WINDOW_MS = 5 * 60 * 1000; // user counts as "active" if they interacted in the last 5 minutes
const RENEWAL_CHECK_INTERVAL_MS = 30 * 1000;
const RENEWAL_THRESHOLD_MS = 2 * 60 * 1000; // start attempting renewal 2 minutes before expiry

let lastActivityAt = Date.now();

if (typeof window !== "undefined") {
    ACTIVITY_EVENTS.forEach((eventName) => {
        window.addEventListener(
            eventName,
            () => {
                lastActivityAt = Date.now();
            },
            { passive: true }
        );
    });

    setInterval(async () => {
        const token = getToken();
        if (!token || pendingRefresh) return;

        const { exp } = jwtDecode<JwtPayload>(token);
        const msUntilExpiry = exp * 1000 - Date.now();
        const isActive = Date.now() - lastActivityAt < ACTIVE_WINDOW_MS;

        if (msUntilExpiry > 0 && msUntilExpiry < RENEWAL_THRESHOLD_MS && isActive) {
            try {
                await renewTokens();
            } catch (error) {
                console.error("Silent token renewal failed:", error);
            }
        }
    }, RENEWAL_CHECK_INTERVAL_MS);
}
export const confirmEmail = async (userId: string, token: string): Promise<void> => {
    await api.post(`/auth/confirmemail`, { userId, token });
};

export const resendConfirmation = async (email: string): Promise<void> => {
    await api.post(`/auth/resendconfirmation`, { email });
};

export const forgotPassword = async (email: string): Promise<void> => {
    await api.post(`/auth/forgotpassword`, { email });
};

export const resetPassword = async (email: string, token: string, password: string): Promise<void> => {
    await api.post(`/auth/resetpassword`, { email, token, password });
};
