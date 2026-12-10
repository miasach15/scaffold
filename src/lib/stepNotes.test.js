// Tests for remainingNoteSteps — used by every row's own checkbox to decide whether
// checking it off should finish the whole task, or just cross off the first of several
// comma-joined micro-steps bundled into that one task's notes (see groupItemsByDate).
import { describe, it, expect } from "vitest";
import { remainingNoteSteps } from "./stepNotes";

describe("remainingNoteSteps", () => {
  it("splits comma-joined notes into parts, dropping anything matching the title", () => {
    expect(remainingNoteSteps("Step one, Step two", "sat hw")).toEqual(["Step one", "Step two"]);
    expect(remainingNoteSteps("sat hw, Step two", "sat hw")).toEqual(["Step two"]);
  });

  it("drops already-checked steps", () => {
    expect(remainingNoteSteps("Step one, Step two, Step three", null, ["Step two"])).toEqual(["Step one", "Step three"]);
  });

  it("returns an empty array for no notes", () => {
    expect(remainingNoteSteps(null, "title", [])).toEqual([]);
    expect(remainingNoteSteps("", "title", [])).toEqual([]);
  });
});
