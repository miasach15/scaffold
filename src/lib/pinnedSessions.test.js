// The promises behind "if I move something off a day, don't put it back": a hand-placed
// day survives every automatic pass, and a test's study sessions stay inside the week
// before it with one always on the night before.
import { describe, expect, it } from "vitest";
import { planClearBlockedDay, planEarlyCompletionShift, planOverdueSessionReflow, planStressLighten } from "./overdueSessions";
import { planOverloadRebalance } from "./overloadRebalance";
import { lightestDateInRange } from "./dateHelpers";

const s = (id, date, extra = {}) => ({ id, date, done: false, eduId: "e1", notes: id, checkedSteps: [], start: null, duration: 60, ...extra });
const finalDates = (tasks, ops) => {
  const out = Object.fromEntries(tasks.map((t) => [t.id, t.date]));
  ops.forEach((op) => { if (op.type === "absorb") delete out[op.overdueTaskId]; else out[op.taskId] = op.toDate; });
  return out;
};

describe("a hand-placed day survives every automatic pass", () => {
  const TODAY = "2026-12-22";
  const film = s("film", "2026-12-26", { dateManual: true });

  it("overdue reflow", () => {
    const tasks = [s("write", "2026-12-20"), film, s("cite", "2026-12-28")];
    const out = finalDates(tasks, planOverdueSessionReflow(tasks, [{ id: "e1", type: "Assignment", dueDate: "2026-12-31" }], TODAY));
    expect(out.film).toBe("2026-12-26");
    expect(out.write >= TODAY).toBe(true);
  });
  it("finishing an earlier step ahead of time", () => {
    const tasks = [s("write", "2026-12-24"), film, s("cite", "2026-12-28")];
    const ops = planEarlyCompletionShift(tasks, "write", TODAY);
    expect(ops).toEqual([{ taskId: "cite", fromDate: "2026-12-28", toDate: "2026-12-24" }]);
  });
  it("overload rebalance", () => {
    const tasks = [film, s("big", "2026-12-26", { eduId: "e2", duration: 300, dateManual: true })];
    expect(planOverloadRebalance(tasks, [], [{ id: "e1", dueDate: "2026-12-31" }, { id: "e2", dueDate: "2026-12-31" }], 60, TODAY)).toEqual([]);
  });
  it("the overwhelmed check-in", () => {
    const tasks = [{ ...film, date: TODAY }];
    expect(planStressLighten(tasks, [{ id: "e1", dueDate: "2026-12-31" }], TODAY)).toEqual([]);
  });
});

describe("test and quiz study sessions stay in the week before", () => {
  const edu = [{ id: "e1", type: "Assessment", dueDate: "2027-01-05" }];

  it("pulls sessions that sit too early back into the week, in order, with the night before covered", () => {
    const tasks = [s("a", "2026-12-22"), s("b", "2026-12-23"), s("c", "2026-12-24")];
    const out = finalDates(tasks, planOverdueSessionReflow(tasks, edu, "2026-12-22"));
    const days = [out.a, out.b, out.c];
    expect(days).toEqual([...days].sort());
    expect(new Set(days).size).toBe(3);
    days.forEach((d) => expect(d >= "2026-12-29" && d <= "2027-01-04").toBe(true));
    expect(out.c).toBe("2027-01-04");
  });
  it("one missed session doesn't disturb the ones already placed", () => {
    const tasks = [s("missed", "2026-12-30"), s("b", "2027-01-02"), s("c", "2027-01-04")];
    const ops = planOverdueSessionReflow(tasks, edu, "2026-12-31");
    const days = Object.values(finalDates(tasks, ops)).sort();
    expect(days).toContain("2027-01-02");
    expect(days).toContain("2027-01-04");
    expect(days[0] >= "2026-12-31").toBe(true);
  });
  it("skips blocked days and settles after one run", () => {
    const tasks = [s("a", "2026-12-22"), s("b", "2026-12-23")];
    const blocked = new Set(["2027-01-04", "2027-01-01"]);
    const ops = planOverdueSessionReflow(tasks, edu, "2026-12-22", blocked);
    const after = tasks.map((t) => ({ ...t, date: finalDates(tasks, ops)[t.id] }));
    after.forEach((t) => expect(blocked.has(t.date)).toBe(false));
    expect(planOverdueSessionReflow(after, edu, "2026-12-22", blocked)).toEqual([]);
  });
  it("merges the extras when there are more sessions than days left", () => {
    const tasks = [s("a", "2027-01-01"), s("b", "2027-01-02"), s("c", "2027-01-04")];
    const ops = planOverdueSessionReflow(tasks, edu, "2027-01-04");
    expect(finalDates(tasks, ops)).toEqual({ c: "2027-01-04" });
    expect(ops.filter((o) => o.type === "absorb").map((o) => o.overdueTaskId)).toEqual(["b", "a"]);
  });
});

describe("blocking a day that already has work on it", () => {
  const TODAY = "2026-12-22";
  const DAY = "2026-12-26";
  const edu = [{ id: "e1", type: "Assignment", dueDate: "2026-12-30" }, { id: "hw", type: "Homework", dueDate: "2026-12-30" }];
  it("moves scheduled sessions to open days without doubling up", () => {
    const tasks = [s("a", DAY), s("b", DAY), s("c", "2026-12-22")];
    const out = finalDates(tasks, planClearBlockedDay(tasks, [], edu, DAY, TODAY, new Set([DAY, "2026-12-23"])));
    expect(new Set(Object.values(out)).size).toBe(3);
    expect(Object.values(out)).not.toContain(DAY);
    expect(Object.values(out)).not.toContain("2026-12-23");
  });
  it("leaves hand-placed, timed, homework and plain tasks alone", () => {
    const tasks = [s("pin", DAY, { dateManual: true }), s("timed", DAY, { start: 9 }), s("hw", DAY, { eduId: "hw" }), s("plain", DAY, { eduId: null })];
    expect(planClearBlockedDay(tasks, [], edu, DAY, TODAY, new Set([DAY]))).toEqual([]);
  });
  it("a one-click added step skips blocked days too", () => {
    expect(lightestDateInRange("2026-12-22", "2026-12-24", [], [], new Set(["2026-12-22"]))).toBe("2026-12-23");
  });
});
