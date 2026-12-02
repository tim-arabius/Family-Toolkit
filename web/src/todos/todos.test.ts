import { describe, expect, it } from "vitest";
import { matchList, nextDue, parseQuickTodo, remindInstant } from "@toolbox/shared";

// Wednesday 2 Dec 2026, 10:30 local.
const now = new Date(2026, 11, 2, 10, 30);
const p = (s: string) => parseQuickTodo(s, now);

describe("quick add", () => {
  it("reads dates, times, lists and people", () => {
    expect(p("Call plumber fri 9am #home @alex")).toEqual({ title: "Call plumber", due: "2026-12-04", time: "09:00", repeat: "none", list: "home", person: "alex" });
    expect(p("pay rent tomorrow")).toMatchObject({ title: "Pay rent", due: "2026-12-03", time: null });
    expect(p("dentist 12 dec 14:30")).toMatchObject({ title: "Dentist", due: "2026-12-12", time: "14:30" });
    expect(p("renew passport jan 5")).toMatchObject({ title: "Renew passport", due: "2027-01-05" });
    expect(p("send report next week")).toMatchObject({ title: "Send report", due: "2026-12-07" });
    expect(p("water plants in 3 days")).toMatchObject({ due: "2026-12-05" });
    expect(p("team call next wed")).toMatchObject({ title: "Team call", due: "2026-12-16" });
    expect(p("ring mum at 6pm")).toMatchObject({ title: "Ring mum", due: "2026-12-02", time: "18:00" });
    expect(p("alarm check 7am")).toMatchObject({ due: "2026-12-03", time: "07:00" }); // already past today
    expect(p("call Mike tonight")).toMatchObject({ title: "Call Mike", due: "2026-12-02", time: "20:00" });
    expect(p("Fix bathroom tap")).toMatchObject({ title: "Fix bathroom tap", due: null, time: null, list: null });
  });
  it("reads repeats", () => {
    expect(p("take bins out every monday #home")).toMatchObject({ title: "Take bins out", repeat: "weekly", due: "2026-12-07", list: "home" });
    expect(p("vitamins every day 8am")).toMatchObject({ title: "Vitamins", repeat: "daily", time: "08:00" });
    expect(p("pay credit card monthly")).toMatchObject({ title: "Pay credit card", repeat: "monthly", due: "2026-12-02" });
    expect(p("Tuesday's meeting notes weekly").repeat).toBe("weekly");
  });
  it("matches lists by name or prefix", () => {
    const lists = [{ name: "Home" }, { name: "Personal" }, { name: "Work" }];
    expect(matchList("home", lists)?.name).toBe("Home");
    expect(matchList("pers", lists)?.name).toBe("Personal");
    expect(matchList("garden", lists)).toBeNull();
  });
});

describe("repeats and reminders", () => {
  it("moves a repeating to-do to its next date after today", () => {
    expect(nextDue("2026-12-02", "daily", "2026-12-02")).toBe("2026-12-03");
    expect(nextDue("2026-11-25", "weekly", "2026-12-02")).toBe("2026-12-09");
    expect(nextDue("2026-01-31", "monthly", "2026-01-31")).toBe("2026-02-28");
    expect(nextDue(null, "weekly", "2026-12-02")).toBe("2026-12-09");
    expect(nextDue("2026-12-02", "none", "2026-12-02")).toBeNull();
  });
  it("works out the reminder time locally", () => {
    expect(remindInstant({ due: "2026-12-04", time: "09:00", remind: true })).toBe(new Date(2026, 11, 4, 9, 0).getTime());
    expect(remindInstant({ due: "2026-12-04", time: null, remind: true })).toBeNull();
    expect(remindInstant({ due: "2026-12-04", time: "09:00", remind: false })).toBeNull();
  });
});
