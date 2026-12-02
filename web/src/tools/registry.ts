import { lazy } from "react";
import { CookingPot, Dumbbell, Plane, ShoppingCart, StickyNote } from "lucide-react";
import type { ToolDefinition } from "./types";

/**
 * Every tool in the app. To add one:
 *   1. Create src/tools/<id>/ with a default-exported component.
 *   2. Add an entry here.
 * See docs/ADDING_A_TOOL.md.
 */
export const tools: readonly ToolDefinition[] = [
  {
    id: "lifting",
    name: "Lifting",
    description: "Log lifts, track PRs and estimated 1RMs, % calculator with bar loading.",
    icon: Dumbbell,
    category: "health",
    component: lazy(() => import("./lifting/LiftingTool")),
  },
  {
    id: "travel",
    name: "Travel",
    description:
      "Trips with flights, trains and lodging, tickets and documents offline, a passport & visa wallet with expiry alerts.",
    icon: Plane,
    category: "travel",
    component: lazy(() => import("./travel/TravelTool")),
  },
  {
    id: "shopping",
    name: "Shopping",
    description:
      "Shared weekly shopping lists: staples that come back each week, quick add from what you buy, by aisle.",
    icon: ShoppingCart,
    category: "productivity",
    component: lazy(() => import("./shopping/ShoppingTool")),
  },
  {
    id: "meals",
    name: "Meals",
    description:
      "Plan each week's meals from a shared recipe library, add recipes from a link or by describing them, and send the shopping to a list.",
    icon: CookingPot,
    category: "other",
    component: lazy(() => import("./meals/MealsTool")),
  },
  {
    id: "notes",
    name: "Notes",
    description: "Quick notes — example tool showing the typed Firestore pattern.",
    icon: StickyNote,
    category: "productivity",
    component: lazy(() => import("./notes/NotesTool")),
  },
];

export function findTool(id: string | undefined): ToolDefinition | undefined {
  return tools.find((t) => t.id === id);
}
