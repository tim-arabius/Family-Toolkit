import { describe, expect, it } from "vitest";
import { dueTone, isFor, sortTodos } from "./todos";

const t = (
  over: Partial<{ status: "todo" | "doing" | "done"; due: string | null; createdAt: number; doneAt: number | null }>,
) => ({
  status: "todo" as const,
  due: null,
  createdAt: 1,
  doneAt: null,
  ...over,
});

describe("dueTone", () => {
  it("flags overdue, today, this week and later", () => {
    expect(dueTone("2026-12-01", "todo", "2026-12-03")?.tone).toBe("bad");
    expect(dueTone("2026-12-03", "todo", "2026-12-03")?.text).toBe("Due today");
    expect(dueTone("2026-12-04", "doing", "2026-12-03")?.text).toBe("Due tomorrow");
    expect(dueTone("2026-12-08", "todo", "2026-12-03")).toMatchObject({ tone: "warn", text: "Due in 5 days" });
    expect(dueTone("2027-01-20", "todo", "2026-12-03")?.tone).toBe("muted");
  });
  it("never nags about done items or items with no deadline", () => {
    expect(dueTone("2026-11-01", "done", "2026-12-03")?.tone).toBe("muted");
    expect(dueTone(null, "todo")).toBeNull();
  });
});

describe("sortTodos", () => {
  it("puts open items by deadline first, undated after, done last", () => {
    const list = [
      t({ due: null, createdAt: 1 }),
      t({ status: "done", due: "2026-12-01", doneAt: 5 }),
      t({ due: "2026-12-20" }),
      t({ status: "doing", due: "2026-12-05" }),
    ];
    expect(sortTodos(list).map((x) => `${x.status}:${x.due}`)).toEqual([
      "doing:2026-12-05",
      "todo:2026-12-20",
      "todo:null",
      "done:2026-12-01",
    ]);
  });
});

describe("isFor", () => {
  it("treats an empty list as everyone", () => {
    expect(isFor({ forUids: [] }, "a")).toBe(true);
    expect(isFor({ forUids: ["b"] }, "a")).toBe(false);
  });
});
