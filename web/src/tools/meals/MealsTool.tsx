import { Route, Routes, useLocation } from "react-router";
import { TimerStack } from "./components/TimerStack";
import { MealsProvider } from "./context";
import { WeeksScreen } from "./screens/WeeksScreen";
import { WeekScreen } from "./screens/WeekScreen";
import { PickScreen } from "./screens/PickScreen";
import { AddRecipeScreen } from "./screens/AddRecipeScreen";
import { RecipeScreen } from "./screens/RecipeScreen";
import { EditRecipeScreen } from "./screens/EditRecipeScreen";
import { PlanRecipeScreen } from "./screens/PlanRecipeScreen";
import { LibraryScreen } from "./screens/LibraryScreen";
import { ShopScreen } from "./screens/ShopScreen";
import { ShareScreen } from "./screens/ShareScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { CookScreen } from "./screens/CookScreen";

/**
 * Meals: plan each week's breakfasts, lunches and dinners from a recipe library everyone shares,
 * add recipes from a link or by describing them (AI), and send the week's ingredients to a
 * shopping list. Data: weeks/{id}, recipes/{id}, config/meals; see shared/src/meals.ts.
 */
export default function MealsTool() {
  return (
    <MealsProvider>
      <OtherTimers />
      <Routes>
        <Route index element={<WeeksScreen />} />
        <Route path="recipes" element={<LibraryScreen />} />
        <Route path="add" element={<AddRecipeScreen />} />
        <Route path="settings" element={<SettingsScreen />} />
        <Route path="r/:recipeId" element={<RecipeScreen />} />
        <Route path="cook/:recipeId" element={<CookScreen />} />
        <Route path="r/:recipeId/edit" element={<EditRecipeScreen />} />
        <Route path="r/:recipeId/plan" element={<PlanRecipeScreen />} />
        <Route path="w/:weekId" element={<WeekScreen />} />
        <Route path="w/:weekId/pick/:slot" element={<PickScreen />} />
        <Route path="w/:weekId/shop" element={<ShopScreen />} />
        <Route path="w/:weekId/share" element={<ShareScreen />} />
      </Routes>
    </MealsProvider>
  );
}

/** Cooking timers still running after leaving cooking mode (they ring here too). */
function OtherTimers() {
  const cooking = useLocation().pathname.includes("/cook/");
  return cooking ? null : <TimerStack />;
}
