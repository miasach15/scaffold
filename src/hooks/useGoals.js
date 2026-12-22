import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { uid } from "../lib/id";
import { addDays, dayBefore, distributeDatesByLoad, toISO } from "../lib/dateHelpers";
import { reportSaveError } from "../lib/saveErrors";
import { useRealtimeSync } from "./useRealtimeSync";

// Every write below used to call reportSaveError() bare on failure — the toast always
// said the same generic "check your connection" regardless of what actually went wrong,
// and the real Postgrest error was never logged anywhere, so a failure during something
// like the AI goal coach's rapid-fire batch of inserts (a goal, several milestones,
// a dozen+ actions) was impossible to diagnose after the fact. This logs the real error
// and surfaces its message instead.
function fail(label, error) {
  console.error(`${label} failed:`, error);
  reportSaveError(`Couldn't save that — ${error?.message || error?.code || "unknown error"}.`);
}

// Goal actions live in their own table, not `tasks` — distributeDatesByLoad's own load-
// balancing only ever sees the real Tasks/Events tables, so spreading one milestone's
// actions had no idea another milestone (in this goal or any other) already claimed a
// given day, and could easily land right on top of it even when a quieter day was sitting
// unused elsewhere in the window. Folds every already-dated action, across every goal,
// in as the same kind of load entry distributeDatesByLoad already expects ({date,
// duration}) — 30 min is the same "quick thing" placeholder weight used elsewhere a real
// duration isn't tracked.
function goalActionLoad(allGoals) {
  const entries = [];
  allGoals.forEach((g) => g.milestones.forEach((m) => m.actions.forEach((a) => {
    if (a.dueDate) entries.push({ date: a.dueDate, duration: 30 });
  })));
  return entries;
}

// A milestone's own action-date window always starts at the latest due date among this
// milestone's earlier-due siblings (never before today, never past this milestone's own
// due date), so one goal's action dates always progress milestone by milestone instead of
// every milestone's window independently starting back at today (which used to let a
// later milestone's action land before an earlier milestone's own).
function milestoneWindowStart(todayISO, dueDate, siblingDueDates) {
  let start = todayISO;
  siblingDueDates.forEach((d) => { if (d && d < dueDate && d > start) start = d; });
  return dueDate > start ? start : dueDate;
}

// A milestone due only a day or two after the previous one doesn't leave
// milestoneWindowStart's floor enough days for all of its own actions — the fix isn't to
// let the window reach backward into the previous milestone's own days (which just trades
// one collision for a new cross-milestone one, exactly the "two things due the 19th"
// complaint this replaces), it's to give the milestone itself a little more room: push its
// due date out, cascading to any milestone after it that would then no longer have enough
// of its own room either. Operates on milestones already sorted into the order they're
// meant to happen in (ascending due date — see every caller). Milestones with no due date,
// or no active actions, pass through untouched and don't reset the running floor.
function spaceMilestonesForActions(todayISO, orderedMilestones) {
  const dueDates = orderedMilestones.map((m) => m.dueDate);
  let previousDue = null;
  orderedMilestones.forEach((m, i) => {
    if (!dueDates[i]) return;
    if (m.activeCount > 0) {
      const floor = previousDue && previousDue > todayISO ? previousDue : todayISO;
      const lastWorkDay = dayBefore(dueDates[i]);
      const availableDays = Math.round((new Date(lastWorkDay + "T00:00:00") - new Date(floor + "T00:00:00")) / 86400000) + 1;
      if (availableDays < m.activeCount) {
        dueDates[i] = toISO(addDays(new Date(dueDates[i] + "T00:00:00"), m.activeCount - availableDays));
      }
    }
    previousDue = dueDates[i];
  });
  return dueDates;
}

