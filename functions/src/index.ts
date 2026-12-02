import "./config.js";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { reminderSchema, type SendTestPushResponse } from "@toolbox/shared";
import { pushToUser } from "./push.js";
import { ensureBootstrapped } from "./access.js";

initializeApp();

/** Callable: push a test notification to all of the caller's devices. */
export const sendTestPush = onCall<void, Promise<SendTestPushResponse>>(async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  return pushToUser(request.auth.uid, {
    title: "Toolbox",
    body: "Test notification 🎉",
    url: "/settings",
  });
});

/**
 * Every 5 minutes: deliver any reminders that are due. Reminders are written
 * by tools to users/{uid}/reminders (listed in the app, see web/src/lib/notifications.ts)
 * or users/{uid}/pushQueue (not listed, e.g. jet lag alerts).
 */
export const dispatchReminders = onSchedule("every 5 minutes", async () => {
  // Also sets up the first admin on a new install (or after an update), so it doesn't wait for
  // someone to sign in with the new version of the app.
  await ensureBootstrapped().catch((err) => logger.error("Access bootstrap failed", err));
  const db = getFirestore();
  for (const group of ["reminders", "pushQueue"]) {
    const due = await db
      .collectionGroup(group)
      .where("sentAt", "==", null)
      .where("dueAt", "<=", Date.now())
      .limit(100)
      .get();

    for (const doc of due.docs) {
      const uid = doc.ref.parent.parent?.id;
      const parsed = reminderSchema.safeParse(doc.data());
      if (!uid || !parsed.success) {
        logger.warn("Skipping malformed reminder", { path: doc.ref.path });
        await doc.ref.update({ sentAt: -1 });
        continue;
      }
      const { title, body, url, dueAt } = parsed.data;
      // Don't deliver stale pushes (e.g. queued while the scheduler was down): a "sleep now" an hour late is wrong.
      const stale = group === "pushQueue" && Date.now() - dueAt > 30 * 60_000;
      const result = stale ? { sent: 0, failed: 0 } : await pushToUser(uid, { title, body, url });
      await doc.ref.update({ sentAt: Date.now() });
      logger.info(stale ? "Push skipped (stale)" : "Reminder sent", { path: doc.ref.path, ...result });
    }
  }
});

export { lookupFlight, flightLookupStatus, followTrip, walletExpiryAlerts } from "./travel.js";
export { linkSync, listNotify } from "./shopping.js";
export { findRecipes, mealsAiStatus, recipeFromUrl } from "./meals.js";
export { toolboxMcp } from "./mcp/server.js";
export { flightAlert, flightLive } from "./flightlive.js";
export { todoSync } from "./todos.js";
export { mcpConsent } from "./mcp/oauth.js";
export { ensureAccess } from "./access.js";
