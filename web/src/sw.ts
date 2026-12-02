/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core";
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { initializeApp } from "firebase/app";
import { getMessaging, onBackgroundMessage } from "firebase/messaging/sw";
import type { PushData } from "@toolbox/shared";
import type { SwMessage } from "./lib/swMessages";

declare const self: ServiceWorkerGlobalScope;

// ---- Offline app shell (Workbox) -------------------------------------------
self.skipWaiting();
clientsClaim();
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(
  new NavigationRoute(createHandlerBoundToURL("index.html"), {
    // /__/ is reserved by Firebase Hosting (auth handler, init.json, ...); the others are the Claude connector (sign-in endpoints and the MCP server are functions).
    denylist: [/^\/__\//, /^\/oauth\//, /^\/\.well-known\//, /^\/mcp/, /^\/hooks\//],
  }),
);

// ---- Background push (Firebase Cloud Messaging) ----------------------------
// We send *data-only* messages from the backend so this handler is the single
// place that renders notifications (avoids duplicates).
const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
});

onBackgroundMessage(getMessaging(app), (payload) => {
  const data = (payload.data ?? {}) as Partial<PushData>;
  void self.registration.showNotification(data.title ?? "Toolbox", {
    body: data.body ?? "",
    icon: "/pwa-192.png",
    badge: "/badge-96.png",
    data: { url: data.url ?? "/" },
  });
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data as { url?: string } | undefined)?.url ?? "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if ("focus" in client) {
          await client.focus();
          await (client as WindowClient).navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// ---- Interval timer alerts ------------------------------------------------------
// The app sends the times each round starts. If no window is in front at that
// moment (screen off, app in the background) we show a notification. Browsers
// keep a service worker alive for a few minutes per event, so alerts far in
// the future are best effort; the in-app timer is always right when you return.
let timerId: string | null = null;
/** Cooking timers waiting to alert: id → the schedule that's current (a newer one replaces it). */
const cookTimers = new Map<string, string>();
const MAX_AHEAD_MS = 10 * 60 * 1000;

self.addEventListener("message", (event: ExtendableMessageEvent) => {
  const msg = event.data as SwMessage | undefined;
  if (!msg) return;

  if (msg.type === "timer:cancel") {
    timerId = null;
    event.waitUntil(
      self.registration.getNotifications({ tag: "lifting-timer" }).then((list) => list.forEach((n) => n.close())),
    );
    return;
  }

  if (msg.type === "cook:cancel") {
    cookTimers.delete(msg.id);
    event.waitUntil(
      self.registration.getNotifications({ tag: `cook-${msg.id}` }).then((list) => list.forEach((n) => n.close())),
    );
    return;
  }

  if (msg.type === "cook:schedule") {
    const { id, alert } = msg;
    const wait = alert.at - Date.now();
    if (wait <= 0 || wait > MAX_AHEAD_MS) return; // longer ones come through the server (pushQueue)
    const token = `${id}@${alert.at}`;
    cookTimers.set(id, token);
    event.waitUntil(
      new Promise<void>((resolve) => {
        setTimeout(() => {
          void (async () => {
            try {
              if (cookTimers.get(id) !== token) return;
              cookTimers.delete(id);
              const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
              if (windows.some((c) => (c as WindowClient).visibilityState === "visible")) return; // the app rings itself
              await self.registration.showNotification(alert.title, {
                body: alert.body,
                tag: `cook-${id}`,
                requireInteraction: true,
                vibrate: [400, 150, 400, 150, 400],
                icon: "/pwa-192.png",
                badge: "/badge-96.png",
                data: { url: alert.url },
              } as NotificationOptions);
            } finally {
              resolve();
            }
          })();
        }, wait);
      }),
    );
    return;
  }

  if (msg.type === "timer:schedule") {
    const id = msg.id;
    timerId = id;
    const now = Date.now();
    const due = msg.alerts.filter((a) => a.at > now && a.at - now <= MAX_AHEAD_MS);
    event.waitUntil(
      Promise.all(
        due.map(
          (alert) =>
            new Promise<void>((resolve) => {
              setTimeout(() => {
                void (async () => {
                  try {
                    if (timerId !== id) return;
                    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
                    if (windows.some((c) => (c as WindowClient).visibilityState === "visible")) return; // app alerts itself
                    await self.registration.showNotification(alert.title, {
                      body: alert.body,
                      tag: "lifting-timer",
                      renotify: true,
                      vibrate: [300, 120, 300],
                      icon: "/pwa-192.png",
                      badge: "/badge-96.png",
                      data: { url: alert.url },
                    } as NotificationOptions);
                  } finally {
                    resolve();
                  }
                })();
              }, alert.at - Date.now());
            }),
        ),
      ),
    );
  }
});