// dashboardOrderIndex/dashboardOrderSetDate are a SEPARATE number line from orderIndex
// above (see migration_goal_dashboard_order.sql) — orderIndex is "position within this
// milestone's own action list" (what moveAction reorders, what the Goals page itself
// renders by); dashboardOrderIndex is "position in Dashboard's own Goals section", which
// mixes actions/milestones from different goals and milestones together, so reusing
// orderIndex there would silently scramble each milestone's own internal sequence.
const actionFromRow = (row) => ({
  id: row.id, title: row.title, dueDate: row.due_date, done: row.done, orderIndex: row.order_index, daysNeeded: row.days_needed,
  dashboardOrderIndex: row.dashboard_order_index, dashboardOrderSetDate: row.dashboard_order_set_date,
  // True once the student herself picked this action's date (see setActionDueDate) —
  // the auto-redistribution in setMilestoneDueDate/redistributeActionDates skips any
  // action carrying this, rather than treating her choice as just another auto-assigned
  // date it's free to move around the moment something else in the milestone changes.
  dateManual: !!row.date_manual,
});
const milestoneFromRow = (row) => ({
  id: row.id,
  title: row.title,
  dueDate: row.due_date,
  // Optional time-of-day the milestone is due, decimal hour like tasks.start (e.g. 14.5
  // = 2:30pm) — null means "just a day". See migration_goal_due_start.sql.
  dueStart: row.due_start == null ? null : Number(row.due_start),
  dashboardOrderIndex: row.dashboard_order_index,
  dashboardOrderSetDate: row.dashboard_order_set_date,
  actions: (row.goal_actions || [])
    .slice()
    .sort((a, b) => {
      // existing rows may not have an order_index yet — fall back to creation order for those
      if (a.order_index != null && b.order_index != null) return a.order_index - b.order_index;
      if (a.order_index != null) return -1;
      if (b.order_index != null) return 1;
      return a.created_at?.localeCompare(b.created_at);
    })
    .map(actionFromRow),
});
const goalFromRow = (row) => ({
  id: row.id,
  title: row.title,
  category: row.category,
  deadline: row.deadline,
  // Same convention as milestoneFromRow's dueStart. See migration_goal_due_start.sql.
  deadlineStart: row.deadline_start == null ? null : Number(row.deadline_start),
  milestones: (row.milestones || [])
    .slice()
    .sort((a, b) => a.created_at?.localeCompare(b.created_at))
    .map(milestoneFromRow),
});

