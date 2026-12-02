import { deleteToken, getMessaging, getToken, isSupported, onMessage } from "firebase/messaging";
import { addDoc, collection, deleteDoc, doc, setDoc } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { paths, type Device, type PushData, type Reminder, type SendTestPushResponse } from "@toolbox/shared";
import { app, db, functions } from "@/firebase";

/** Stable per-token document id so re-registering the same device is idempotent. */
async function deviceIdFor(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function pushSupported(): Promise<boolean> {
  return "Notification" in window && "serviceWorker" in navigator && (await isSupported());
}

/** Rejects with a clear message if `promise` takes longer than `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

/**
 * Asks for notification permission, gets this device's FCM token, and stores
 * it under users/{uid}/devices so the backend can push to it.
 *
 * Call it directly from a tap: Android Chrome only shows the permission prompt
 * for a request made during the tap, so permission is requested before any
 * other await. Each later step has a time limit so the UI never hangs.
 */
export async function enablePush(
  uid: string,
  onStep: (step: string) => void = () => {},
): Promise<NotificationPermission> {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    throw new Error("Notifications aren't supported in this browser.");
  }
  // 1. Permission, first and synchronously from the tap.
  const asked =
    Notification.permission === "granted"
      ? Promise.resolve<NotificationPermission>("granted")
      : Notification.requestPermission();
  onStep("Waiting for you to allow notifications…");
  const permission = await withTimeout(
    asked,
    60_000,
    "No permission prompt appeared. Open Android Settings → Apps → Toolbox (or Chrome) → Notifications, allow them, then try again.",
  );
  if (permission !== "granted") return permission;

  // 2. Browser support (needs IndexedDB etc.).
  if (!(await isSupported())) throw new Error("Push notifications aren't supported in this browser.");

  // 3. The service worker that receives pushes.
  onStep("Starting the background service…");
  const registration = await withTimeout(
    navigator.serviceWorker.ready,
    15_000,
    "The app's background service didn't start. Close Toolbox completely, reopen it and try again.",
  );

  // 4. Register with Firebase Cloud Messaging.
  onStep("Registering this device…");
  const token = await withTimeout(
    getToken(getMessaging(app), {
      vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY || undefined,
      serviceWorkerRegistration: registration,
    }),
    30_000,
    "Registering with Firebase Cloud Messaging timed out. Check your connection and try again.",
  );

  // 5. Save the device so the backend can reach it.
  onStep("Saving…");
  const now = Date.now();
  const device: Device = { token, userAgent: navigator.userAgent, createdAt: now, lastSeenAt: now };
  await withTimeout(
    setDoc(doc(db, paths.device(uid, await deviceIdFor(token))), device, { merge: true }),
    20_000,
    "Saving this device timed out. Check your connection and try again.",
  );
  return permission;
}

/**
 * Stop this device getting this user's notifications (used on sign-out, so a
 * shared phone never shows the previous person's reminders).
 */
export async function disablePushOnThisDevice(uid: string): Promise<void> {
  if (!(await pushSupported()) || Notification.permission !== "granted") return;
  const messaging = getMessaging(app);
  const registration = await navigator.serviceWorker.ready;
  const token = await getToken(messaging, {
    vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY || undefined,
    serviceWorkerRegistration: registration,
  });
  await deleteDoc(doc(db, paths.device(uid, await deviceIdFor(token))));
  await deleteToken(messaging);
}

/** Re-register this device for the signed-in user if notifications were already allowed (no prompt). */
export async function resumePushIfAllowed(uid: string): Promise<void> {
  if (Notification.permission === "granted" && (await pushSupported())) await enablePush(uid);
}

/** Show pushes as system notifications even while the app is in the foreground. */
export async function listenForForegroundPush(): Promise<() => void> {
  if (!(await pushSupported()) || Notification.permission !== "granted") return () => {};
  return onMessage(getMessaging(app), async (payload) => {
    const data = (payload.data ?? {}) as Partial<PushData>;
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification(data.title ?? "Toolbox", {
      body: data.body ?? "",
      icon: "/pwa-192.png",
      data: { url: data.url ?? "/" },
    });
  });
}

/** Ask the backend to push a test notification to every registered device. */
export async function sendTestPush(): Promise<SendTestPushResponse> {
  const call = httpsCallable<void, SendTestPushResponse>(functions, "sendTestPush");
  return (await call()).data;
}

/**
 * Schedule a push notification. Any tool can use this; the `dispatchReminders`
 * Cloud Function delivers it (checked every 5 minutes).
 */
export async function scheduleReminder(
  uid: string,
  reminder: Pick<Reminder, "toolId" | "title" | "dueAt"> & Partial<Pick<Reminder, "body" | "url">>,
): Promise<string> {
  const full: Reminder = { body: "", url: "/", sentAt: null, createdAt: Date.now(), group: "", ...reminder };
  const ref = await addDoc(collection(db, paths.reminders(uid)), full);
  return ref.id;
}
