// Tests for the shared "what's on my plate" ordering every page sorts by (see the
// file-level comment in taskPriority.js for the rule itself) — a fresh manual drag from
// earlier today wins outright over everything, including urgency; short of a drag,
// urgency (due today/tomorrow/overdue) wins first, then soonest due date, then kind
// (assignment work, then studying, then homework) only breaks a tie between two things
// due the exact same day.
import { describe, it, expect } from "vitest";
import { autoRank, compareTaskPriority, effectiveRank, isStalePlainTask, isUrgentSoon, pinnedRankBetween, taskKindRank } from "./taskPriority";

const TODAY = "2026-10-16";

describe("taskKindRank", () => {
  it("ranks an Assignment edu type, or any groupId, first", () => {
    expect(taskKindRank({ eduType: "Assignment" })).toBe(0);
    expect(taskKindRank({ groupId: "g1" })).toBe(0);
  });
  it("ranks an Assessment edu type (studying) in the middle", () => {
    expect(taskKindRank({ eduType: "Assessment" })).toBe(1);
  });
  it("ranks a Homework edu type last of the three", () => {
    expect(taskKindRank({ eduType: "Homework" })).toBe(2);
  });
  it("falls back to the title prefix addEduItem gives each work session", () => {
    expect(taskKindRank({ title: "Work on: Essay" })).toBe(0);
    expect(taskKindRank({ title: "Study: Chem test" })).toBe(1);
    expect(taskKindRank({ title: "Finish: Lab report" })).toBe(2);
  });
  it("a plain task with none of those signals sorts after all three", () => {
    expect(taskKindRank({ title: "Buy poster board" })).toBe(3);
  });
});

describe("isUrgentSoon", () => {
  it("true for overdue, due today, and due tomorrow", () => {
    expect(isUrgentSoon("2026-10-14", TODAY)).toBe(true);
    expect(isUrgentSoon(TODAY, TODAY)).toBe(true);
    expect(isUrgentSoon("2026-10-17", TODAY)).toBe(true);
  });
  it("false for anything past tomorrow, or no date at all", () => {
    expect(isUrgentSoon("2026-10-18", TODAY)).toBe(false);
    expect(isUrgentSoon(null, TODAY)).toBe(false);
  });
});

describe("autoRank — sorts by the frozen due date, not a carried-forward work day", () => {
  it("a plain task pushed forward still ranks as urgent by its real due date", () => {
    // "due tomorrow" (TODAY+1), carried over to TODAY+2 via the push-to-tomorrow
    // button — dueDate stays frozen at TODAY+1, date moves to TODAY+2. Ranking must
    // follow dueDate, or a pushed task would silently rank as if due way later than
    // its badge still claims.
    const pushed = { title: "get nails done", date: "2026-10-18", dueDate: "2026-10-17" };
    const untouched = { title: "plain errand", date: "2026-10-25" };
    expect(autoRank(pushed, TODAY)).toBeLessThan(autoRank(untouched, TODAY));
  });
  it("falls back to date when there's no separate dueDate", () => {
    const item = { title: "plain task", date: "2026-10-17" };
    expect(autoRank(item, TODAY)).toBe(autoRank({ title: "plain task", date: "2026-10-17", dueDate: "2026-10-17" }, TODAY));
  });
});

