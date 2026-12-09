// Tests for lightestDateInRange — picks the single least-loaded day in a window, used
// by the "add one more step" quick-add flows (Tasks' addGroupStep, App.jsx's
// quickAddEduSession) so a manual add still pulls toward balance instead of
// mechanically landing on a fixed day regardless of how busy it already is.
import { describe, it, expect } from "vitest";
import { lightestDateInRange } from "./dateHelpers";

describe("lightestDateInRange", () => {
  it("picks the single empty day over busier ones", () => {
    const tasks = [
      { date: "2026-09-10", duration: 60 },
      { date: "2026-09-11", duration: 90 },
    ];
    const date = lightestDateInRange("2026-09-10", "2026-09-12", tasks, []);
    expect(date).toBe("2026-09-12");
  });

  it("counts events toward load too", () => {
    const events = [{ date: "2026-09-10", duration: 30 }, { date: "2026-09-11", duration: 300 }];
    const date = lightestDateInRange("2026-09-10", "2026-09-11", [], events);
    expect(date).toBe("2026-09-10");
  });

  it("ties break toward the earlier date", () => {
    const date = lightestDateInRange("2026-09-10", "2026-09-12", [], []);
    expect(date).toBe("2026-09-10");
  });

  it("a single-day window just returns that day", () => {
    const date = lightestDateInRange("2026-09-10", "2026-09-10", [{ date: "2026-09-10", duration: 500 }], []);
    expect(date).toBe("2026-09-10");
  });
});
