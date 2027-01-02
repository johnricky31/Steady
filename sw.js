// Offline support: keep the app's own files, serve them when there is no internet.
const CACHE = "steady-v7";
const TRACK = "steady-track-1"; // the exercise and hand trackers: big, and only fetched when first used
const FILES = [
  "./", "./index.html", "./css/style.css", "./manifest.webmanifest",
  "./js/app.js", "./js/model.js", "./js/db.js", "./js/proof.js", "./js/quotes.js", "./js/icons.js", "./js/jeep.js", "./js/push.js", "./js/reps.js", "./js/camera.js", "./js/workout.js", "./js/setup.js",
  "./fonts/figtree.woff2", "./fonts/passion-400.woff2", "./fonts/passion-700.woff2",
  "./icons/icon-180.png", "./icons/icon-192.png", "./icons/icon-512.png",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== TRACK).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Network first (so updates arrive), cache as fallback (so it works offline).
// Only this site's own files are cached, so account data from a server is never stored here.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  if (new URL(e.request.url).pathname.includes("/track/")) { // saved once, then always from the phone
    e.respondWith(caches.open(TRACK).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html")))
  );
});

// A reminder from the server. It must always show something, or the phone turns notifications off.
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "Steady", { body: d.body || "", tag: d.tag || undefined, icon: "./icons/icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => (all[0] ? all[0].focus() : self.clients.openWindow("./"))));
});
