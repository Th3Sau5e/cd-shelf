// Made by tools/build.js. Holds the app's own files so that it opens offline. The collection is not kept here.
const NAME = "cd-shelf-e1fc4bac46e4", FILES = ["./","app.js","finder.js","fonts/michroma.woff2","fonts/oxanium.woff2","icon-180.png","icon-192.png","icon-512.png","manifest.webmanifest","music.js","previews.js","store.js","themes.css","themes.js"];
self.addEventListener("install", e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(n => n.startsWith("cd-shelf-") && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => { if (e.request.method === "GET" && new URL(e.request.url).origin === location.origin) e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
