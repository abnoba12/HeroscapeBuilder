/** True when running as an installed app rather than in a browser tab. */
export const isStandalone = (): boolean =>
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

export const isIos = (): boolean =>
    /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Chrome and Edge's install prompt, held until the visitor picks "Install app". */
export interface InstallPromptEvent extends Event {
    prompt: () => Promise<void>;
}

export const INSTALL_CHANGED_EVENT = 'install-changed';
let installPrompt: InstallPromptEvent | null = null;

export const getInstallPrompt = () => installPrompt;

export const clearInstallPrompt = () => {
    installPrompt = null;
    window.dispatchEvent(new Event(INSTALL_CHANGED_EVENT));
};

// The browser can fire this before React has rendered, so listen as soon as the module loads.
if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        installPrompt = event as InstallPromptEvent;
        window.dispatchEvent(new Event(INSTALL_CHANGED_EVENT));
    });
    window.addEventListener('appinstalled', clearInstallPrompt);
}
