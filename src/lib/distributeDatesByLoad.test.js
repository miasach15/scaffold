// Tests for distributeDatesByLoad's blockedDates param — days that must never be used
// (e.g. the day before a test), even if the ordinary load-based picking would otherwise
// land there because the calendar happens to look quiet on it. Note the front-loading
// pass (see dateHelpers.js) pulls each item to the earliest equally-or-more-open day it
// can reach, so an open calendar lands things as early as possible, not spread toward
// the end of the window.
import { describe, it, expect } from "vitest";
import { distributeDatesByLoad } from "./dateHelpers";

describe("distributeDatesByLoad — blockedDates", () => {
  it("never lands a step on a blocked date, picking the earliest open day instead", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-12", 1, [], [], null, undefined, new Set(["2026-09-10"]));
    expect(dates).toEqual(["2026-09-11"]);
  });

  it("still avoids the blocked date even when the pool is tight enough to pack multiple items per day", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-11", 4, [], [], null, undefined, new Set(["2026-09-10"]));
    expect(dates.every((d) => d !== "2026-09-10")).toBe(true);
    expect(dates.every((d) => d === "2026-09-11")).toBe(true);
  });

  it("falls back to not blocking when every day in the window would otherwise be excluded", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-10", 1, [], [], null, undefined, new Set(["2026-09-10"]));
    expect(dates).toEqual(["2026-09-10"]);
  });

  it("behaves exactly as before when no blockedDates are given", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-12", 3, [], []);
    expect(dates).toEqual(["2026-09-10", "2026-09-11", "2026-09-12"]);
  });
});

describe("distributeDatesByLoad — front-loading onto an open calendar", () => {
  it("a single item on a wide-open calendar lands on the EARLIEST day, not spread toward the end of the window", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-20", 1, [], []);
    expect(dates).toEqual(["2026-09-10"]);
  });

  it("skips a genuinely busier early day in favor of the next free one, instead of defaulting all the way to the last day", () => {
    const existingTasks = [{ date: "2026-09-10", duration: 500 }];
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-15", 1, existingTasks, []);
    expect(dates).toEqual(["2026-09-11"]);
  });

  it("front-loads several items without letting any of them cross each other", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-20", 2, [], []);
    expect(dates).toEqual(["2026-09-10", "2026-09-11"]);
  });
});

describe("distributeDatesByLoad — maxDays is a target, not a hard ceiling", () => {
  it("doesn't double up a day when there are more steps than the requested day count, but the wider window still has room", () => {
    // 5 steps, "pick days" asked for only 4 — but the window (Sep 10-14, 5 days) has a
    // 5th open day, so every step still gets its own day instead of two of them landing
    // on the same one while that day sits unused.
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-14", 5, [], [], 4);
    expect(new Set(dates).size).toBe(5);
  });
  it("still packs multiple steps per day once the whole window is genuinely too small, not just the requested day count", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-11", 4, [], [], 1);
    expect(dates.every((d) => d === "2026-09-10" || d === "2026-09-11")).toBe(true);
    expect(new Set(dates).size).toBeLessThan(4);
  });
});
