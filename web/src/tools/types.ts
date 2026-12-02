import type { ComponentType, LazyExoticComponent } from "react";
import type { LucideIcon } from "lucide-react";
import type { Accent } from "@/ui/accents";

/** Dashboard sections, in display order, with the accent their tools use by default. */
export const toolCategories = {
  productivity: { label: "Productivity", accent: "amber" },
  health: { label: "Health & fitness", accent: "rose" },
  finance: { label: "Money", accent: "emerald" },
  travel: { label: "Travel", accent: "sky" },
  other: { label: "Other", accent: "violet" },
} as const satisfies Record<string, { label: string; accent: Accent }>;
export type ToolCategory = keyof typeof toolCategories;

export interface ToolDefinition {
  /** URL slug and Firestore namespace: users/{uid}/tools/{id}/... Never change once data exists. */
  id: string;
  name: string;
  description: string;
  /** Any lucide-react icon. */
  icon: LucideIcon;
  category: ToolCategory;
  /** Override the category's accent colour (rarely needed). */
  accent?: Accent;
  /** Lazy-loaded so each tool is its own JS chunk. */
  component: LazyExoticComponent<ComponentType>;
}

export function toolAccent(tool: ToolDefinition): Accent {
  return tool.accent ?? toolCategories[tool.category].accent;
}
