import { describe, it, expect } from "vitest";
import { nextGoalStep } from "./goals";

const action = (title, done = false) => ({ title, done });
const milestone = (title, actions) => ({ title, actions });

describe("nextGoalStep", () => {
  it("returns the first not-done action of the first milestone that has one", () => {
    const goal = {
      milestones: [
        milestone("Plan it", [action("Write outline", true), action("Pick a date")]),
        milestone("Build it", [action("Draft v1")]),
      ],
    };
    expect(nextGoalStep(goal)).toEqual({ milestoneTitle: "Plan it", actionTitle: "Pick a date" });
  });

  it("skips a fully-done milestone and moves to the next one", () => {
    const goal = {
      milestones: [
        milestone("Plan it", [action("Write outline", true)]),
        milestone("Build it", [action("Draft v1")]),
      ],
    };
    expect(nextGoalStep(goal)).toEqual({ milestoneTitle: "Build it", actionTitle: "Draft v1" });
  });

  it("returns null once every action in every milestone is done", () => {
    const goal = { milestones: [milestone("Plan it", [action("Write outline", true)])] };
    expect(nextGoalStep(goal)).toBeNull();
  });

  it("returns null for a goal with no milestones yet", () => {
    expect(nextGoalStep({ milestones: [] })).toBeNull();
  });

  it("treats a milestone with no actions yet as having nothing to do, and keeps looking", () => {
    const goal = {
      milestones: [milestone("Plan it", []), milestone("Build it", [action("Draft v1")])],
    };
    expect(nextGoalStep(goal)).toEqual({ milestoneTitle: "Build it", actionTitle: "Draft v1" });
  });
});