describe("compareTaskPriority", () => {
  it("defaults to assignment work, then studying, then homework, when nothing is urgent", () => {
    const items = [
      { id: "study", title: "Study: Chem test", date: "2026-10-25" },
      { id: "hw", title: "Finish: Worksheet", date: "2026-10-25" },
      { id: "work", title: "Work on: Essay", date: "2026-10-25" },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["work", "study", "hw"]);
  });

  it("a test due tomorrow jumps ahead of homework due further out", () => {
    const items = [
      { id: "hw", title: "Finish: Worksheet", date: "2026-10-25" },
      { id: "test", title: "Study: Chem test", date: "2026-10-17" }, // tomorrow
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["test", "hw"]);
  });

  it("an assignment due tomorrow jumps ahead too, same as a test", () => {
    const items = [
      { id: "study", title: "Study: Bio test", date: "2026-11-01" },
      { id: "assignment", title: "Work on: Essay", date: TODAY, sortDate: "2026-10-17" }, // due tomorrow
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["assignment", "study"]);
  });

  it("within the urgent tier, an assignment due tomorrow still outranks a test due tomorrow", () => {
    const items = [
      { id: "test", title: "Study: Chem test", date: "2026-10-17" }, // tomorrow
      { id: "hw", title: "Finish: Worksheet", date: "2026-10-17" }, // tomorrow
      { id: "assignment", title: "Work on: Essay", date: "2026-10-17" }, // tomorrow
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["assignment", "test", "hw"]);
  });

  it("homework due sooner outranks an upcoming assignment due later — date wins over kind", () => {
    const items = [
      { id: "assignment", title: "Work on: Essay", date: "2026-11-01" }, // later
      { id: "hw", title: "Finish: Worksheet", date: "2026-10-20" }, // sooner
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["hw", "assignment"]);
  });

  it("a test due in two days doesn't jump ahead of homework due sooner just for being a test", () => {
    const items = [
      { id: "test", title: "Study: Chem test", date: "2026-10-18" }, // in 2 days — not urgent yet
      { id: "hw", title: "Finish: Worksheet", date: "2026-10-17" }, // tomorrow
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["hw", "test"]);
  });

  it("something not due for weeks doesn't out-urgent something due today even if homework", () => {
    const items = [
      { id: "farHw", title: "Finish: Worksheet", date: "2026-11-01" },
      { id: "todayStudy", title: "Study: Bio test", date: TODAY },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["todayStudy", "farHw"]);
  });

  it("a manual drag wins outright even over something urgent — full manual control, no exceptions", () => {
    const items = [
      { id: "dragged", title: "Buy poster board", date: "2026-11-01", orderIndex: 50000, orderSetDate: TODAY },
      { id: "urgent", title: "Study: Bio test", date: TODAY },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["dragged", "urgent"]);
  });

  it("a manual drag from earlier today wins outright over kind, among items that are equally not urgent", () => {
    const items = [
      { id: "farStudy", title: "Study: Bio test", date: "2026-11-01" },
      { id: "dragged", title: "Buy poster board", date: "2026-11-01", orderIndex: 50000, orderSetDate: TODAY },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["dragged", "farStudy"]);
  });

  it("a manual drag still wins outright when both items ARE urgent (reordering today's own urgent items)", () => {
    const items = [
      { id: "urgent1", title: "Study: Bio test", date: TODAY },
      { id: "dragged", title: "Finish: Worksheet", date: TODAY, orderIndex: 50000, orderSetDate: TODAY },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["dragged", "urgent1"]);
  });

  it("a manual drag wins across different due dates and urgency tiers alike — reordering today's list is a real feature, not just a same-day tiebreaker", () => {
    const items = [
      { id: "dueToday", title: "Study: Bio test", date: TODAY },
      { id: "draggedDueTomorrow", title: "Finish: Worksheet", date: "2026-10-17", orderIndex: 50000, orderSetDate: TODAY },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["draggedDueTomorrow", "dueToday"]);
  });

  it("a manual drag wins even when one item is urgent and the other is due weeks out", () => {
    const items = [
      { id: "notUrgentButDragged", title: "Study: in class english", date: "2026-11-01", orderIndex: 50000, orderSetDate: TODAY },
      { id: "urgentDueTomorrow", title: "Finish: math hw", date: "2026-10-17" },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["notUrgentButDragged", "urgentDueTomorrow"]);
  });

  it("a stale drag from a previous day falls back to normal priority instead of staying pinned", () => {
    const items = [
      { id: "study", title: "Study: Bio test", date: "2026-10-25" },
      { id: "staleDrag", title: "Finish: Worksheet", date: "2026-10-25", orderIndex: 0, orderSetDate: "2026-10-01" },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["study", "staleDrag"]);
  });

  it("same kind and date falls back to duration, the quicker thing first", () => {
    const items = [
      { id: "long", title: "Work on: Essay", date: "2026-10-25", duration: 90 },
      { id: "short", title: "Work on: Slides", date: "2026-10-25", duration: 30 },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["short", "long"]);
  });

  it("a goal action/milestone always trails a real task, even one due later — isGoalItem forces lowest kind, never urgent", () => {
    const items = [
      { id: "goal", title: "Tighten curriculum outline", date: TODAY, isGoalItem: true },
      { id: "task", title: "Finish: Worksheet", date: "2026-11-01" },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["task", "goal"]);
  });

  it("a manually dragged goal action interleaves with real tasks on the same number line, same as a dragged task would", () => {
    const items = [
      { id: "draggedGoal", title: "make first five posts", date: "2026-11-01", isGoalItem: true, orderIndex: autoRank({ title: "Finish: math hw", date: "2026-10-17" }, TODAY) - 1, orderSetDate: TODAY },
      { id: "urgentTask", title: "Finish: math hw", date: "2026-10-17" },
    ];
    const sorted = items.slice().sort((a, b) => compareTaskPriority(a, b, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["draggedGoal", "urgentTask"]);
  });
});

describe("pinnedRankBetween/effectiveRank — a single dragged item slots in without touching its neighbors", () => {
  it("lands exactly between two existing ranks", () => {
    expect(pinnedRankBetween(100, 200)).toBe(150);
  });

  it("lands before everything when dropped at the very top (no previous neighbor)", () => {
    expect(pinnedRankBetween(null, 100)).toBeLessThan(100);
  });

  it("lands after everything when dropped at the very bottom (no next neighbor)", () => {
    expect(pinnedRankBetween(100, null)).toBeGreaterThan(100);
  });

  it("never collides with either neighbor, even when they're adjacent integers with no room to bisect", () => {
    const rank = pinnedRankBetween(100, 101);
    expect(rank).not.toBe(100);
    expect(rank).not.toBe(101);
  });

  it("a brand-new, never-dragged item always reads its plain autoRank", () => {
    const item = { title: "Finish: math hw", date: "2026-10-17" };
    expect(effectiveRank(item, TODAY)).toBe(autoRank(item, TODAY));
  });

  it("a fresh drag reads its pinned orderIndex instead of autoRank", () => {
    const item = { title: "Finish: math hw", date: "2026-10-17", orderIndex: 123456789, orderSetDate: TODAY };
    expect(effectiveRank(item, TODAY)).toBe(123456789);
  });

  it("ignores a suspiciously small orderIndex even on today's date — leftover data from before pinned ranks existed, not a real pin", () => {
    const item = { title: "Finish: math hw", date: "2026-10-17", orderIndex: 3, orderSetDate: TODAY };
    expect(effectiveRank(item, TODAY)).toBe(autoRank(item, TODAY));
  });

  it("a brand-new item inserted next to an already-pinned one lands exactly where it should by due date — the whole point of sharing one number line", () => {
    // Earlier today, something got dragged to sit between two real, date-sorted
    // neighbors (its pinned rank computed the exact same way the app itself would).
    const before = { title: "Study: Bio test", date: "2026-10-20" };
    const after = { title: "Finish: Worksheet", date: "2026-11-10" };
    const dragged = { id: "dragged", title: "Buy poster board", date: "2026-12-01", orderIndex: pinnedRankBetween(autoRank(before, TODAY), autoRank(after, TODAY)), orderSetDate: TODAY };
    // A brand-new item due squarely before that pinned spot, never touched by any drag,
    // should still land ahead of it — purely because both live on the same number line.
    const brandNew = { id: "new", title: "Study: Chem test", date: "2026-10-25" };
    const sorted = [dragged, brandNew].sort((x, y) => compareTaskPriority(x, y, TODAY));
    expect(sorted.map((it) => it.id)).toEqual(["new", "dragged"]);
  });
});

describe("isStalePlainTask — a plain task that's been quietly sitting for a while", () => {
  it("is stale once it's been visible 3+ days without being done", () => {
    const task = { done: false, groupId: null, eduId: null, createdAt: "2026-10-22T14:00:00Z" };
    expect(isStalePlainTask(task, "2026-10-25")).toBe(true);
  });

  it("is not stale yet with fewer than 3 days passed", () => {
    const task = { done: false, groupId: null, eduId: null, createdAt: "2026-10-23T14:00:00Z" };
    expect(isStalePlainTask(task, "2026-10-25")).toBe(false);
  });

  it("is never stale once done", () => {
    const task = { done: true, groupId: null, eduId: null, createdAt: "2026-10-01T14:00:00Z" };
    expect(isStalePlainTask(task, "2026-10-25")).toBe(false);
  });

  it("is never stale for a group step or Education session — staleSessionCount covers those", () => {
    const groupTask = { done: false, groupId: "g1", eduId: null, createdAt: "2026-10-01T14:00:00Z" };
    const eduTask = { done: false, groupId: null, eduId: "e1", createdAt: "2026-10-01T14:00:00Z" };
    expect(isStalePlainTask(groupTask, "2026-10-25")).toBe(false);
    expect(isStalePlainTask(eduTask, "2026-10-25")).toBe(false);
  });
});
