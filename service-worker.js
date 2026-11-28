// ========================================
// KAMTIB SMANSA - Service Worker
// ========================================

const CACHE_VERSION = 'v45';
const CACHE_NAME = `kamtib-smansa-${CACHE_VERSION}`;
const urlsToCache = [
    'index.html',
    'pages html/login.html',
    'pages html/dashboard.html',
    'pages html/input.html',
    'pages html/riwayat.html',
    'pages html/barangsitaan.html',
    'pages html/wali.html',
    'pages html/siswa.html',
    'pages html/export.html',
    'pages html/laporan.html',
    'css/style.css',
    'js/core/auth.js',
    'js/core/supabase-config.js',
    'js/core/supabase-data.js',

    'js/pages/dashboard.js',
    'js/pages/input.js',
    'js/pages/riwayat.js',
    'js/pages/barang-sitaan.js',
    'js/pages/student.js',
    'js/pages/wali.js',
    'manifest.json',
    'Aset/logo/LOGO SMANSA.webp',
    'Aset/logo/LOGO KAMTIB 78.webp',
    'Aset/logo/LOGO192.webp',
    'Aset/logo/LOGO512.webp'
];

// ========================================
// INSTALL EVENT
// ========================================

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => Promise.allSettled(urlsToCache.map(url => cache.add(url).catch(() => {}))))
            .then(() => self.skipWaiting())
    );
});

// ========================================
// ACTIVATE EVENT
// ========================================

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    if (cacheName !== CACHE_NAME) {
                        return caches.delete(cacheName);
                    }
                })
            );
        }).then(() => self.clients.claim())
    );
});

// ========================================
// FETCH HELPERS
// ========================================

function isCacheableRequest(request) {
    try {
        const url = new URL(request.url);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch (error) {
        return false;
    }
}

function cacheResponse(request, responseClone) {
    if (!isCacheableRequest(request)) return;
    caches.open(CACHE_NAME).then(cache => cache.put(request, responseClone)).catch(() => {});
}

function networkFirst(request) {
    return fetch(request)
        .then(networkResponse => {
            if (networkResponse && networkResponse.status === 200) {
                const responseClone = networkResponse.clone();
                cacheResponse(request, responseClone);
            }
            return networkResponse;
        })
        .catch(async () => {
            const cachedResponse = await caches.match(request);
            return cachedResponse || Response.error();
        });
}

function cacheFirst(request) {
    return caches.match(request).then(cachedResponse => {
        if (cachedResponse) {
            return cachedResponse;
        }
        return fetch(request).then(networkResponse => {
            if (networkResponse && networkResponse.status === 200) {
                const responseClone = networkResponse.clone();
                cacheResponse(request, responseClone);
            }
            return networkResponse;
        }).catch(() => Response.error());
    }).catch(() => Response.error());
}

// ========================================
// FETCH EVENT
// ========================================

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') {
        return;
    }

    const requestUrl = new URL(event.request.url);
    const requestPath = requestUrl.pathname.toLowerCase();
    const isHtmlRequest = event.request.mode === 'navigate' ||
        (event.request.headers.get('accept') || '').includes('text/html');
    const isScriptOrStyle = requestPath.endsWith('.js') || requestPath.endsWith('.css') ||
        ['script', 'style', 'worker'].includes(event.request.destination);
    const isImage = ['image'].includes(event.request.destination) || requestPath.match(/\.(png|jpg|jpeg|svg|gif|webp)$/i);

    if (isHtmlRequest || isScriptOrStyle) {
        event.respondWith(networkFirst(event.request));
        return;
    }

    if (isImage) {
        event.respondWith(cacheFirst(event.request));
        return;
    }

    if (requestUrl.origin !== self.location.origin) {
        event.respondWith(networkFirst(event.request));
        return;
    }

    event.respondWith(cacheFirst(event.request));
});

// ========================================
// HANDLE MESSAGES
// ========================================

self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// ========================================
// BACKGROUND SYNC (Optional)
// ========================================

self.addEventListener('sync', event => {
    if (event.tag === 'sync-data') {
        event.waitUntil(Promise.resolve());
    }
});
