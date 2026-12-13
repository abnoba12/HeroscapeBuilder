import axios, { AxiosInstance, InternalAxiosRequestConfig } from "axios";
import { reportReachable } from "./connectivity";
import { hasCopy, offlineKey, readCopy, saveCopy } from "./offline-cache";

const MAX_RETRIES = 3;
/** How long to wait on a weak signal before showing the saved copy instead. Only used when there is one. */
const SAVED_COPY_TIMEOUT_MS = 15000;

const offlineKeyFor = (config: InternalAxiosRequestConfig): string | null =>
    config.method?.toLowerCase() === "get" ? offlineKey(axios.getUri({ url: config.url, params: config.params })) : null;

declare module "axios" {
    interface InternalAxiosRequestConfig {
        offlineKey?: string;
        hasSavedCopy?: boolean;
    }
}

class AxiosSingletonService {
    private static instance: AxiosInstance;

    private constructor() {
        // Private constructor to prevent direct instantiation
    }

    public static getInstance(): AxiosInstance {
        if (!AxiosSingletonService.instance) {
            AxiosSingletonService.instance = axios.create({
                baseURL: `${import.meta.env.VITE_API_BASE_URL}/api`,
                headers: {
                    "Content-Type": "application/json",
                },
            });

            AxiosSingletonService.instance.interceptors.request.use(async (config) => {
                const key = offlineKeyFor(config);
                if (key) {
                    config.offlineKey = key;
                    config.hasSavedCopy = await hasCopy(key);
                    if (config.hasSavedCopy) config.timeout ||= SAVED_COPY_TIMEOUT_MS;
                }
                return config;
            });

            // Add interceptors if necessary
            AxiosSingletonService.instance.interceptors.request.use(
                async (config) => {
                    const token = localStorage.getItem("jwt"); // Example token retrieval
                    // Only send the JWT to our own API, never to other hosts (e.g. the file/image server)
                    const isApiRequest = !/^https?:\/\//i.test(config.url ?? "") || (!!config.baseURL && (config.url ?? "").startsWith(config.baseURL));
                    if (token && isApiRequest) {
                        config.headers.Authorization = `Bearer ${token}`;
                    }
                    return config;
                },
                (error) => {
                    return Promise.reject(error);
                }
            );

            AxiosSingletonService.instance.interceptors.response.use(
                (response) => {
                    reportReachable(true);
                    if (response.config.offlineKey && response.status === 200) {
                        void saveCopy(response.config.offlineKey, response.data);
                    }
                    return response;
                },
                async (error) => {
                    // Retry idempotent GETs on transient failures (network drop, timeout, 5xx from a cold
                    // server / expired server cache). A manual refresh succeeding is the symptom this covers.
                    const config = error.config;
                    const status = error.response?.status;
                    const transient = !error.response || status === 408 || status === 429 || (status >= 500 && status <= 599);
                    // 502 and up are a proxy saying the app itself isn't there.
                    if (!axios.isCancel(error)) reportReachable(!!error.response && status < 502);

                    // No connection (or a failing server): answer from the saved copy without making the visitor wait.
                    // (The key is worked out again here: a failed session renewal rejects before the request was tagged.)
                    const savedKey = config && transient && !axios.isCancel(error) ? offlineKeyFor(config) : null;
                    if (savedKey) {
                        const copy = await readCopy(savedKey);
                        if (copy) {
                            return { data: copy.data, status: 200, statusText: "Saved copy", headers: {}, config };
                        }
                    }

                    // A save that never reached the server gets a message the pages can show.
                    if (!error.response && config && config.method?.toLowerCase() !== "get" && !axios.isCancel(error)) {
                        error.response = {
                            status: 0, statusText: "", headers: {}, config,
                            data: { errors: ["Couldn't reach the server, so nothing was saved. Check your connection and try again."] },
                        };
                    }

                    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
                    if (config && config.method?.toLowerCase() === "get" && transient && !offline) {
                        config.__retryCount = (config.__retryCount ?? 0) + 1;
                        if (config.__retryCount <= MAX_RETRIES) {
                            console.warn(`GET ${config.url} failed (${status ?? error.code}), retry ${config.__retryCount}/${MAX_RETRIES}`);
                            await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** (config.__retryCount - 1)));
                            return AxiosSingletonService.instance.request(config);
                        }
                    }

                    if (error.response?.status === 401) {
                        console.error("Unauthorized, logging out...");
                        localStorage.removeItem("jwt"); // Clear token
                        // Optionally, redirect to login
                    }
                    return Promise.reject(error);
                }
            );
        }

        return AxiosSingletonService.instance;
    }
}

export default AxiosSingletonService;
