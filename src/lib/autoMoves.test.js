import { describe, expect, it } from "vitest";
import { canUndoMoves, mergeMoves, movesLabel } from "./autoMoves";

const tasks = [{ id: "a", title: "Work on: Essay", date: "2027-01-04" }, { id: "b", title: "Study: Unit 3", date: "2027-01-05" }];

describe("autoMoves", () => {
  it("joins a chain of moves and drops one that ends where it began", () => {
    const once = mergeMoves([], [{ taskId: "a", toDate: "2027-01-06" }], tasks);
    const twice = mergeMoves(once, [{ taskId: "a", toDate: "2027-01-07" }], [{ ...tasks[0], date: "2027-01-06" }]);
    expect(twice).toEqual([{ taskId: "a", title: "Work on: Essay", fromDate: "2027-01-04", toDate: "2027-01-07" }]);
    expect(mergeMoves(twice, [{ taskId: "a", toDate: "2027-01-04" }], tasks)).toEqual([]);
  });
  it("skips sessions that were merged into another instead of moved", () => {
    expect(mergeMoves([], [{ type: "absorb", overdueTaskId: "a", targetTaskId: "b" }], tasks)).toEqual([]);
  });
  it("names a single step and counts several", () => {
    const moves = mergeMoves([], [{ taskId: "a", toDate: "2027-01-06" }, { taskId: "b", toDate: "2027-01-07" }], tasks);
    expect(movesLabel(moves.slice(0, 1))).toMatch(/^Moved "Work on: Essay" to .*Jan 6/);
    expect(movesLabel(moves)).toBe("Moved 2 steps to other days");
  });
  it("offers undo only when every step came from today or later", () => {
    const moves = mergeMoves([], [{ taskId: "a", toDate: "2027-01-06" }], tasks);
    expect(canUndoMoves(moves, "2027-01-04")).toBe(true);
    expect(canUndoMoves(moves, "2027-01-05")).toBe(false);
  });
});
