import { describe, expect, it } from "vitest";
import {
  combineIngredients,
  draftFromAi,
  ingredientKey,
  isoMinutes,
  weekHas,
  weekStartOf,
  pageText,
  parseAiJson,
  planListMerge,
  stepIngredients,
  stepTimers,
  amountLabel,
  parseIngredientLine,
  recipeFromHtml,
  siteOf,
  weekDates,
} from "@toolbox/shared";

describe("parseIngredientLine", () => {
  it("reads amounts, units, names and notes", () => {
    expect(parseIngredientLine("2 tbsp olive oil")).toMatchObject({
      qty: 2,
      unit: "tbsp",
      name: "olive oil",
    });
    expect(parseIngredientLine("3 cloves garlic, minced")).toMatchObject({
      qty: 3,
      unit: "clove",
      name: "garlic",
      note: "minced",
    });
    expect(parseIngredientLine("200g chicken thighs (boneless)")).toMatchObject(
      { qty: 200, unit: "g", name: "chicken thighs", note: "boneless" },
    );
    expect(parseIngredientLine("1 1/2 cups rice")).toMatchObject({
      qty: 1.5,
      unit: "cup",
      name: "rice",
    });
    expect(parseIngredientLine("½ tsp salt")).toMatchObject({
      qty: 0.5,
      unit: "tsp",
      name: "salt",
    });
    expect(parseIngredientLine("1½ cups milk")).toMatchObject({
      qty: 1.5,
      unit: "cup",
    });
    expect(parseIngredientLine("2 onions")).toMatchObject({
      qty: 2,
      unit: "",
      name: "onions",
      aisle: "produce",
    });
    expect(parseIngredientLine("Salt to taste")).toMatchObject({
      qty: null,
      name: "Salt to taste",
    });
    expect(parseIngredientLine("2-3 carrots")).toMatchObject({
      qty: 3,
      name: "carrots",
    });
    // Real lines from a recipe site, with nested and empty-leading brackets.
    expect(
      parseIngredientLine("180g (6oz )  chicken breast (, thinly sliced)"),
    ).toMatchObject({
      qty: 180,
      unit: "g",
      name: "chicken breast",
      note: "6oz; thinly sliced",
      aisle: "meat",
    });
    expect(
      parseIngredientLine("1/2  onion (, sliced (white, brown, yellow))"),
    ).toMatchObject({
      qty: 0.5,
      name: "onion",
      note: "sliced (white, brown, yellow)",
    });
    expect(
      parseIngredientLine("1/2 tsp baking soda / bi-carb ((optional, Note 1))"),
    ).toMatchObject({
      unit: "tsp",
      name: "baking soda / bi-carb",
      note: "optional, Note 1",
      aisle: "pantry",
    });
    expect(parseIngredientLine("1 tbsp cornflour / corn starch").aisle).toBe(
      "pantry",
    );
    expect(
      parseIngredientLine(
        "1 1/2 tbsp light soy sauce (, or all purpose soy(Note 3))",
      ),
    ).toMatchObject({
      qty: 1.5,
      name: "light soy sauce",
      note: "or all purpose soy(Note 3)",
    });
    expect(parseIngredientLine("1 can of chickpeas")).toMatchObject({
      qty: 1,
      unit: "can",
      name: "chickpeas",
    });
  });
});

describe("ingredientKey", () => {
  it("ignores plurals, case and filler words", () => {
    expect(ingredientKey("Onions")).toBe(ingredientKey("onion"));
    expect(ingredientKey("fresh basil")).toBe("basil");
    expect(ingredientKey("tomatoes")).toBe("tomato");
    expect(ingredientKey("Berries")).toBe("berry");
    expect(ingredientKey("Large eggs")).toBe("egg");
  });
});

describe("combineIngredients", () => {
  it("adds up compatible units across recipes and scales", () => {
    const out = combineIngredients([
      {
        recipeTitle: "A",
        factor: 2,
        ingredients: [
          parseIngredientLine("1 onion"),
          parseIngredientLine("500g beef mince"),
        ],
      },
      {
        recipeTitle: "B",
        factor: 1,
        ingredients: [
          parseIngredientLine("2 onions"),
          parseIngredientLine("1 kg beef mince"),
          parseIngredientLine("Salt"),
        ],
      },
    ]);
    const onion = out.find((o) => o.key === "onion")!;
    expect(onion.qty).toBe(4);
    expect(onion.from).toEqual(["A", "B"]);
    const beef = out.find((o) => o.key === "beef mince")!;
    expect(beef).toMatchObject({ qty: 2, unit: "kg" });
    expect(out.find((o) => o.key === "salt")?.qty).toBeNull();
  });
  it("leaves out water and sizes, and says cups", () => {
    const out = combineIngredients([
      {
        recipeTitle: "A",
        factor: 2,
        ingredients: ["3/4 cup (185 ml) water", "1 medium carrot", "1 cup bean sprouts"].map(parseIngredientLine),
      },
    ]);
    expect(out.map((o) => [o.name, o.qty, o.unit])).toEqual([
      ["carrot", 2, ""],
      ["bean sprouts", 2, "cups"],
    ]);
  });
  it("converts spoons and drops amount-less duplicates", () => {
    const out = combineIngredients([
      {
        recipeTitle: "A",
        factor: 1,
        ingredients: [
          parseIngredientLine("2 tbsp olive oil"),
          parseIngredientLine("olive oil"),
        ],
      },
      {
        recipeTitle: "B",
        factor: 1,
        ingredients: [parseIngredientLine("3 tsp olive oil")],
      },
    ]);
    expect(out.filter((o) => o.key === "olive oil")).toEqual([
      expect.objectContaining({ qty: 3, unit: "tbsp" }),
    ]);
  });
});

