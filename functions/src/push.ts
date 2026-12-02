import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { deviceSchema, paths, type PushData } from "@toolbox/shared";

const STALE_TOKEN_ERRORS = new Set([
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
]);

/**
 * Sends a data-only web push to every registered device of a user and prunes
 * tokens FCM reports as dead. The service worker renders the notification.
 */
export async function pushToUser(uid: string, data: PushData): Promise<{ sent: number; failed: number }> {
  const db = getFirestore();
  const snapshot = await db.collection(paths.devices(uid)).get();
  const devices = snapshot.docs.flatMap((doc) => {
    const parsed = deviceSchema.safeParse(doc.data());
    return parsed.success ? [{ ref: doc.ref, token: parsed.data.token }] : [];
  });
  if (devices.length === 0) return { sent: 0, failed: 0 };

  const response = await getMessaging().sendEachForMulticast({
    tokens: devices.map((d) => d.token),
    data,
    webpush: { headers: { Urgency: "high", TTL: "86400" }, fcmOptions: { link: data.url } },
  });

  await Promise.all(
    response.responses.map((r, i) => {
      const device = devices[i];
      if (!r.success && device && r.error && STALE_TOKEN_ERRORS.has(r.error.code)) {
        return device.ref.delete();
      }
      return undefined;
    }),
  );

  return { sent: response.successCount, failed: response.failureCount };
}
