import { jwtDecode } from 'jwt-decode';

/**
 * Keeps the last good answer of the read-only API calls so they can be shown without a connection. The network is
 * always tried first; a saved copy is only used when the server can't be reached. Saved copies of account data are
 * kept per user and erased on logout.
 */
const CACHE_NAME = 'hsb-offline-data';
const KEY_PREFIX = '/__offline/';

const PUBLIC_PATHS = [
    '/Unit/GetAllUnits',
    '/File/GetFilesByPurpose',
    '/PowerRanking/GetRankings',
    '/Map/GetOptions',
    '/Map/GetMaps',
    '/Map/GetMap',
    '/ArmyBuilder/GetSharedArmyBuilder',
    '/MyArmy/GetSharedCollection',
];

const USER_PATHS = [
    '/MyArmy/GetMyUnits',
    '/MyArmy/GetMyUnitCount',
    '/MyArmy/GetCollectionShare',
    '/UserTerrain/GetMyTerrain',
    '/Profile/GetProfile',
    '/ArmyBuilder/GetMyArmyBuilders',
    '/ArmyBuilder/GetArmyBuilder',
    '/ArmyBuilder/GetJournal',
    '/ArmyBuilder/GetGames',
];

const currentUserId = (): string | null => {
    try {
        const token = localStorage.getItem('jwt');
        return token ? jwtDecode<{ sub: string }>(token).sub : null;
    } catch {
        return null;
    }
};

/**
 * The key a request is saved under, or null when it must not be saved.
 * `uri` is the request's address relative to the API root, query string included.
 */
export const offlineKey = (uri: string): string | null => {
    if (typeof caches === 'undefined') return null;
    const path = uri.split('?')[0];
    if (PUBLIC_PATHS.includes(path)) return `${KEY_PREFIX}public${uri}`;
    const userId = USER_PATHS.includes(path) ? currentUserId() : null;
    return userId ? `${KEY_PREFIX}user/${userId}${uri}` : null;
};

export const saveCopy = async (key: string, data: unknown): Promise<void> => {
    try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(key, new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } }));
    } catch {
        // Storage full or blocked: the page still has the live data.
    }
};

export const readCopy = async (key: string): Promise<{ data: unknown } | null> => {
    try {
        const response = await (await caches.open(CACHE_NAME)).match(key);
        return response ? { data: await response.json() } : null;
    } catch {
        return null;
    }
};

export const hasCopy = async (key: string): Promise<boolean> => {
    try {
        return !!(await (await caches.open(CACHE_NAME)).match(key));
    } catch {
        return false;
    }
};

export const clearUserCopies = async (): Promise<void> => {
    try {
        const cache = await caches.open(CACHE_NAME);
        const userEntries = (await cache.keys()).filter(r => new URL(r.url).pathname.startsWith(`${KEY_PREFIX}user/`));
        await Promise.all(userEntries.map(r => cache.delete(r)));
    } catch {
        // Nothing saved, or storage unavailable.
    }
};
