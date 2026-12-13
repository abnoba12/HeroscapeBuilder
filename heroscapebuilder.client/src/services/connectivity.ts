import { useSyncExternalStore } from 'react';

/**
 * Whether our own API can be reached. navigator.onLine only says there is a network, so on a weak signal it stays
 * true; a request that gets no response at all also marks us offline until one gets through again.
 */
const CHANGED_EVENT = 'connectivity-changed';
let unreachable = false;

export const isOffline = (): boolean => unreachable || (typeof navigator !== 'undefined' && navigator.onLine === false);

export const reportReachable = (reachable: boolean): void => {
    if (unreachable === !reachable) return;
    unreachable = !reachable;
    window.dispatchEvent(new Event(CHANGED_EVENT));
};

if (typeof window !== 'undefined') {
    window.addEventListener('online', () => reportReachable(true));
}

const subscribe = (onChange: () => void) => {
    const events = [CHANGED_EVENT, 'online', 'offline'];
    events.forEach(name => window.addEventListener(name, onChange));
    return () => events.forEach(name => window.removeEventListener(name, onChange));
};

export const useOffline = (): boolean => useSyncExternalStore(subscribe, isOffline);
