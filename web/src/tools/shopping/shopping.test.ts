import { describe, expect, it } from "vitest";
import {
  amountText,
  guessAisle,
  itemKey,
  lastStaplesRun,
  matchSuggestions,
  parseQuickAdd,
  recordPurchase,
  staplesDue,
  suggestStaples,
  weekNumber,
} from "@toolbox/shared";

describe("names and amounts", () => {
  it("normalises names into keys", () => {
    expect(itemKey("  Greek   Yoghurt! ")).toBe("greek yoghurt");
    expect(itemKey("Salt/pepper")).toBe("salt-pepper");
  });

  it("reads an amount typed with the name", () => {
    expect(parseQuickAdd("2 milk")).toEqual({ name: "milk", qty: 2, unit: "" });
    expect(parseQuickAdd("milk x2")).toEqual({ name: "milk", qty: 2, unit: "" });
    expect(parseQuickAdd("1.5 kg rice")).toEqual({ name: "rice", qty: 1.5, unit: "kg" });
    expect(parseQuickAdd("rice 5kg")).toEqual({ name: "rice", qty: 5, unit: "kg" });
    expect(parseQuickAdd("milk 2 l")).toEqual({ name: "milk", qty: 2, unit: "L" });
    expect(parseQuickAdd("7up")).toEqual({ name: "7up", qty: null, unit: "" });
    expect(parseQuickAdd("Dishwasher tablets")).toEqual({ name: "Dishwasher tablets", qty: null, unit: "" });
  });

  it("formats amounts", () => {
    expect(amountText(2, "L")).toBe("2 L");
    expect(amountText(1.5, "kg")).toBe("1.5 kg");
    expect(amountText(6, "")).toBe("6");
    expect(amountText(null, "")).toBe("");
  });
});

describe("aisles", () => {
  it.each([
    ["Milk", "dairy"],
    ["Eggs", "dairy"],
    ["Greek yoghurt", "dairy"],
    ["Tomatoes", "produce"],
    ["Watermelon", "produce"],
    ["Strawberries", "produce"],
    ["Sourdough", "bakery"],
    ["Chicken thighs", "meat"],
    ["Olive oil", "pantry"],
    ["Peanut butter", "pantry"],
    ["Coconut milk", "pantry"],
    ["Orange juice", "drinks"],
    ["Water 6x1.5 L", "drinks"],
    ["Ice cream", "frozen"],
    ["Frozen peas", "frozen"],
    ["Dishwasher tablets", "household"],
    ["Foil", "household"],
    ["Bin bags", "household"],
    ["Birthday candles", "other"],
  ])("%s → %s", (name, aisle) => {
    expect(guessAisle(name)).toBe(aisle);
  });

  it("remembers where you moved it", () => {
    expect(guessAisle("Tahini", "dairy")).toBe("dairy");
  });
});

describe("staples schedule", () => {
  const offset = 180; // Riyadh
  const thu = { staplesDay: 4, staplesHour: 18 };
  const at = (iso: string) => Date.parse(iso);

  it("finds the latest Thursday 18:00 that has passed", () => {
    expect(lastStaplesRun(thu, at("2026-12-03T14:59Z"), offset)).toBe("2026-11-26"); // Thu 17:59 local
    expect(lastStaplesRun(thu, at("2026-12-03T15:00Z"), offset)).toBe("2026-12-03"); // Thu 18:00 local
    expect(lastStaplesRun(thu, at("2026-12-06T09:00Z"), offset)).toBe("2026-12-03"); // Sunday after
    expect(lastStaplesRun({ staplesDay: null, staplesHour: 18 }, at("2026-12-06T09:00Z"), offset)).toBeNull();
  });

  it("runs once per week, and not for a week before the list existed", () => {
    const list = { ...thu, staplesAddedFor: null, createdAt: at("2026-12-01T08:00Z") };
    expect(staplesDue(list, at("2026-12-02T08:00Z"), offset)).toBeNull(); // last run (26 Nov) predates the list
    expect(staplesDue(list, at("2026-12-03T16:00Z"), offset)).toBe("2026-12-03");
    expect(staplesDue({ ...list, staplesAddedFor: "2026-12-03" }, at("2026-12-04T08:00Z"), offset)).toBeNull();
    expect(staplesDue({ ...list, staplesAddedFor: "2026-12-03" }, at("2026-12-10T16:00Z"), offset)).toBe("2026-12-10");
  });
});

describe("history", () => {
  const now = Date.parse("2026-12-03T10:00Z");
  const w = weekNumber(now);

  it("counts purchases and keeps the usual amount", () => {
    const first = recordPurchase(undefined, { name: "Milk", qty: 2, unit: "L", aisle: "dairy" }, now, w);
    const second = recordPurchase(first, { name: "Milk", qty: null, unit: "", aisle: "dairy" }, now + 7 * 864e5, w + 1);
    expect([second.count, second.qty, second.unit, second.weeks]).toEqual([2, 2, "L", [w, w + 1]]);
  });

  it("suggests staples bought in 3 of the last 4 weeks", () => {
    const h = [
      {
        id: "milk",
        name: "Milk",
        count: 9,
        lastAt: now,
        qty: 2,
        unit: "L",
        aisle: "dairy" as const,
        weeks: [w - 3, w - 1, w],
      },
      {
        id: "eggs",
        name: "Eggs",
        count: 9,
        lastAt: now,
        qty: null,
        unit: "",
        aisle: "dairy" as const,
        weeks: [w - 2, w - 1, w],
      },
      {
        id: "cake",
        name: "Cake",
        count: 2,
        lastAt: now,
        qty: null,
        unit: "",
        aisle: "bakery" as const,
        weeks: [w - 9, w],
      },
    ];
    expect(suggestStaples(h, new Set(["eggs"]), w).map((x) => x.id)).toEqual(["milk"]);
  });

  it("ranks quick-add matches: exact, then starts-with, then most bought", () => {
    const pool = [
      { id: "mint", name: "Mint", count: 3 },
      { id: "milk", name: "Milk", count: 23 },
      { id: "mince", name: "Mince", count: 6 },
      { id: "oat milk", name: "Oat milk", count: 4 },
      { id: "rice", name: "Rice", count: 9 },
    ];
    expect(matchSuggestions("mi", pool).map((p) => p.id)).toEqual(["milk", "mince", "mint", "oat milk"]);
    expect(matchSuggestions("milk", pool).map((p) => p.id)).toEqual(["milk", "oat milk"]);
  });
});