describe("weeks", () => {
  it("finds Monday and the week's dates", () => {
    // Weeks start on Sunday.
    expect(weekStartOf(new Date(2026, 11, 2))).toBe("2026-11-29");
    expect(weekStartOf(new Date(2026, 10, 29))).toBe("2026-11-29");
    expect(weekStartOf(new Date(2026, 11, 5))).toBe("2026-11-29");
    expect(weekStartOf(new Date(2026, 11, 6))).toBe("2026-12-06");
    expect(weekHas("2026-11-29", "2026-12-05")).toBe(true);
    expect(weekHas("2026-11-29", "2026-12-06")).toBe(false);
    // A week made before the switch still covers Monday to Sunday.
    expect(weekHas("2026-11-30", "2026-12-06")).toBe(true);
    expect(weekDates("2026-11-30")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });
});

describe("recipe pages", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify(
    {
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", name: "x" },
        {
          "@type": ["Recipe"],
          name: "Chicken &amp; Rice",
          recipeYield: ["4", "4 servings"],
          totalTime: "PT1H5M",
          image: { url: "https://x.test/a.jpg" },
          recipeCategory: "Dinner",
          recipeIngredient: ["2 cups rice", "4 chicken thighs"],
          recipeInstructions: [
            {
              "@type": "HowToSection",
              name: "Prep",
              itemListElement: [
                { "@type": "HowToStep", text: "Wash the rice." },
              ],
            },
            { "@type": "HowToStep", text: "<p>Cook it all.</p>" },
          ],
        },
      ],
    },
  )}</script></head><body>hi</body></html>`;
  it("reads schema.org JSON-LD in a @graph", () => {
    const r = recipeFromHtml(html, "https://www.example.com/r/1")!;
    expect(r).toMatchObject({
      title: "Chicken & Rice",
      servings: 4,
      totalMinutes: 65,
      imageUrl: "https://x.test/a.jpg",
      sourceSite: "example.com",
      mealTypes: ["dinner"],
      steps: ["Wash the rice.", "Cook it all."],
    });
    expect(r.ingredients).toHaveLength(2);
  });
  it("returns null without recipe data", () => {
    expect(
      recipeFromHtml("<html><body>nope</body></html>", "https://a.b"),
    ).toBeNull();
  });
  it("helpers", () => {
    expect(isoMinutes("PT45M")).toBe(45);
    expect(isoMinutes("P0DT1H")).toBe(60);
    expect(siteOf("https://www.bbcgoodfood.com/x")).toBe("bbcgoodfood.com");
    expect(pageText("<script>x</script><p>Hello</p><p>there</p>")).toBe(
      "Hello there",
    );
  });
  it("tidies AI output", () => {
    const d = draftFromAi(
      {
        title: "Soup",
        servings: "3",
        ingredients: ["1 leek", { qty: 2, unit: "cups", name: "stock" }],
        steps: ["Simmer"],
        mealTypes: ["lunch", "brunch"],
      },
      "https://s.test/soup",
    )!;
    expect(d).toMatchObject({
      title: "Soup",
      servings: 3,
      mealTypes: ["lunch"],
      sourceSite: "s.test",
    });
    expect(d.ingredients[1]).toMatchObject({
      qty: 2,
      unit: "cup",
      name: "stock",
    });
    expect(draftFromAi({ title: "" }, null)).toBeNull();
  });
});

describe("parseAiJson", () => {
  it("finds JSON in fenced or chatty replies", () => {
    expect(parseAiJson('```json\n[{"a":1}]\n```')).toEqual([{ a: 1 }]);
    expect(parseAiJson('Here you go: {"ok": true} Enjoy!')).toEqual({
      ok: true,
    });
    expect(parseAiJson("no json")).toBeNull();
  });
});

describe("amountLabel and small amounts", () => {
  it("writes amounts as cooks do", () => {
    expect(amountLabel(0.5, "tsp")).toBe("½ tsp");
    expect(amountLabel(1.5, "tbsp")).toBe("1½ tbsp");
    expect(amountLabel(0.75, "cup")).toBe("¾ cup");
    expect(amountLabel(2, "cup")).toBe("2 cups");
    expect(amountLabel(0.5, "")).toBe("½");
    expect(amountLabel(180, "g")).toBe("180 g");
    expect(amountLabel(1000, "g")).toBe("1 kg");
    expect(amountLabel(1500, "ml")).toBe("1.5 L");
    expect(amountLabel(1.25, "kg")).toBe("1.25 kg");
    expect(amountLabel(null, "")).toBe("");
  });
  it("reads pinches and dashes", () => {
    expect(parseIngredientLine("Dash of white pepper ((or black))")).toMatchObject({ qty: 1, unit: "dash", name: "white pepper", note: "or black", aisle: "pantry" });
    expect(parseIngredientLine("a pinch of salt")).toMatchObject({ qty: 1, unit: "pinch", name: "salt" });
    expect(parseIngredientLine("5 - 6  stems choy sum ((or other Asian greens))")).toMatchObject({ qty: 6, unit: "stem", name: "choy sum" });
  });
});

describe("planListMerge", () => {
  const item = (name: string, qty: number | null, unit = "", status: "need" | "cart" = "need") => ({
    name,
    key: name.toLowerCase(),
    qty,
    unit,
    note: "",
    aisle: "produce" as const,
    status,
    addedBy: "u",
    addedAt: 0,
    fromStaples: false,
    checkedBy: null,
    checkedAt: null,
    todo: null,
    meals: null,
    via: null,
  });
  const need = (name: string, qty: number | null, unit = "") => ({ key: name, name, qty, unit, aisle: "produce" as const, from: ["A"] });
  it("tops up what's waiting (plural or not), rounds whole things up, and badges new items", () => {
    const plan = planListMerge(
      [
        { id: "a", item: item("Onions", 1) },
        { id: "b", item: item("Rice", null) },
        { id: "c", item: item("Garlic", 1, "", "cart") },
      ],
      [need("onion", 2), need("rice", 500, "g"), need("garlic", 3), need("lemon", 0.5)],
      { uid: "u", weekId: "w", label: "Meals · 1 – 7 Dec", now: 1, via: "Claude" },
    );
    expect(plan.updates).toEqual([
      { id: "a", patch: { qty: 3 } },
      { id: "b", patch: { qty: 500, unit: "g" } },
    ]);
    expect(plan.creates.map((c) => [c.name, c.qty, c.meals?.label, c.via])).toEqual([
      ["Garlic", 3, "Meals · 1 – 7 Dec", "Claude"],
      ["Lemon", 1, "Meals · 1 – 7 Dec", "Claude"],
    ]);
  });
});

describe("cooking mode", () => {
  // Steps from a real recipe in the library (beyondkimchee.com bibimbap) and some edge cases.
  it("finds timers and names them after the step's label and cooking word", () => {
    const t = (s: string, n = 1) => stepTimers(s, n).map((x) => [x.label, x.seconds, x.maxSeconds, x.text]);
    expect(t("Soybean Sprouts: Blanch the sprouts in boiling water for 5 minutes, then drain.")).toEqual([["Soybean Sprouts · blanch", 300, null, "5 min"]]);
    expect(t("Radish: Heat 1 tablespoon oil. Add 2 teaspoons garlic and cook for 30 seconds. Cover and cook until tender, about 2 minutes.")).toEqual([["Radish · cook", 120, null, "2 min"]]);
    expect(t("Zucchini: Add 2 teaspoons garlic. Stir-fry 1–2 minutes until soft.")).toEqual([["Zucchini · stir-fry", 60, 120, "1–2 min"]]);
    expect(t("Simmer for 12 minutes, stirring now and then.", 2)).toEqual([["Simmer", 720, null, "12 min"]]);
    expect(t("Roast for 1 hr 20 mins.")).toEqual([["Roast", 4800, null, "1 h 20"]]);
    expect(t("Bake for 1½ hours.")).toEqual([["Bake", 5400, null, "1 h 30"]]);
    expect(t("Leave to rise for an hour and a half.")).toEqual([["Rise", 5400, null, "1 h 30"]]);
    expect(t("Chill for half an hour.")).toEqual([["Chill", 1800, null, "30 min"]]);
    expect(t("Boil for ten to fifteen minutes.")).toEqual([["Boil", 600, 900, "10–15 min"]]);
    expect(t("Soften for 5 minutes, then simmer for 12 minutes.")).toEqual([["Soften", 300, null, "5 min"], ["Simmer", 720, null, "12 min"]]);
    expect(t("Make the sauce up to 2 hours ahead.", 3)).toEqual([]);
    expect(t("Cook until golden.")).toEqual([]);
    expect(t("Arrange on plates and serve.", 9)).toEqual([]);
    expect(t("Put it in the oven for 20 minutes.", 4)).toEqual([["Step 4", 1200, null, "20 min"]]);
  });
  it("finds the ingredients a step uses", () => {
    const ings = ["2 onions, diced", "300 g orzo", "1 lemon", "750 ml chicken stock", "2 tbsp olive oil", "Salt"].map(parseIngredientLine);
    const names = (s: string) => stepIngredients(s, ings).map((i) => i.name);
    expect(names("Soften the onions, then stir in the orzo, the lemon zest and the stock.")).toEqual(["onions", "orzo", "lemon", "chicken stock"]);
    expect(names("Bring to the boil and season with salt.")).toEqual(["Salt"]);
  });
});
