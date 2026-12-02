import { aisles, type Aisle } from "@toolbox/shared";

export const TOOL_ID = "shopping";
export const BASE = `/tools/${TOOL_ID}`;

/** Aisles in walking order for a typical supermarket. */
export const aisleOrder: readonly Aisle[] = aisles;

export const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
