import { z } from "zod";

/** Timestamps are stored as epoch milliseconds to keep models portable across client/admin SDKs. */
export const epochMs = z.number().int().nonnegative();

export const userProfileSchema = z.object({
  displayName: z.string().nullable(),
  email: z.string().email().nullable(),
  photoURL: z.string().url().nullable(),
  timeZone: z.string(),
  createdAt: epochMs,
  lastLoginAt: epochMs,
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const deviceSchema = z.object({
  token: z.string().min(1),
  userAgent: z.string(),
  createdAt: epochMs,
  lastSeenAt: epochMs,
});
export type Device = z.infer<typeof deviceSchema>;

/**
 * A generic scheduled notification. Any tool can create one; the
 * `dispatchReminders` Cloud Function sends it via FCM when it is due.
 */
export const reminderSchema = z.object({
  toolId: z.string().min(1),
  title: z.string().min(1).max(120),
  body: z.string().max(500).default(""),
  /** In-app path to open when the notification is tapped, e.g. "/tools/notes". */
  url: z.string().startsWith("/").default("/"),
  dueAt: epochMs,
  sentAt: epochMs.nullable().default(null),
  createdAt: epochMs,
  /** Lets a tool replace a batch of its pushes at once, e.g. "jetlag:{tripId}". */
  group: z.string().default(""),
});
export type Reminder = z.infer<typeof reminderSchema>;

/** Shape of the `data` payload in every push message we send. */
export interface PushData {
  title: string;
  body: string;
  url: string;
  [key: string]: string;
}

/** Response of the `sendTestPush` callable function. */
export interface SendTestPushResponse {
  sent: number;
  failed: number;
}

/** access/{email}: who can use this Toolbox. */
export const accessRoles = ["admin", "member"] as const;
export type AccessRole = (typeof accessRoles)[number];
export const accessEntrySchema = z.object({
  role: z.enum(accessRoles).default("member"),
  addedBy: z.string().default(""),
  addedAt: epochMs.default(0),
});
export type AccessEntry = z.infer<typeof accessEntrySchema>;
