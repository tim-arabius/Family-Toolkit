/**
 * The Claude connector (MCP). See functions/src/mcp/.
 *
 *   users/{uid}/mcpGrants/{grantId}   McpGrant: one connected assistant (Disconnect = delete it)
 *   users/{uid}/mcpLog/{id}           McpLogEntry: what it changed, newest first in Settings
 */
import { z } from "zod";
import { epochMs } from "./models.js";

export const mcpGrantSchema = z.object({
  clientName: z.string().default("Claude"),
  clientId: z.string(),
  email: z.string().default(""),
  name: z.string().default(""),
  createdAt: epochMs,
  lastUsedAt: epochMs.nullable().default(null),
});
export type McpGrant = z.infer<typeof mcpGrantSchema>;

export const mcpAreas = ["travel", "meals", "shopping", "lifting", "todos"] as const;
export type McpArea = (typeof mcpAreas)[number];

export const mcpLogSchema = z.object({
  at: epochMs,
  area: z.enum(mcpAreas),
  /** "Planned 5 dinners" */
  text: z.string(),
  /** "Meals · 14–20 Dec" */
  where: z.string().default(""),
  /** In-app path to open, e.g. /tools/meals/w/abc. */
  link: z.string().nullable().default(null),
  clientName: z.string().default("Claude"),
});
export type McpLogEntry = z.infer<typeof mcpLogSchema>;

export interface McpConsentRequest {
  requestId: string;
  action: "info" | "allow" | "deny";
}
export interface McpConsentResponse {
  clientName: string;
  /** Where to send the browser next (back to Claude), once allowed or denied. */
  redirect: string | null;
}

/** Shown as the "who added it" on things an assistant adds, e.g. "Claude for Sam". */
export const assistantLabel = (clientName: string) => (/claude/i.test(clientName) ? "Claude" : clientName || "Assistant");
