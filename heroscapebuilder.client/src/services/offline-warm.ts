import { isAuthenticated } from './authService';
import { isOffline } from './connectivity';
import { hasCopy, offlineKey } from './offline-cache';
import { isStandalone } from './pwa';
import AxiosSingletonService from './AxiosSingletonService';
import { ArmyBuilder } from '../models/armybuilder';

/**
 * Downloads what someone would want without a connection before they lose it, so it isn't limited to the pages
 * they happened to open: the unit catalog, and for accounts the collection, terrain and every army.
 */
const WARMED_AT_KEY = 'hsb.offlineWarmedAt';
/** Armies already saved are only downloaded again this often. */
const REFRESH_MS = 6 * 60 * 60 * 1000;

let running = false;

export const warmOfflineData = async (): Promise<void> => {
    const signedIn = isAuthenticated();
    // Ordinary visitors in a browser tab don't need the extra downloads.
    if (running || isOffline() || !(signedIn || isStandalone())) return;
    running = true;
    const api = AxiosSingletonService.getInstance();
    try {
        await api.get('/Unit/GetAllUnits');
        if (!signedIn) return;

        await api.get('/MyArmy/GetMyUnits');
        await api.get('/MyArmy/GetMyUnitCount');
        await api.get('/UserTerrain/GetMyTerrain');
        await api.get('/Profile/GetProfile');
        const armies = (await api.get<ArmyBuilder[]>('/ArmyBuilder/GetMyArmyBuilders')).data;

        let stale = true;
        try {
            stale = Date.now() - Number(localStorage.getItem(WARMED_AT_KEY) ?? 0) > REFRESH_MS;
        } catch { /* Storage blocked: download everything. */ }

        const ids = new Set(armies.flatMap(army => [army.id, ...army.variations.map(v => v.id)]));
        for (const id of ids) {
            for (const path of ['GetArmyBuilder', 'GetGames', 'GetJournal']) {
                const key = offlineKey(`/ArmyBuilder/${path}?id=${id}`);
                if (stale || !key || !(await hasCopy(key))) {
                    await api.get(`/ArmyBuilder/${path}`, { params: { id } });
                }
            }
        }
        if (stale) {
            try { localStorage.setItem(WARMED_AT_KEY, String(Date.now())); } catch { /* As above. */ }
        }
    } catch {
        // Best effort: whatever was downloaded stays, and the next visit tries again.
    } finally {
        running = false;
    }
};
