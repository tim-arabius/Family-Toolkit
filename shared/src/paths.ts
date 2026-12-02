/**
 * Single source of truth for Firestore paths. Everything a user owns lives
 * under users/{uid}, which is what firestore.rules locks down.
 *
 *   users/{uid}                                  UserProfile
 *   users/{uid}/devices/{deviceId}               Device (FCM push token)
 *   users/{uid}/reminders/{reminderId}           Reminder (scheduled push, listed in the app)
 *   users/{uid}/pushQueue/{id}                   Reminder-shaped push not listed (e.g. jet lag alerts)
 *   users/{uid}/tools/{toolId}/{collection}/{id} per-tool data
 */
export const paths = {
  user: (uid: string) => `users/${uid}`,
  devices: (uid: string) => `users/${uid}/devices`,
  device: (uid: string, deviceId: string) => `users/${uid}/devices/${deviceId}`,
  reminders: (uid: string) => `users/${uid}/reminders`,
  pushQueue: (uid: string) => `users/${uid}/pushQueue`,
  toolCollection: (uid: string, toolId: string, collection: string) => `users/${uid}/tools/${toolId}/${collection}`,
} as const;