export function useGoals(userId, tasks, events, blockedDates) {
  // A plain array prop (from profile.blockedDates) turned into the Set every
  // distributeDatesByLoad call below actually wants — memoized on the array itself so
  // the callbacks that close over it below only get recreated when blockedDates
  // actually changes, not on every render.
  const blockedSet = useMemo(() => new Set(blockedDates || []), [blockedDates]);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("goals")
      .select("*, milestones(*, goal_actions(*))")
      .eq("user_id", userId)
      .order("created_at");
    if (error) console.error("useGoals load failed:", error);
    setGoals((data || []).map(goalFromRow));
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    load();
  }, [load]);

  useRealtimeSync(["goals", "milestones", "goal_actions"], userId, load);

  const addGoal = useCallback(
    async (title, category, deadline = null) => {
      if (!userId || !title.trim()) return null;
      const row = { id: uid(), user_id: userId, title: title.trim(), category, deadline: deadline || null };
      setGoals((gs) => [...gs, { ...row, milestones: [] }]);
      const { error } = await supabase.from("goals").insert(row);
      if (error) fail("addGoal", error);
      return row.id;
    },
    [userId]
  );

  const removeGoal = useCallback(async (goalId) => {
    setGoals((gs) => gs.filter((g) => g.id !== goalId));
    const { error } = await supabase.from("goals").delete().eq("id", goalId);
    if (error) fail("removeGoal", error);
  }, []);

  const renameGoal = useCallback(async (goalId, title) => {
    if (!title.trim()) return;
    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : { ...g, title: title.trim() })));
    const { error } = await supabase.from("goals").update({ title: title.trim() }).eq("id", goalId);
    if (error) fail("renameGoal", error);
  }, []);

  // A goal's category was only ever set at creation — nothing stopped you from
  // outgrowing it (a "learn guitar" goal first filed under Personal turning out to
  // belong under Extracurriculars, say), but there was no way to move it afterward.
  const setGoalCategory = useCallback(async (goalId, category) => {
    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : { ...g, category })));
    const { error } = await supabase.from("goals").update({ category }).eq("id", goalId);
    if (error) fail("setGoalCategory", error);
  }, []);

  const addMilestone = useCallback(
    async (goalId, title) => {
      if (!userId || !title.trim()) return null;
      const row = { id: uid(), user_id: userId, goal_id: goalId, title: title.trim() };
      setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : { ...g, milestones: [...g.milestones, { ...row, actions: [] }] })));
      const { error } = await supabase.from("milestones").insert(row);
      if (error) fail("addMilestone", error);
      return row.id;
    },
    [userId]
  );

  const removeMilestone = useCallback(async (goalId, milestoneId) => {
    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : { ...g, milestones: g.milestones.filter((m) => m.id !== milestoneId) })));
    const { error } = await supabase.from("milestones").delete().eq("id", milestoneId);
    if (error) fail("removeMilestone", error);
  }, []);

  const renameMilestone = useCallback(async (goalId, milestoneId, title) => {
    if (!title.trim()) return;
    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => (m.id !== milestoneId ? m : { ...m, title: title.trim() })),
    })));
    const { error } = await supabase.from("milestones").update({ title: title.trim() }).eq("id", milestoneId);
    if (error) fail("renameMilestone", error);
  }, []);

  // Setting/changing a milestone's target date can't just move that one milestone in
  // isolation — milestones must stay in creation order (milestone 2 never due before
  // milestone 1, never after milestone 3), so a date that would put this one out of
  // sequence with a sibling instead cascades: every milestone on the wrong side of it gets
  // pushed/pulled by a day to restore order, same direction the edit pushed in. Once every
  // milestone's date is settled, every not-done action across the WHOLE goal (not just
  // this milestone's undated ones) gets re-spread into the new windows in due-date order —
  // a cascade can open up room a stale action date was needlessly avoiding, or close a gap
  // two actions were overlapping into, so a full re-spread is the only way to actually
  // guarantee no two actions in this goal still land on top of each other when a quieter
  // day was available.
  const setMilestoneDueDate = useCallback(async (goalId, milestoneId, dueDate, dueStart = null) => {
    const goal = goals.find((g) => g.id === goalId);
    const milestoneIndex = goal?.milestones.findIndex((m) => m.id === milestoneId) ?? -1;
    if (milestoneIndex < 0) return;

    const newDueDates = goal.milestones.map((m) => m.dueDate);
    newDueDates[milestoneIndex] = dueDate || null;
    for (let i = milestoneIndex + 1; i < newDueDates.length; i++) {
      if (!newDueDates[i] || !newDueDates[i - 1]) continue;
      if (newDueDates[i] <= newDueDates[i - 1]) newDueDates[i] = toISO(addDays(new Date(newDueDates[i - 1] + "T00:00:00"), 1));
    }
    for (let i = milestoneIndex - 1; i >= 0; i--) {
      if (!newDueDates[i] || !newDueDates[i + 1]) continue;
      if (newDueDates[i] >= newDueDates[i + 1]) newDueDates[i] = toISO(addDays(new Date(newDueDates[i + 1] + "T00:00:00"), -1));
    }

    const updatedMilestones = goal.milestones.map((m, i) => ({ ...m, dueDate: newDueDates[i] }));
    const todayISO = toISO(new Date());
    const dateForAction = new Map();
    const settled = [];
    // Everything NOT in this goal still counts as load to steer clear of — only this
    // goal's own actions get fully recomputed below, so its own (about-to-be-stale) dates
    // are deliberately left out here instead of double-counting against the fresh ones.
    const otherGoalsLoad = goalActionLoad(goals.filter((g) => g.id !== goalId));
    const orderedMilestones = updatedMilestones.filter((m) => m.dueDate).slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    // The ordering cascade above only pushes a milestone to the NEXT day when two are out
    // of sequence — it doesn't know or care whether that leaves enough room for either
    // one's own actions. This pass does: pushes a milestone's due date out further still,
    // cascading forward, whenever it doesn't have enough days for its own active actions.
    const spacedDueDates = spaceMilestonesForActions(
      todayISO,
      orderedMilestones.map((m) => ({ dueDate: m.dueDate, activeCount: m.actions.filter((a) => !a.done).length }))
    );
    const finalDueDateFor = new Map(orderedMilestones.map((m, i) => [m.id, spacedDueDates[i]]));
    let previousDue = null;
    orderedMilestones.forEach((m) => {
      const dueDateForM = finalDueDateFor.get(m.id);
      const active = m.actions.filter((a) => !a.done);
      // A manually-dated action (see setActionDueDate) is never swept back into this
      // auto-distribution just because something ELSE in the milestone changed — it
      // still counts as load everything else steers around, via `settled`, same as any
      // other already-placed session.
      const manual = active.filter((a) => a.dateManual && a.dueDate);
      const toSchedule = active.filter((a) => !(a.dateManual && a.dueDate));
      manual.forEach((a) => settled.push({ date: a.dueDate, duration: 30 }));
      if (toSchedule.length === 0) { previousDue = dueDateForM; return; }
      const startISO = milestoneWindowStart(todayISO, dueDateForM, previousDue ? [previousDue] : []);
      const lastWorkDay = dayBefore(dueDateForM);
      const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
      const weights = toSchedule.map((a) => a.daysNeeded || 1);
      const autoDates = distributeDatesByLoad(startISO, endISO, toSchedule.length, [...tasks, ...otherGoalsLoad, ...settled], events, null, weights, blockedSet);
      toSchedule.forEach((a, i) => {
        dateForAction.set(a.id, autoDates[i]);
        settled.push({ date: autoDates[i], duration: 30 });
      });
      previousDue = dueDateForM;
    });

    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m, i) => ({
        ...m,
        dueDate: finalDueDateFor.get(m.id) ?? newDueDates[i],
        dueStart: m.id === milestoneId ? dueStart : m.dueStart,
        actions: m.actions.map((a) => (dateForAction.has(a.id) ? { ...a, dueDate: dateForAction.get(a.id) } : a)),
      })),
    })));

    const results = [];
    goal.milestones.forEach((m, i) => {
      const finalDueDate = finalDueDateFor.get(m.id) ?? newDueDates[i];
      if (m.id === milestoneId) {
        results.push(supabase.from("milestones").update({ due_date: finalDueDate || null, due_start: dueStart }).eq("id", m.id));
      } else if (finalDueDate !== m.dueDate) {
        results.push(supabase.from("milestones").update({ due_date: finalDueDate || null }).eq("id", m.id));
      }
    });
    for (const [actionId, d] of dateForAction) {
      results.push(supabase.from("goal_actions").update({ due_date: d }).eq("id", actionId));
    }
    const resolved = await Promise.all(results);
    const firstError = resolved.find((r) => r.error)?.error;
    if (firstError) fail("setMilestoneDueDate", firstError);
  }, [goals, tasks, events, blockedSet]);

  // One end date for the whole goal, and everything undated underneath cascades from it:
  // any milestone that doesn't already have its own due date gets one spread evenly (load-
  // aware) up to the goal's deadline, and then — same rule setMilestoneDueDate already
  // uses for a single milestone — every milestone that now has a date (whether it already
  // had one or just got assigned one here) has its own undated actions spread up to that.
  // Anything that already has a date of its own is left alone.
  const setGoalDeadline = useCallback(async (goalId, deadline, deadlineStart = null) => {
    const goal = goals.find((g) => g.id === goalId);
    if (!goal) return;

    const todayISO = toISO(new Date());
    const undatedMilestones = goal.milestones.filter((m) => !m.dueDate);
    const milestoneDateFor = new Map();
    if (deadline && undatedMilestones.length > 0) {
      const startISO = deadline > todayISO ? todayISO : deadline;
      const lastWorkDay = dayBefore(deadline);
      const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
      const autoDates = distributeDatesByLoad(startISO, endISO, undatedMilestones.length, tasks, events, null, undefined, blockedSet);
      undatedMilestones.forEach((m, i) => milestoneDateFor.set(m.id, autoDates[i]));
    }

    const actionDateFor = new Map();
    // Accumulates as milestones below are processed in due-date order, so the second
    // milestone's spread already knows which days the first milestone's actions just
    // claimed (see goalActionLoad's own comment for why this can't come from `tasks`
    // alone) — and, via milestoneWindowStart, never starts before the previous milestone's
    // own due date, so action dates always progress milestone by milestone instead of
    // every milestone's window independently starting back at today.
    const justAssigned = [];
    const orderedMilestones = goal.milestones
      .map((m) => ({ m, mDueDate: milestoneDateFor.get(m.id) || m.dueDate }))
      .filter((x) => x.mDueDate)
      .sort((a, b) => a.mDueDate.localeCompare(b.mDueDate));
    let previousDue = null;
    orderedMilestones.forEach(({ m, mDueDate }) => {
      const undatedActions = m.actions.filter((a) => !a.dueDate);
      if (undatedActions.length === 0) { previousDue = mDueDate; return; }
      const startISO = milestoneWindowStart(todayISO, mDueDate, previousDue ? [previousDue] : []);
      const lastWorkDay = dayBefore(mDueDate);
      const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
      const weights = undatedActions.map((a) => a.daysNeeded || 1);
      const autoDates = distributeDatesByLoad(startISO, endISO, undatedActions.length, [...tasks, ...goalActionLoad(goals), ...justAssigned], events, null, weights, blockedSet);
      undatedActions.forEach((a, i) => {
        actionDateFor.set(a.id, autoDates[i]);
        justAssigned.push({ date: autoDates[i], duration: 30 });
      });
      previousDue = mDueDate;
    });

    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : {
      ...g,
      deadline: deadline || null,
      deadlineStart,
      milestones: g.milestones.map((m) => ({
        ...m,
        dueDate: milestoneDateFor.get(m.id) || m.dueDate,
        actions: m.actions.map((a) => (actionDateFor.has(a.id) ? { ...a, dueDate: actionDateFor.get(a.id) } : a)),
      })),
    })));

    const results = [await supabase.from("goals").update({ deadline: deadline || null, deadline_start: deadlineStart }).eq("id", goalId)];
    for (const [milestoneId, d] of milestoneDateFor) {
      results.push(await supabase.from("milestones").update({ due_date: d }).eq("id", milestoneId));
    }
    for (const [actionId, d] of actionDateFor) {
      results.push(await supabase.from("goal_actions").update({ due_date: d }).eq("id", actionId));
    }
    const firstError = results.find((r) => r.error)?.error;
    if (firstError) fail("setGoalDeadline", firstError);
  }, [goals, tasks, events, blockedSet]);

  const addAction = useCallback(
    async (goalId, milestoneId, title, dueDate, daysNeeded) => {
      if (!userId || !title.trim()) return;
      const goal = goals.find((g) => g.id === goalId);
      const milestone = goal?.milestones.find((m) => m.id === milestoneId);
      const orderIndex = milestone ? milestone.actions.length : 0;
      const row = {
        id: uid(), user_id: userId, milestone_id: milestoneId, title: title.trim(), due_date: dueDate || null, done: false, order_index: orderIndex,
        days_needed: daysNeeded > 0 ? Math.round(daysNeeded) : null, date_manual: !!dueDate,
      };
      setGoals((gs) => gs.map((g) => g.id !== goalId ? g : {
        ...g,
        milestones: g.milestones.map((m) => m.id !== milestoneId ? m : { ...m, actions: [...m.actions, actionFromRow(row)] }),
      }));
      const { error } = await supabase.from("goal_actions").insert(row);
      if (error) fail("addAction", error);
    },
    [userId, goals]
  );

  // Swaps an action with its neighbor above/below and re-persists sequential
  // order_index values for the whole milestone so future loads keep the order.
  const moveAction = useCallback(async (goalId, milestoneId, actionId, direction) => {
    const goal = goals.find((g) => g.id === goalId);
    const milestone = goal?.milestones.find((m) => m.id === milestoneId);
    if (!milestone) return;
    const idx = milestone.actions.findIndex((a) => a.id === actionId);
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    if (idx < 0 || swapIdx < 0 || swapIdx >= milestone.actions.length) return;

    const reordered = milestone.actions.slice();
    [reordered[idx], reordered[swapIdx]] = [reordered[swapIdx], reordered[idx]];
    const reindexed = reordered.map((a, i) => ({ ...a, orderIndex: i }));

    setGoals((gs) => gs.map((g) => g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => m.id !== milestoneId ? m : { ...m, actions: reindexed }),
    }));

    const results = await Promise.all(reindexed.map((a) => supabase.from("goal_actions").update({ order_index: a.orderIndex }).eq("id", a.id)));
    const firstError = results.find((r) => r.error)?.error;
    if (firstError) fail("moveAction", firstError);
  }, [goals]);

  // Dashboard's own free-form drag reorder (see dashboardOrderIndex above) — a milestone
  // or action dragged in the Goals section there, mixed in alongside items from other
  // goals/milestones. Same "only a pin from TODAY wins" rule tasks.orderIndex already
  // follows (see taskPriority.effectiveRank): orderSetDate has to match today for the
  // dragged position to actually outrank the auto (due-date) order; a stale drag from a
  // previous day just falls back to that instead of outranking everything forever.
  const setMilestoneDashboardOrder = useCallback(async (goalId, milestoneId, orderIndex, orderSetDate) => {
    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => (m.id !== milestoneId ? m : { ...m, dashboardOrderIndex: orderIndex, dashboardOrderSetDate: orderSetDate })),
    })));
    const { error } = await supabase.from("milestones").update({ dashboard_order_index: orderIndex, dashboard_order_set_date: orderSetDate }).eq("id", milestoneId);
    if (error) fail("setMilestoneDashboardOrder", error);
  }, []);

  const setActionDashboardOrder = useCallback(async (goalId, milestoneId, actionId, orderIndex, orderSetDate) => {
    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => (m.id !== milestoneId ? m : {
        ...m,
        actions: m.actions.map((a) => (a.id !== actionId ? a : { ...a, dashboardOrderIndex: orderIndex, dashboardOrderSetDate: orderSetDate })),
      })),
    })));
    const { error } = await supabase.from("goal_actions").update({ dashboard_order_index: orderIndex, dashboard_order_set_date: orderSetDate }).eq("id", actionId);
    if (error) fail("setActionDashboardOrder", error);
  }, []);

  // Asks the planner (same generate-goal-milestone edge function the step-by-step
  // builder uses — see GoalsView's regenerateMilestone) to redo ONE milestone that's
  // already part of a real, already-created goal, instead of only ever being able to
  // get AI help on a milestone during that one-time initial build. `feedback` is
  // optional, same "what should be different" box as the builder's own "Try again".
  // `priorMilestones` here is every OTHER milestone in the goal, not just the ones
  // chronologically before it (there's no "next in sequence" here, just "don't
  // duplicate anything else already in this goal"). Already-done actions on this
  // milestone are left completely alone — regenerating is for what's LEFT to do, not a
  // way to silently erase finished work; only the not-done ones are replaced.
  // Returns { ok: true } or { ok: false, error } instead of going through fail()'s
  // generic toast, so the caller can show the real message inline next to the retry.
  const regenerateMilestoneWithAI = useCallback(async (goalId, milestoneId, feedback) => {
    const goal = goals.find((g) => g.id === goalId);
    const milestone = goal?.milestones.find((m) => m.id === milestoneId);
    if (!userId || !goal || !milestone) return { ok: false, error: "Couldn't find that milestone." };

    const otherMilestones = goal.milestones
      .filter((m) => m.id !== milestoneId)
      .map((m) => ({ title: m.title, actions: (m.actions || []).map((a) => ({ title: a.title })) }));
    const milestoneIndex = goal.milestones.findIndex((m) => m.id === milestoneId) + 1;
    const rejectedMilestone = { title: milestone.title, actions: milestone.actions.map((a) => ({ title: a.title })) };

    let data, error;
    try {
      ({ data, error } = await supabase.functions.invoke("generate-goal-milestone", {
        body: {
          outcome: goal.title,
          category: goal.category,
          priorMilestones: otherMilestones,
          milestoneIndex,
          totalMilestones: goal.milestones.length,
          rejectedMilestone,
          feedback: feedback?.trim() || null,
        },
      }));
    } catch (e) {
      return { ok: false, error: e.message || "Couldn't reach the planner." };
    }
    if (error) return { ok: false, error: error.message || "Couldn't reach the planner." };
    if (data?.error) return { ok: false, error: data.error };
    if (!data?.milestone) return { ok: false, error: "No milestone came back. Try again." };

    const newTitle = data.milestone.title?.trim() || milestone.title;
    const doneActions = milestone.actions.filter((a) => a.done);
    const notDoneIds = milestone.actions.filter((a) => !a.done).map((a) => a.id);
    const newActionsRaw = (data.milestone.actions || []).filter((a) => a.title?.trim());
    const newActionRows = newActionsRaw.map((a, i) => ({
      id: uid(), user_id: userId, milestone_id: milestoneId, title: a.title.trim(), due_date: null, done: false,
      order_index: doneActions.length + i, days_needed: a.daysNeeded > 0 ? Math.round(a.daysNeeded) : null,
    }));

    setGoals((gs) => gs.map((g) => (g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => (m.id !== milestoneId ? m : {
        ...m,
        title: newTitle,
        actions: [...doneActions, ...newActionRows.map(actionFromRow)],
      })),
    })));

    const results = await Promise.all([
      supabase.from("milestones").update({ title: newTitle }).eq("id", milestoneId),
      ...(notDoneIds.length > 0 ? [supabase.from("goal_actions").delete().in("id", notDoneIds)] : []),
      ...(newActionRows.length > 0 ? [supabase.from("goal_actions").insert(newActionRows)] : []),
    ]);
    const firstError = results.find((r) => r.error)?.error;
    if (firstError) {
      fail("regenerateMilestoneWithAI", firstError);
      return { ok: false, error: firstError.message || "Saved locally, but couldn't sync." };
    }
    return { ok: true };
  }, [goals, userId]);

  const setActionDone = useCallback(async (goalId, milestoneId, actionId, done) => {
    setGoals((gs) => gs.map((g) => g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => m.id !== milestoneId ? m : {
        ...m,
        actions: m.actions.map((a) => (a.id === actionId ? { ...a, done } : a)),
      }),
    }));
    const { error } = await supabase.from("goal_actions").update({ done }).eq("id", actionId);
    if (error) fail("setActionDone", error);
  }, []);

  const removeAction = useCallback(async (goalId, milestoneId, actionId) => {
    setGoals((gs) => gs.map((g) => g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => m.id !== milestoneId ? m : { ...m, actions: m.actions.filter((a) => a.id !== actionId) }),
    }));
    const { error } = await supabase.from("goal_actions").delete().eq("id", actionId);
    if (error) fail("removeAction", error);
  }, []);

  // A date set here is the student's own deliberate choice — marked dateManual so
  // setMilestoneDueDate/redistributeActionDates leave it alone from now on instead of
  // sweeping it back into their auto-distribution the next time anything else in the
  // milestone changes. Clearing the date back to none (dueDate falsy) lifts the lock
  // too, so an emptied action goes back to being eligible for auto-scheduling.
  const setActionDueDate = useCallback(async (goalId, milestoneId, actionId, dueDate) => {
    const dateManual = !!dueDate;
    setGoals((gs) => gs.map((g) => g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => m.id !== milestoneId ? m : {
        ...m,
        actions: m.actions.map((a) => (a.id === actionId ? { ...a, dueDate: dueDate || null, dateManual } : a)),
      }),
    }));
    const { error } = await supabase.from("goal_actions").update({ due_date: dueDate || null, date_manual: dateManual }).eq("id", actionId);
    if (error) fail("setActionDueDate", error);
  }, []);

  const renameAction = useCallback(async (goalId, milestoneId, actionId, title) => {
    if (!title.trim()) return;
    setGoals((gs) => gs.map((g) => g.id !== goalId ? g : {
      ...g,
      milestones: g.milestones.map((m) => m.id !== milestoneId ? m : {
        ...m,
        actions: m.actions.map((a) => (a.id === actionId ? { ...a, title: title.trim() } : a)),
      }),
    }));
    const { error } = await supabase.from("goal_actions").update({ title: title.trim() }).eq("id", actionId);
    if (error) fail("renameAction", error);
  }, []);

  // A one-time cleanup for goals/actions that already got their dates assigned before
  // the cross-goal-awareness fix above existed — those were spread blind to each other,
  // so two unrelated actions could easily have landed on the same day even with open
  // days sitting unused elsewhere in the window. Re-spreads every not-done action in
  // every milestone that has its own due date, across the same window the original
  // auto-fill would have used, this time with full visibility of everything else. A
  // milestone with no due date of its own is left alone (there's no window to spread
  // across), same as a manually-typed action date would be if this ever ran again.
  const redistributeActionDates = useCallback(async () => {
    const todayISO = toISO(new Date());
    const dateForAction = new Map();
    const milestoneDateFor = new Map(); // milestoneId -> adjusted dueDate, only when it actually changed
    const settled = []; // {date, duration} for every action already placed in this pass
    goals.forEach((g) => {
      // Sorted so each milestone's window (via milestoneWindowStart) never starts before
      // the previous one's own due date — otherwise every milestone's actions independently
      // start back at today and can land out of milestone order.
      const orderedMilestones = g.milestones.filter((m) => m.dueDate).slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const spacedDueDates = spaceMilestonesForActions(
        todayISO,
        orderedMilestones.map((m) => ({ dueDate: m.dueDate, activeCount: m.actions.filter((a) => !a.done).length }))
      );
      let previousDue = null;
      orderedMilestones.forEach((m, i) => {
        const dueDate = spacedDueDates[i];
        if (dueDate !== m.dueDate) milestoneDateFor.set(m.id, dueDate);
        const active = m.actions.filter((a) => !a.done);
        const manual = active.filter((a) => a.dateManual && a.dueDate);
        const toSchedule = active.filter((a) => !(a.dateManual && a.dueDate));
        manual.forEach((a) => settled.push({ date: a.dueDate, duration: 30 }));
        if (toSchedule.length === 0) { previousDue = dueDate; return; }
        const startISO = milestoneWindowStart(todayISO, dueDate, previousDue ? [previousDue] : []);
        const lastWorkDay = dayBefore(dueDate);
        const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
        const weights = toSchedule.map((a) => a.daysNeeded || 1);
        const autoDates = distributeDatesByLoad(startISO, endISO, toSchedule.length, [...tasks, ...settled], events, null, weights, blockedSet);
        toSchedule.forEach((a, i) => {
          dateForAction.set(a.id, autoDates[i]);
          settled.push({ date: autoDates[i], duration: 30 });
        });
        previousDue = dueDate;
      });
    });

    setGoals((gs) => gs.map((g) => ({
      ...g,
      milestones: g.milestones.map((m) => ({
        ...m,
        dueDate: milestoneDateFor.get(m.id) ?? m.dueDate,
        actions: m.actions.map((a) => (dateForAction.has(a.id) ? { ...a, dueDate: dateForAction.get(a.id) } : a)),
      })),
    })));

    const results = await Promise.all([
      ...Array.from(dateForAction, ([actionId, d]) => supabase.from("goal_actions").update({ due_date: d }).eq("id", actionId)),
      ...Array.from(milestoneDateFor, ([milestoneId, d]) => supabase.from("milestones").update({ due_date: d }).eq("id", milestoneId)),
    ]);
    const firstError = results.find((r) => r.error)?.error;
    if (firstError) fail("redistributeActionDates", firstError);
  }, [goals, tasks, events, blockedSet]);

  // Runs the cleanup above by itself, once, instead of waiting for her to find and press
  // a button for it. Gated on a per-user localStorage flag so it fires exactly once per
  // device (not on every load) and a ref so a goals/tasks/events change mid-run can't
  // trigger it a second time before that flag is set. The key is versioned because
  // redistributeActionDates (or, as of v3, distributeDatesByLoad itself; or, as of v5,
  // spaceMilestonesForActions — when milestones are due only a day or two apart, there
  // isn't enough room for each one's own actions without two DIFFERENT milestones' actions
  // colliding on the same date, so milestone due dates themselves now get pushed apart
  // when needed) keeps picking up real fixes after an earlier version already ran for some
  // users — bumping it lets everyone's existing goals get redistributed once more under
  // the corrected logic, instead of staying stuck with dates an older version already got
  // wrong.
  const autoRedistributedRef = useRef(false);
  useEffect(() => {
    if (loading || !userId || autoRedistributedRef.current) return;
    if (goals.length === 0) return;
    const key = `scaffold_goals_redistributed_v5_${userId}`;
    if (localStorage.getItem(key)) return;
    autoRedistributedRef.current = true;
    redistributeActionDates().finally(() => localStorage.setItem(key, "1"));
  }, [loading, userId, goals, redistributeActionDates]);

  // See useTasks' renameCategoryEverywhere — carries every goal already tagged with the
  // old category name over to the new one.
  const renameCategoryEverywhere = useCallback(async (oldKey, newKey) => {
    setGoals((gs) => gs.map((g) => (g.category === oldKey ? { ...g, category: newKey } : g)));
    const { error } = await supabase.from("goals").update({ category: newKey }).eq("user_id", userId).eq("category", oldKey);
    if (error) fail("renameCategoryEverywhere", error);
  }, [userId]);

  return { goals, loading, addGoal, removeGoal, renameGoal, setGoalCategory, setGoalDeadline, addMilestone, removeMilestone, renameMilestone, setMilestoneDueDate, addAction, moveAction, setActionDone, removeAction, renameAction, setActionDueDate, setMilestoneDashboardOrder, setActionDashboardOrder, regenerateMilestoneWithAI, redistributeActionDates, renameCategoryEverywhere };
}
