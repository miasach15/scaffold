// Tests for the automatic overdue-session reflow (see the file-level comment in
// overdueSessions.js for the rule itself). Pure-function tests against
// planOverdueSessionReflow — no Supabase, no React, no component rendering — since the
// entire decision ("shift or absorb, in what order") lives in that one function. Dates
// are plain YYYY-MM-DD strings throughout, same convention as the rest of the app.
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { getLocalToday } from "./dateHelpers";
import { applyOverdueSessionOps, mergeAbsorbedNotes, planEarlyCompletionShift, planOverdueSessionReflow, planPushTaskToNextDay, planStressLighten } from "./overdueSessions";

// A minimal session-task factory — only the fields planOverdueSessionReflow reads.
const session = (id, date, { done = false, notes = null, eduId = "e1", dateManual = false } = {}) => ({ id, eduId, date, done, notes, dateManual });
const opsFor = (ops, taskId) => ops.filter((o) => (o.type === "move" ? o.taskId : o.overdueTaskId) === taskId);

describe("planOverdueSessionReflow — SHIFT (a free day exists in the window)", () => {
  it("Mon(overdue), Tue(today), Wed, due Fri: shifts Mon→Tue, Tue→Wed, Wed→Thu, stops at the free day", () => {
    const tasks = [
      session("mon", "2026-09-14"),
      session("tue", "2026-09-15"),
      session("wed", "2026-09-16"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-18" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");

    expect(ops.every((o) => o.type === "move")).toBe(true);
    // Applied in order, so the sequence itself must never put two of this task's
    // sessions on the same day at any point — reconstruct the running date map and
    // assert that invariant across every step, not just the end state.
    const dateOf = { mon: "2026-09-14", tue: "2026-09-15", wed: "2026-09-16" };
    for (const op of ops) {
      dateOf[op.taskId] = op.toDate;
      const seen = new Set();
      for (const d of Object.values(dateOf)) {
        expect(seen.has(d)).toBe(false);
        seen.add(d);
      }
    }
    expect(dateOf).toEqual({ mon: "2026-09-15", tue: "2026-09-16", wed: "2026-09-17" });
  });

  it("stops at the first free day and never touches sessions past it", () => {
    // Same as above but with an extra, already-in-the-future session on Fri (still
    // before the due date of Mon the following week) that must not move.
    const tasks = [
      session("mon", "2026-09-14"),
      session("tue", "2026-09-15"),
      session("wed", "2026-09-16"),
      session("fri", "2026-09-18"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-25" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");
    expect(opsFor(ops, "fri").length).toBe(0);
  });
});

describe("planOverdueSessionReflow — leaves a series alone when nothing in it is overdue", () => {
  it("a Study-Unit-3-Test series correctly placed the week before, well after today, isn't yanked forward just because this ran", () => {
    // The exact bug: today is 12/22, every session already sits in Jan 5's own
    // "week before" window (12/29-1/4) — none of them overdue — but the generic
    // today-to-due-date queue below used to repack them onto the earliest open days
    // starting from today anyway, landing study sessions weeks before they should ever
    // show up, the moment this ran (page load, or the nightly midnight run).
    const tasks = [
      session("s1", "2026-12-29"),
      session("s2", "2026-12-30"),
      session("s3", "2026-12-31"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2027-01-05" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-12-22");
    expect(ops).toEqual([]);
  });
});

describe("planOverdueSessionReflow — ABSORB (no free day in the window)", () => {
  it("Mon(overdue), Tue(today), Wed, Thu, due Thu: Mon's notes absorb into Tue, Mon deleted", () => {
    const tasks = [
      session("mon", "2026-09-14", { notes: "finish outline" }),
      session("tue", "2026-09-15", { notes: "read chapter 3" }),
      session("wed", "2026-09-16"),
      session("thu", "2026-09-17"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-17" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");

    expect(ops).toEqual([
      { type: "absorb", overdueTaskId: "mon", targetTaskId: "tue", absorbedNotes: "finish outline" },
    ]);
  });
});

// A "break it down" task's own steps carry groupId/groupDueDate directly instead of
// having a separate parent table (there's no "group_items" the way Education items
// exist) — same reflow algorithm, just keyed and due-dated differently.
const groupSession = (id, date, { done = false, notes = null, groupId = "g1", groupDueDate = "2026-09-17", dateManual = false } = {}) => ({ id, groupId, groupDueDate, date, done, notes, dateManual });

describe("planOverdueSessionReflow — now covers \"break it down\" group steps too, not just Education sessions", () => {
  it("shifts an overdue group step onto the next free day instead of doubling up with an already-scheduled one — the exact fix for two rows of the same project landing on the same day", () => {
    const tasks = [
      groupSession("research", "2026-12-10", { notes: "Research health problem data", groupDueDate: "2027-01-07" }), // overdue by one day
      groupSession("roles", "2026-12-11", { notes: "Assign team roles", groupDueDate: "2027-01-07" }), // already scheduled for today
    ];
    const ops = planOverdueSessionReflow(tasks, [], "2026-12-11");
    // The overdue step takes over today's slot and bumps whatever was already there
    // (same oldest-first chain-shift as the plain Education SHIFT case above) — either
    // way, both steps land on their own distinct day. Never an absorb: there's real
    // room before the Jan 7 due date.
    expect(ops).toEqual([
      { type: "move", taskId: "roles", toDate: "2026-12-12" },
      { type: "move", taskId: "research", toDate: "2026-12-11" },
    ]);
  });

  it("absorbs into today instead when every day before the due date is already spoken for (worked on every single day)", () => {
    const tasks = [
      groupSession("mon", "2026-09-14", { notes: "finish outline", groupDueDate: "2026-09-17" }), // overdue
      groupSession("tue", "2026-09-15", { notes: "read chapter 3", groupDueDate: "2026-09-17" }), // today, already taken
      groupSession("wed", "2026-09-16", { groupDueDate: "2026-09-17" }), // tomorrow, already taken too — due the day after
    ];
    const ops = planOverdueSessionReflow(tasks, [], "2026-09-15");
    expect(ops).toEqual([
      { type: "absorb", overdueTaskId: "mon", targetTaskId: "tue", absorbedNotes: "finish outline" },
    ]);
  });

  it("leaves a project alone once every one of its steps is already done — no separate done flag needed, unlike an Education item", () => {
    const tasks = [groupSession("a", "2026-09-10", { done: true }), groupSession("b", "2026-09-12", { done: true })];
    const ops = planOverdueSessionReflow(tasks, [], "2026-09-15");
    expect(ops).toEqual([]);
  });

  it("Education sessions and group steps resolve independently in the same pass — one never interferes with the other", () => {
    // Same "every day between now and due already taken" shape as the plain ABSORB
    // test above (today, tomorrow, due the day after that), duplicated once for an
    // Education series and once for a group series.
    const tasks = [
      session("edu-mon", "2026-09-14", { notes: "edu work", eduId: "e1" }),
      session("edu-tue", "2026-09-15", { eduId: "e1" }),
      session("edu-wed", "2026-09-16", { eduId: "e1" }),
      groupSession("grp-mon", "2026-09-14", { notes: "group work", groupDueDate: "2026-09-17" }),
      groupSession("grp-tue", "2026-09-15", { groupDueDate: "2026-09-17" }),
      groupSession("grp-wed", "2026-09-16", { groupDueDate: "2026-09-17" }),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-17" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");
    expect(ops).toEqual([
      { type: "absorb", overdueTaskId: "edu-mon", targetTaskId: "edu-tue", absorbedNotes: "edu work" },
      { type: "absorb", overdueTaskId: "grp-mon", targetTaskId: "grp-tue", absorbedNotes: "group work" },
    ]);
  });

  it("a manually-moved future step (\"Film NYC shots\" moved off a travel day) stays put even though an earlier step in the same project is overdue", () => {
    const tasks = [
      groupSession("research", "2026-12-10", { notes: "Research", groupDueDate: "2027-01-07" }), // overdue by one day
      groupSession("nyc", "2026-12-20", { notes: "Film NYC shots", groupDueDate: "2027-01-07", dateManual: true }), // deliberately moved here, well in the future
    ];
    const ops = planOverdueSessionReflow(tasks, [], "2026-12-11");
    expect(opsFor(ops, "nyc").length).toBe(0);
    expect(ops).toEqual([{ type: "move", taskId: "research", toDate: "2026-12-11" }]);
  });
});

describe("planOverdueSessionReflow — multiple overdue sessions keep their original order", () => {
  it("two overdue sessions (Sun, Mon), today Tue, due Fri: Sun still lands before Mon, one session per day, no duplicates", () => {
    const tasks = [session("sun", "2026-09-13"), session("mon", "2026-09-14")];
    const eduItems = [{ id: "e1", dueDate: "2026-09-18" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");

    const dateOf = { sun: "2026-09-13", mon: "2026-09-14" };
    for (const op of ops) if (op.type === "move") dateOf[op.taskId] = op.toDate;
    const dates = Object.values(dateOf);
    expect(new Set(dates).size).toBe(dates.length); // no duplicates
    expect(dates.every((d) => d >= "2026-09-15")).toBe(true); // nothing still overdue
    // Sun was scheduled first — it must still land on an earlier day than Mon, not
    // just "somewhere not in the past."
    expect(dateOf.sun < dateOf.mon).toBe(true);

    // Ops must also apply safely in order — no date ever collides with another of this
    // same series' sessions at any point partway through.
    const running = { sun: "2026-09-13", mon: "2026-09-14" };
    for (const op of ops) {
      running[op.taskId] = op.toDate;
      expect(new Set(Object.values(running)).size).toBe(Object.values(running).length);
    }
  });

  it("three overdue sessions keep their dependency order — a later step never lands before an earlier one it depends on (the 'name the doc, then use the name' case)", () => {
    const tasks = [
      session("name-doc", "2026-09-10", { notes: "Name the doc" }),
      session("outline", "2026-09-11", { notes: "Write the outline" }),
      session("essay", "2026-09-12", { notes: "Use the name to write the essay" }),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-20" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");

    const dateOf = { "name-doc": "2026-09-10", outline: "2026-09-11", essay: "2026-09-12" };
    for (const op of ops) if (op.type === "move") dateOf[op.taskId] = op.toDate;
    // Still in the same relative order they were created in, just shifted into the future.
    expect(dateOf["name-doc"] < dateOf.outline).toBe(true);
    expect(dateOf.outline < dateOf.essay).toBe(true);
    expect(dateOf["name-doc"]).toBe("2026-09-15");
    expect(dateOf.outline).toBe("2026-09-16");
    expect(dateOf.essay).toBe("2026-09-17");
  });
});

describe("planOverdueSessionReflow — completed sessions never move", () => {
  it("a done session in the chain is skipped over, not displaced", () => {
    const tasks = [
      session("mon", "2026-09-14"), // overdue, not done
      session("tue-done", "2026-09-15", { done: true }), // today, but completed — fixed in place
      session("wed", "2026-09-16"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-18" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");

    expect(opsFor(ops, "tue-done").length).toBe(0); // never appears in any op
    const dateOf = { mon: "2026-09-14", wed: "2026-09-16" };
    for (const op of ops) if (op.type === "move") dateOf[op.taskId] = op.toDate;
    expect(dateOf.mon).toBe("2026-09-16"); // skipped over the done day at Tue
    expect(dateOf.wed).toBe("2026-09-17");
  });
});

describe("planOverdueSessionReflow — assignment already marked done", () => {
  it("leaves an orphaned leftover session alone instead of walking it forward onto today forever", () => {
    const tasks = [session("orphan", "2026-09-08")];
    const eduItems = [{ id: "e1", dueDate: "2026-09-10", done: true }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");
    expect(ops).toEqual([]);
  });
});

describe("planOverdueSessionReflow — due date already past", () => {
  it("absorbs into today's session when one exists", () => {
    const tasks = [session("old", "2026-09-08", { notes: "step one" }), session("today-sess", "2026-09-15", { notes: "step two" })];
    const eduItems = [{ id: "e1", dueDate: "2026-09-10" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");
    expect(ops).toEqual([{ type: "absorb", overdueTaskId: "old", targetTaskId: "today-sess", absorbedNotes: "step one" }]);
  });

  it("moves the overdue session to today when nothing else is scheduled for today", () => {
    const tasks = [session("old", "2026-09-08")];
    const eduItems = [{ id: "e1", dueDate: "2026-09-10" }];
    const ops = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");
    expect(ops).toEqual([{ type: "move", taskId: "old", toDate: "2026-09-15" }]);
  });
});

describe("planOverdueSessionReflow — idempotent", () => {
  it("running it twice in a row produces no ops the second time", () => {
    const tasks = [
      session("mon", "2026-09-14"),
      session("tue", "2026-09-15"),
      session("wed", "2026-09-16"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-18" }];
    const firstRun = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");

    // Apply firstRun's moves to a copy of tasks to get the post-run state.
    const applied = tasks.map((t) => ({ ...t }));
    for (const op of firstRun) {
      if (op.type === "move") applied.find((t) => t.id === op.taskId).date = op.toDate;
    }
    const secondRun = planOverdueSessionReflow(applied, eduItems, "2026-09-15");
    expect(secondRun).toEqual([]);
  });

  it("running it twice after an ABSORB also produces no ops the second time", () => {
    const tasks = [
      session("mon", "2026-09-14", { notes: "a" }),
      session("tue", "2026-09-15", { notes: "b" }),
      session("wed", "2026-09-16"),
      session("thu", "2026-09-17"),
    ];
    const eduItems = [{ id: "e1", dueDate: "2026-09-17" }];
    const firstRun = planOverdueSessionReflow(tasks, eduItems, "2026-09-15");
    expect(firstRun[0].type).toBe("absorb");

    // Apply the absorb: merge notes into the target, drop the overdue row.
    let applied = tasks.map((t) => ({ ...t }));
    const op = firstRun[0];
    const target = applied.find((t) => t.id === op.targetTaskId);
    target.notes = mergeAbsorbedNotes(target.notes, op.absorbedNotes);
    applied = applied.filter((t) => t.id !== op.overdueTaskId);

    const secondRun = planOverdueSessionReflow(applied, eduItems, "2026-09-15");
    expect(secondRun).toEqual([]);
  });
});

describe("applyOverdueSessionOps — the actual apply path App.jsx's effect calls", () => {
  it("chains two absorbs into the same target correctly instead of each overwriting the other's write", () => {
    // The scenario a stale re-fetch of `tasks` mid-run would get wrong: two overdue
    // sessions for two different tasks both absorb into the SAME target task within
    // one apply pass. The second absorb must build on the first's merged notes, not
    // the target's original (pre-run) notes.
    const tasks = [
      { id: "target", notes: "base" },
      { id: "a", notes: null },
      { id: "b", notes: null },
    ];
    const ops = [
      { type: "absorb", overdueTaskId: "a", targetTaskId: "target", absorbedNotes: "from a" },
      { type: "absorb", overdueTaskId: "b", targetTaskId: "target", absorbedNotes: "from b" },
    ];
    const notesWrites = [];
    const removed = [];
    const setTaskNotes = async (id, notes) => notesWrites.push([id, notes]);
    const removeTask = async (id) => removed.push(id);
    return applyOverdueSessionOps(ops, tasks, { setTaskDate: async () => {}, setTaskNotes, removeTask }).then(() => {
      expect(notesWrites).toEqual([
        ["target", "from a, base"],
        ["target", "from b, from a, base"],
      ]);
      expect(removed).toEqual(["a", "b"]);
    });
  });

  it("issues a plain date update for a move op", async () => {
    const dateWrites = [];
    const setTaskDate = async (id, date) => dateWrites.push([id, date]);
    await applyOverdueSessionOps([{ type: "move", taskId: "x", toDate: "2026-09-20" }], [{ id: "x", notes: null }], {
      setTaskDate,
      setTaskNotes: async () => {},
      removeTask: async () => {},
    });
    expect(dateWrites).toEqual([["x", "2026-09-20"]]);
  });

  it("unions the absorbed task's checked steps into the target instead of dropping them", async () => {
    const tasks = [
      { id: "target", notes: "base", checkedSteps: ["step 1"] },
      { id: "a", notes: "from a", checkedSteps: ["step 2"] },
    ];
    const ops = [{ type: "absorb", overdueTaskId: "a", targetTaskId: "target", absorbedNotes: "from a", absorbedCheckedSteps: ["step 2"] }];
    const checkedStepsWrites = [];
    const removed = [];
    await applyOverdueSessionOps(ops, tasks, {
      setTaskDate: async () => {},
      setTaskNotes: async () => {},
      setTaskCheckedSteps: async (id, checkedSteps) => checkedStepsWrites.push([id, checkedSteps]),
      removeTask: async (id) => removed.push(id),
    });
    expect(checkedStepsWrites).toEqual([["target", ["step 1", "step 2"]]]);
    expect(removed).toEqual(["a"]);
  });

  it("doesn't write checked steps at all when the absorbed task has nothing new to add", async () => {
    const tasks = [
      { id: "target", notes: "base", checkedSteps: ["step 1"] },
      { id: "a", notes: "from a", checkedSteps: ["step 1"] },
    ];
    const ops = [{ type: "absorb", overdueTaskId: "a", targetTaskId: "target", absorbedNotes: "from a", absorbedCheckedSteps: ["step 1"] }];
    const checkedStepsWrites = [];
    await applyOverdueSessionOps(ops, tasks, {
      setTaskDate: async () => {},
      setTaskNotes: async () => {},
      setTaskCheckedSteps: async (id, checkedSteps) => checkedStepsWrites.push([id, checkedSteps]),
      removeTask: async () => {},
    });
    expect(checkedStepsWrites).toEqual([]);
  });

  it("a move leaves the moved task's notes and checked steps alone — carrying something over never wipes it", async () => {
    const notesWrites = [];
    const checkedStepsWrites = [];
    await applyOverdueSessionOps(
      [{ type: "move", taskId: "a", toDate: "2026-09-20" }],
      [{ id: "a", notes: "step A, step B", checkedSteps: ["step A"] }],
      {
        setTaskDate: async () => {},
        setTaskNotes: async (id, notes) => notesWrites.push([id, notes]),
        setTaskCheckedSteps: async (id, checkedSteps) => checkedStepsWrites.push([id, checkedSteps]),
        removeTask: async () => {},
      }
    );
    expect(notesWrites).toEqual([]);
    expect(checkedStepsWrites).toEqual([]);
  });

  it("an absorb with no absorbedNotes/absorbedCheckedSteps just removes the overdue task, never touching the target's notes", async () => {
    const tasks = [
      { id: "target", notes: "base", checkedSteps: ["step 1"] },
      { id: "a", notes: null, checkedSteps: [] },
    ];
    const notesWrites = [];
    const checkedStepsWrites = [];
    const removed = [];
    await applyOverdueSessionOps(
      [{ type: "absorb", overdueTaskId: "a", targetTaskId: "target" }],
      tasks,
      {
        setTaskDate: async () => {},
        setTaskNotes: async (id, notes) => notesWrites.push([id, notes]),
        setTaskCheckedSteps: async (id, checkedSteps) => checkedStepsWrites.push([id, checkedSteps]),
        removeTask: async (id) => removed.push(id),
      }
    );
    expect(notesWrites).toEqual([]);
    expect(checkedStepsWrites).toEqual([]);
    expect(removed).toEqual(["a"]);
  });
});

describe("mergeAbsorbedNotes", () => {
  it("puts the absorbed (more overdue, do-first) content before the target's own", () => {
    expect(mergeAbsorbedNotes("read chapter 3", "finish outline")).toBe("finish outline, read chapter 3");
  });
  it("returns the absorbed content alone when the target has none", () => {
    expect(mergeAbsorbedNotes(null, "finish outline")).toBe("finish outline");
  });
  it("returns the target unchanged when there's nothing to absorb", () => {
    expect(mergeAbsorbedNotes("read chapter 3", null)).toBe("read chapter 3");
  });
  it("doesn't duplicate content that's already been absorbed (safe to re-run mid-absorb)", () => {
    expect(mergeAbsorbedNotes("finish outline, read chapter 3", "finish outline")).toBe("finish outline, read chapter 3");
  });
});

describe("planOverdueSessionReflow — midnight boundary, UTC vs America/New_York", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const runAt = (isoInstant, tz) => {
    process.env.TZ = tz;
    vi.useFakeTimers();
    vi.setSystemTime(new Date(isoInstant));
    const today = getLocalToday();
    const tasks = [session("mon", "2026-09-14"), session("tue", "2026-09-15"), session("wed", "2026-09-16")];
    const eduItems = [{ id: "e1", dueDate: "2026-09-18" }];
    return { today, ops: planOverdueSessionReflow(tasks, eduItems, today) };
  };

  it("produces identical plans for the same wall-clock moment in both timezones", () => {
    // 2026-09-15 00:30 local, expressed as the matching UTC instant for each zone.
    const utc = runAt("2026-09-15T00:30:00Z", "UTC");
    const ny = runAt("2026-09-15T00:30:00-04:00", "America/New_York");
    expect(utc.today).toBe("2026-09-15");
    expect(ny.today).toBe("2026-09-15");
    expect(utc.ops).toEqual(ny.ops);
  });
});

describe("planPushTaskToNextDay — Dashboard's manual 'push to tomorrow' button", () => {
  // Fixed "today" well before every date these tests use, so getLocalToday() (which
  // the deadline-already-passed check below relies on) is deterministic regardless of
  // the real wall-clock date the suite happens to run on.
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T12:00:00"));
  });
  afterEach(() => vi.useRealTimers());

  it("moves an assignment's session straight to tomorrow, keeping whatever subtask bullets were on it", () => {
    // No absorb target sitting on tomorrow, so this is a plain move — its notes carry
    // forward untouched, same as a plain task's would. "Tomorrow" is always relative
    // to TODAY (2026-10-01) — a session shown on Dashboard is always due or overdue by
    // the time this button exists, so its own date is always today or earlier in
    // practice; this reflects that rather than a session scheduled weeks out.
    const tasks = [{ id: "a", date: "2026-10-01", duration: 30, eduId: "edu1", done: false, notes: "step A" }];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-02" }]);
  });

  it("lands on tomorrow no matter how full it already is — no capacity check anymore", () => {
    const tasks = [
      { id: "a", date: "2026-10-01", duration: 30, eduId: "edu2", done: false },
      { id: "busy", date: "2026-10-02", duration: 600, done: false }, // used to push "a" past a full day; no longer matters
    ];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-02" }]);
  });

  it("absorbs into an existing same-eduId session already on tomorrow, merging the overdue one's own bullets onto it", () => {
    const tasks = [
      { id: "a", date: "2026-10-01", duration: 30, eduId: "edu1", done: false, notes: "step A", checkedSteps: ["step A"] },
      { id: "b", date: "2026-10-02", duration: 45, eduId: "edu1", done: false, notes: "step B" },
    ];
    const ops = planPushTaskToNextDay(tasks, "a");
    // Same shape as the automatic overnight reflow's own absorb ops (see
    // mergeAbsorbedNotes) — carrying something over never throws away what was on it.
    expect(ops).toEqual([{ type: "absorb", overdueTaskId: "a", targetTaskId: "b", absorbedNotes: "step A", absorbedCheckedSteps: ["step A"] }]);
  });

  it("absorbs into an existing same-groupId step already on tomorrow the same way", () => {
    const tasks = [
      { id: "a", date: "2026-10-01", duration: 30, groupId: "g1", done: false, notes: "step A", checkedSteps: null },
      { id: "b", date: "2026-10-02", duration: 45, groupId: "g1", done: false },
    ];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "absorb", overdueTaskId: "a", targetTaskId: "b", absorbedNotes: "step A", absorbedCheckedSteps: null }]);
  });

  it("a plain task (no eduId/groupId) just moves to the next day, notes left untouched", () => {
    const tasks = [{ id: "a", date: "2026-10-01", duration: 30, done: false, notes: "a personal note" }];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-02" }]);
  });

  it("a plain task already due tomorrow genuinely advances to the day after, never a silent no-op", () => {
    // This is the one case a same-day anchor would have broken: today+1 already EQUALS
    // the task's own date, so anchoring "tomorrow" off today instead of off the task's
    // own date would have computed the exact same date it's already on — the button
    // would have looked like it did nothing at all.
    const tasks = [{ id: "a", date: "2026-10-02", duration: 30, done: false }];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-03" }]);
  });

  it("a plain task never absorbs into another plain task on the same day — no assignment to match on", () => {
    const tasks = [
      { id: "a", date: "2026-10-01", duration: 30, done: false },
      { id: "b", date: "2026-10-02", duration: 45, done: false },
    ];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-02" }]);
  });

  it("lands an already-overdue task on TODAY, not a day still in the past or straight on tomorrow", () => {
    // Shown carried onto today's "Anytime today" list same as everything else there —
    // pushing it forward used to start counting from the day AFTER its own stale date
    // (nextDayISO("2026-09-25") = 2026-09-26), which is itself still well in the past,
    // instead of catching it up to the present.
    const tasks = [{ id: "a", date: "2026-09-25", duration: 30, done: false }]; // 6 days overdue
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-01" }]);
  });

  it("lands on today no matter how full today already is", () => {
    const tasks = [
      { id: "a", date: "2026-09-25", duration: 30, done: false },
      { id: "busy", date: "2026-10-01", duration: 600, done: false }, // used to push "a" past today; no longer matters
    ];
    const ops = planPushTaskToNextDay(tasks, "a");
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-01" }]);
  });

});

describe("planEarlyCompletionShift — finishing a breakdown step ahead of schedule", () => {
  it("compacts the remaining steps one slot earlier when the earliest one finishes early", () => {
    const tasks = [
      { id: "a", date: "2026-10-02", done: false, groupId: "g1" }, // finished today (2026-10-01), a day early
      { id: "b", date: "2026-10-04", done: false, groupId: "g1" },
      { id: "c", date: "2026-10-06", done: false, groupId: "g1" },
    ];
    const ops = planEarlyCompletionShift(tasks, "a", "2026-10-01");
    expect(ops).toEqual([
      { taskId: "b", fromDate: "2026-10-04", toDate: "2026-10-02" },
      { taskId: "c", fromDate: "2026-10-06", toDate: "2026-10-04" },
    ]);
  });

  it("does nothing for a plain task with no groupId/eduId", () => {
    const tasks = [{ id: "a", date: "2026-10-05", done: false }];
    expect(planEarlyCompletionShift(tasks, "a", "2026-10-01")).toEqual([]);
  });

  it("does nothing when the step finished on or after its own scheduled day", () => {
    const tasks = [
      { id: "a", date: "2026-10-01", done: false, groupId: "g1" },
      { id: "b", date: "2026-10-04", done: false, groupId: "g1" },
    ];
    expect(planEarlyCompletionShift(tasks, "a", "2026-10-01")).toEqual([]);
  });

  it("only compacts siblings scheduled AFTER the one that just finished, not ones already earlier", () => {
    const tasks = [
      { id: "earlier", date: "2026-09-28", done: false, groupId: "g1" }, // already overdue/earlier, untouched
      { id: "a", date: "2026-10-03", done: false, groupId: "g1" },
      { id: "b", date: "2026-10-05", done: false, groupId: "g1" },
    ];
    const ops = planEarlyCompletionShift(tasks, "a", "2026-10-01");
    expect(ops).toEqual([{ taskId: "b", fromDate: "2026-10-05", toDate: "2026-10-03" }]);
  });

  it("matches siblings by eduId the same way, ignoring done ones and other assignments", () => {
    const tasks = [
      { id: "a", date: "2026-10-02", done: false, eduId: "edu1" },
      { id: "done-sibling", date: "2026-10-03", done: true, eduId: "edu1" }, // already done — not movable
      { id: "b", date: "2026-10-04", done: false, eduId: "edu1" },
      { id: "other", date: "2026-10-03", done: false, eduId: "edu2" }, // different assignment entirely
    ];
    const ops = planEarlyCompletionShift(tasks, "a", "2026-10-01");
    expect(ops).toEqual([{ taskId: "b", fromDate: "2026-10-04", toDate: "2026-10-02" }]);
  });
});

describe("planStressLighten — bulk-lightens today's non-urgent plate", () => {
  const TODAY = "2026-10-01";

  it("pushes a non-urgent plain task due well out, onto the lightest open day", () => {
    const tasks = [{ id: "a", date: TODAY, done: false, dueDate: "2026-10-10" }];
    const ops = planStressLighten(tasks, [], TODAY);
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-02" }]);
  });

  it("never touches something genuinely urgent (due today/tomorrow/overdue)", () => {
    const tasks = [{ id: "a", date: TODAY, done: false, dueDate: TODAY }];
    expect(planStressLighten(tasks, [], TODAY)).toEqual([]);
  });

  it("leaves a done task alone, and leaves anything not scheduled for today alone", () => {
    const tasks = [
      { id: "done", date: TODAY, done: true, dueDate: "2026-10-10" },
      { id: "later", date: "2026-10-03", done: false, dueDate: "2026-10-10" },
    ];
    expect(planStressLighten(tasks, [], TODAY)).toEqual([]);
  });

  it("never pushes a breakdown step past the day before its group's real due date", () => {
    const tasks = [{ id: "a", date: TODAY, done: false, groupId: "g1", groupDueDate: "2026-10-03" }];
    const ops = planStressLighten(tasks, [], TODAY);
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-02" }]);
  });

  it("picks the lightest day among several open ones, not just the very next day", () => {
    const tasks = [
      { id: "a", date: TODAY, done: false, dueDate: "2026-10-10", duration: 30 },
      { id: "busy", date: "2026-10-02", done: false, dueDate: "2026-10-10", duration: 500 },
    ];
    const ops = planStressLighten(tasks, [], TODAY);
    expect(ops).toEqual([{ type: "move", taskId: "a", toDate: "2026-10-03" }]);
  });
});
