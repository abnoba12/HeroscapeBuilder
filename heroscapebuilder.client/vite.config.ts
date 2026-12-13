import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import plugin from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
    plugins: [
        plugin(),
        VitePWA({
            // A new build waits until the visitor accepts the "new version" prompt (components/Pwa/PwaStatus.tsx).
            registerType: 'prompt',
            injectRegister: false,
            manifest: {
                name: 'Heroscape Builder',
                short_name: 'HS Builder',
                description: 'Free tools for the Heroscape community: army cards, unit data, your collection and armies.',
                id: '/',
                start_url: '/',
                scope: '/',
                display: 'standalone',
                theme_color: '#212529',
                background_color: '#212529',
                icons: [
                    { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png' },
                    { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png' },
                    { src: '/pwa/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                ],
            },
            // Only the app itself is downloaded up front. API data is handled by services/offline-cache.ts and
            // images are kept as they are viewed (below).
            workbox: {
                globPatterns: [
                    'index.html',
                    'assets/*.{js,css,woff,woff2,ttf,eot}',
                    'hamburger-menu.png',
                    'assets/img/{logo.webp,imageNotFound.webp,loader.svg}',
                ],
                maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
                navigateFallback: '/index.html',
                // Server endpoints and real files must still come from the server.
                navigateFallbackDenylist: [/^\/api\//, /^\/swagger/, /\/[^/?]+\.[^/?]+(\?.*)?$/],
                cleanupOutdatedCaches: true,
                runtimeCaching: [
                    {
                        urlPattern: ({ url }) =>
                            url.origin === 'https://files.heroscapebuilder.com' && /\.(webp|png|jpe?g|gif|svg)$/i.test(url.pathname),
                        handler: 'CacheFirst', // File names change when their content does.
                        options: {
                            cacheName: 'hsb-images',
                            // Readable (CORS) responses; opaque ones would use up the storage quota many times faster.
                            fetchOptions: { mode: 'cors', credentials: 'omit' },
                            cacheableResponse: { statuses: [200] },
                            expiration: { maxEntries: 800, maxAgeSeconds: 90 * 24 * 60 * 60, purgeOnQuotaError: true },
                            // If the file server refuses the CORS request, load the image the ordinary way.
                            plugins: [{ handlerDidError: async ({ request }) => fetch(request) }],
                        },
                    },
                    {
                        urlPattern: ({ url, sameOrigin }) =>
                            sameOrigin && (url.pathname.startsWith('/assets/img/') || /^\/(pwa\/|favicon|apple-touch-icon)/.test(url.pathname)),
                        handler: 'StaleWhileRevalidate',
                        options: { cacheName: 'hsb-site-images', expiration: { maxEntries: 150 } },
                    },
                ],
            },
        }),
    ],
    resolve: {
        alias: {
            '@': fileURLToPath(new URL('./src', import.meta.url)),
        },
    },
    server: {
        port: 5173,
        https: undefined, // Always use HTTP
    },
    // `npm run build` then `npm run preview` serves the real app, service worker included (`npm run dev` has none).
    // /api is passed on to the locally running server.
    preview: {
        proxy: { '/api': 'http://localhost:5062' },
    },
});
