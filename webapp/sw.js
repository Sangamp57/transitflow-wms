"use strict";

const CACHE = "waypoint-shell-v4";
const PRECACHE = [
  "/",
  "/index.html",
  "/app.html",
  "/login.html",
  "/register.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/assets/css/waypoint.css",
  "/assets/js/api.js",
  "/assets/js/app.js",
  "/assets/js/login.js",
  "/assets/js/register.js",
  "/assets/js/parallax.js",
  "/assets/js/pwa.js",
  "/assets/img/logo.svg",
  "/assets/img/icon-192.png",
  "/assets/img/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request, fallback) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallback) {
      const offline = await cache.match(fallback);
      if (offline) return offline;
    }
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/")) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "/offline.html"));
    return;
  }

  event.respondWith(networkFirst(request));
});
