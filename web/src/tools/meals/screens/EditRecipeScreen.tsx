import { useNavigate, useParams } from "react-router";
import { BookOpen } from "lucide-react";
import { EmptyState } from "@/ui";
import { updateRecipe } from "../data";
import { useMeals } from "../context";
import { RecipeForm } from "../components/RecipeForm";
import { BASE } from "../model";

/** Fix up a library recipe. Anyone can; it's shared. */
export function EditRecipeScreen() {
  const { recipe } = useMeals();
  const navigate = useNavigate();
  const r = recipe(useParams().recipeId ?? "");
  if (!r)
    return (
      <EmptyState icon={BookOpen} title="Recipe not found">
        It may have been deleted.
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-[26px] leading-tight font-bold">Edit recipe</h1>
      <RecipeForm
        key={r.id}
        draft={r}
        submitLabel="Save"
        onSubmit={async (d) => {
          await updateRecipe(r.id, {
            title: d.title,
            servings: d.servings,
            totalMinutes: d.totalMinutes,
            mealTypes: d.mealTypes,
            ingredients: d.ingredients,
            steps: d.steps,
          });
          navigate(`${BASE}/r/${r.id}`, { replace: true });
        }}
      />
    </div>
  );
}
