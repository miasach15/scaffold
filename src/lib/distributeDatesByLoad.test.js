// Tests for distributeDatesByLoad's blockedDates param — days that must never be used
// (e.g. the day before a test), even if the ordinary load-based picking would otherwise
// land there because the calendar happens to look quiet on it.
import { describe, it, expect } from "vitest";
import { distributeDatesByLoad } from "./dateHelpers";

describe("distributeDatesByLoad — blockedDates", () => {
  it("never lands a step on a blocked date, picking an open day instead", () => {
    const dates = distributeDatesByLoad("2026-09-10", "2026-09-12", 1, [], [], null, undefined, new Set(["2026-09-10"]));
    expect(dates).toEqual(["2026-09-12"]);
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
