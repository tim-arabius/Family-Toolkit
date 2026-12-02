import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useParams } from "react-router";
import { CalendarDays } from "lucide-react";
import type { MealWeek, Recipe } from "@toolbox/shared";
import type { WithId } from "@/lib/firestore";
import { useUser } from "@/auth/AuthProvider";
import { EmptyState } from "@/ui";
import { FullScreenSpinner } from "@/components/FullScreenSpinner";
import type { Person } from "@/tools/shopping/data";
import { useRecipes, useWeeks } from "./data";

interface MealsCtx {
  me: Person;
  weeks: WithId<MealWeek>[];
  recipes: WithId<Recipe>[];
  recipe: (id: string) => WithId<Recipe> | undefined;
  loading: boolean;
}
const Ctx = createContext<MealsCtx | null>(null);

/** Weeks I'm on and the shared recipe library, loaded once for every Meals screen. */
export function MealsProvider({ children }: { children: ReactNode }) {
  const user = useUser();
  const weeks = useWeeks(user.uid);
  const recipes = useRecipes();
  const value = useMemo<MealsCtx>(() => {
    const byId = new Map(recipes.data.map((r) => [r.id, r]));
    return {
      me: {
        uid: user.uid,
        name: user.displayName ?? "",
        email: (user.email ?? "").toLowerCase(),
      },
      weeks: [...weeks.data].sort((a, b) => b.start.localeCompare(a.start)),
      recipes: [...recipes.data].sort((a, b) => a.title.localeCompare(b.title)),
      recipe: (id) => byId.get(id),
      loading: weeks.loading || recipes.loading,
    };
  }, [user, weeks, recipes]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useMeals(): MealsCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMeals outside MealsProvider");
  return c;
}

/** The week in the URL (/w/:weekId…), or a not-found screen. */
export function useWeekParam(): WithId<MealWeek> | null | "loading" {
  const { weeks, loading } = useMeals();
  const id = useParams().weekId;
  const w = weeks.find((x) => x.id === id);
  if (w) return w;
  return loading ? "loading" : null;
}

export function WeekGate({
  children,
}: {
  children: (w: WithId<MealWeek>) => ReactNode;
}) {
  const w = useWeekParam();
  if (w === "loading") return <FullScreenSpinner />;
  if (!w)
    return (
      <EmptyState icon={CalendarDays} title="Week not found">
        It may have been deleted, or it isn't shared with you.
      </EmptyState>
    );
  return <>{children(w)}</>;
}
