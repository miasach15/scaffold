import { useCallback, useState } from "react";
import { supabase } from "../lib/supabase";
import { uid } from "../lib/id";
import { reportSaveError } from "../lib/saveErrors";
import { toISO } from "../lib/dateHelpers";
import { saveWithOptionalColumn } from "../lib/optionalColumns";
import { useRealtimeSync } from "./useRealtimeSync";
import { useRows } from "./useRows";

const fromRow = (row) => ({
  id: row.id,
  title: row.title,
  date: row.date,
  // A plain task's real deadline, separate from `date` (the day it's currently
  // scheduled/shown on) — same split groupId tasks have via groupDueDate. Carrying a
  // task forward (push-to-tomorrow, the automatic rebalancer) only ever moves `date`;
  // this stays put so the due-date badge never silently drifts along with it.
  // A project step or school session has no deadline of its own (that's group_due_date or
  // the edu item's), so a due_date left on one by an earlier date edit is ignored. Its
  // badge would otherwise keep showing the old day after the step moved.
  dueDate: row.group_id || row.edu_id ? null : row.due_date || null,
  start: row.start === null ? null : Number(row.start),
  duration: row.duration === null ? null : Number(row.duration),
  done: row.done,
  eduId: row.edu_id,
  category: row.category || "Personal",
  groupId: row.group_id || null,
  groupTitle: row.group_title || null,
  groupDueDate: row.group_due_date || null,
  groupDueStart: row.group_due_start == null ? null : Number(row.group_due_start),
  leadDays: row.lead_days == null ? null : Number(row.lead_days),
  notes: row.notes || null,
  checkedSteps: row.checked_steps || [],
  orderIndex: row.order_index == null ? null : Number(row.order_index),
  orderSetDate: row.order_set_date || null,
  actualMinutes: row.actual_minutes == null ? null : Number(row.actual_minutes),
  createdAt: row.created_at,
  // True once the student herself picked this task's date (see setTaskDueDate) — the
  // overdue-session reflow skips any not-yet-overdue session carrying this, rather than
  // treating her choice as just another auto-assigned date it's free to move around the
  // moment some other session in the same series needs reflowing.
  dateManual: !!row.date_manual,
});

export function useTasks(userId) {
  const [tasks, setTasks] = useState([]);

  const { loading, reload } = useRows(
    userId,
    () => supabase.from("tasks").select("*").eq("user_id", userId).order("created_at"),
    (data) => setTasks((data || []).map(fromRow))
  );
  useRealtimeSync(["tasks"], userId, reload);

  const addTask = useCallback(
    async ({ title, date = null, start = null, duration = null, category = "Personal", eduId = null, groupId = null, groupTitle = null, groupDueDate = null, groupDueStart = null, leadDays = null, notes = null, dateManual = false }) => {
      if (!userId) return;
      const row = {
        id: uid(),
        user_id: userId,
        title,
        date,
        // See fromRow above — a brand-new PLAIN task's due date starts out equal to the
        // day it's scheduled on; only carrying it forward later lets the two diverge.
        // Meaningless (and left null) for a groupId step or an Education session — those
        // track their real deadline separately (group_due_date, or the parent edu
        // item's own due date), while `date` here is just that one step's own work day.
        due_date: groupId || eduId ? null : date,
        start,
        duration,
        done: false,
        edu_id: eduId,
        category,
        group_id: groupId,
        group_title: groupTitle,
        group_due_date: groupDueDate,
        group_due_start: groupDueStart,
        lead_days: leadDays,
        notes,
        ...(dateManual ? { date_manual: true } : {}),
      };
      setTasks((ts) => [...ts, fromRow(row)]);
      const { error } = await saveWithOptionalColumn("tasks", "date_manual", row, (r) => supabase.from("tasks").insert(r));
      if (error) reportSaveError();
      return row.id;
    },
    [userId]
  );

  // actualMinutes is only ever passed when a focus session finishes a task — it's how
  // long that session actually ran, not an estimate. Left undefined for every other way
  // a task gets checked off (nothing real to record), so it's never overwritten with a
  // guess.
  // Finishing a task drops it out of Dashboard's drag-orderable "Anytime today" list —
  // its old orderIndex/orderSetDate (see setTaskOrder below) only ever described its spot
  // among THAT day's visible set. Leaving it in place meant un-checking a task later
  // brought back a now-meaningless index that could collide with whatever the remaining
  // tasks had since been reordered to, scrambling the whole list's order the instant one
  // task went done-then-undone instead of just reinserting it by date like everything
  // else never manually dragged. Cleared on the way to done, not back on undone — nothing
  // to clear there, it's already gone.
  const setTaskDone = useCallback(async (id, done, actualMinutes) => {
    const hasActual = actualMinutes !== undefined;
    const clearOrder = done;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, done, ...(hasActual ? { actualMinutes } : {}), ...(clearOrder ? { orderIndex: null, orderSetDate: null } : {}) } : t)));
    const { error } = await supabase.from("tasks").update({
      done,
      ...(hasActual ? { actual_minutes: actualMinutes } : {}),
      ...(clearOrder ? { order_index: null, order_set_date: null } : {}),
    }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  const setTaskCategory = useCallback(async (id, category) => {
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, category } : t)));
    const { error } = await supabase.from("tasks").update({ category }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  const renameTask = useCallback(async (id, title) => {
    if (!title.trim()) return;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, title: title.trim() } : t)));
    const { error } = await supabase.from("tasks").update({ title: title.trim() }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Only ever moves which day a task is scheduled/shown on, never its due date.
  // `manual` says who picked the day: true pins it against every automatic pass, false
  // hands it back to them, and leaving it out (what the automatic passes do) keeps
  // whatever it already was.
  const setTaskDate = useCallback(async (id, date, manual) => {
    const pin = manual === undefined ? null : manual;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, date: date || null, ...(pin === null ? {} : { dateManual: pin }) } : t)));
    const patch = { date: date || null, ...(pin === null ? {} : { date_manual: pin }) };
    const { error } = await saveWithOptionalColumn("tasks", "date_manual", patch, (p) => supabase.from("tasks").update(p).eq("id", id));
    if (error) reportSaveError();
  }, []);

  // A genuine re-date — the student themselves picking a new date (Tasks' own date
  // editor, or "Move to today" on an overdue task) — moves BOTH the scheduled day and
  // the due date together, unlike setTaskDate above. This is a deliberate "this is due
  // this day now" decision, not a carry-forward nudge, so there's no old due date left
  // worth preserving once they've actively chosen a new one.
  const setTaskDueDate = useCallback(async (id, date) => {
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, date: date || null, dueDate: t.groupId || t.eduId ? null : date || null, dateManual: !!date } : t)));
    const patch = { date: date || null, due_date: date || null, date_manual: !!date };
    const { error } = await saveWithOptionalColumn("tasks", "date_manual", patch, (p) => supabase.from("tasks").update(p).eq("id", id));
    if (error) reportSaveError();
  }, []);

  // Setting a specific time is what actually makes a task "due at" that time — it's what
  // moves it from the Due/Tasks strip into a real timed block on the calendar grid, same
  // as if you'd set it when the task was first created. Clearing the time clears the
  // block entirely; picking a first time defaults its length to 60, but nudging the time
  // on a task that already has a real duration (see setTaskDuration) keeps that length
  // instead of silently resetting it back to 60.
  const setTaskStart = useCallback(async (id, start) => {
    let duration = null;
    setTasks((ts) => ts.map((t) => {
      if (t.id !== id) return t;
      duration = start == null ? null : (t.duration ?? 60);
      return { ...t, start, duration };
    }));
    const { error } = await supabase.from("tasks").update({ start, duration }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Adjusts just the length of an already-timed task's block — see setTaskStart above
  // for why the two are kept separate instead of duration always trailing along with
  // whatever last set the start time.
  const setTaskDuration = useCallback(async (id, duration) => {
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, duration } : t)));
    const { error } = await supabase.from("tasks").update({ duration }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Updates the shared due date/time across every row in a "break it down" group — the
  // group's own deadline, not any individual step's work day. See TasksView.jsx's
  // reflowGroupDueDate, which calls this and then re-dates the not-done steps to match.
  const setGroupDueDate = useCallback(async (groupId, date, start) => {
    let previous;
    setTasks((ts) => ts.map((t) => {
      if (t.groupId !== groupId) return t;
      previous ||= { groupDueDate: t.groupDueDate, groupDueStart: t.groupDueStart };
      return { ...t, groupDueDate: date, groupDueStart: start };
    }));
    const { error } = await supabase.from("tasks").update({ group_due_date: date, group_due_start: start }).eq("group_id", groupId);
    if (error) {
      reportSaveError();
      if (previous) {
        console.error("Failed to save group due date — reverting:", error);
        setTasks((ts) => ts.map((t) => (t.groupId === groupId ? { ...t, ...previous } : t)));
      }
    }
  }, []);

  const setTaskNotes = useCallback(async (id, notes) => {
    const trimmed = notes && notes.trim() ? notes.trim() : null;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, notes: trimmed } : t)));
    const { error } = await supabase.from("tasks").update({ notes: trimmed }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Crossing off one of the comma-joined mini-steps packed into a single task's own notes
  // (see StepNotes.jsx) — a real, synced column instead of the localStorage-only tally it
  // used to be, so it follows the task across devices/reloads like everything else here.
  const toggleCheckedStep = useCallback(async (id, step, checkedVal) => {
    let nextArr = null;
    setTasks((ts) => ts.map((t) => {
      if (t.id !== id) return t;
      const cur = t.checkedSteps || [];
      nextArr = checkedVal ? (cur.includes(step) ? cur : [...cur, step]) : cur.filter((s) => s !== step);
      return { ...t, checkedSteps: nextArr };
    }));
    if (nextArr === null) return;
    const { error } = await supabase.from("tasks").update({ checked_steps: nextArr }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Writes the whole checkedSteps array at once — used when carrying a task forward
  // absorbs it into another same-assignment task, so steps already checked off don't
  // reset just because the row they lived on got merged away.
  const setTaskCheckedSteps = useCallback(async (id, checkedSteps) => {
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, checkedSteps } : t)));
    const { error } = await supabase.from("tasks").update({ checked_steps: checkedSteps }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Persists a manual position for the ONE task that actually got dragged on
  // Dashboard's "Anytime today" — `orderIndex` is already computed by the caller (see
  // taskPriority.js's pinnedRankBetween) as a value that lands it exactly between its
  // two final neighbors, whatever those happen to be (another pinned item, or just an
  // ordinary due-date-sorted one). Nothing else gets touched — the neighbors' own
  // relative order never changed, so there's nothing else worth writing.
  const setTaskOrder = useCallback(async (id, orderIndex) => {
    const today = toISO(new Date());
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, orderIndex, orderSetDate: today } : t)));
    const { error } = await supabase.from("tasks").update({ order_index: orderIndex, order_set_date: today }).eq("id", id);
    if (error) reportSaveError();
  }, []);

  const removeTask = useCallback(async (id) => {
    setTasks((ts) => ts.filter((t) => t.id !== id));
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) reportSaveError();
  }, []);

  // Re-inserts the exact rows a delete removed, same ids and all — how an undoable
  // delete is actually reversed now that the delete itself commits immediately (see
  // App.jsx's requestRemoveTask/requestRemoveEduItem): there's no "pending" state left
  // in the database to just cancel, so Undo has to be a real write of its own.
  const restoreTasks = useCallback(
    async (items) => {
      if (!userId || items.length === 0) return;
      const rows = items.map((t) => ({
        id: t.id,
        user_id: userId,
        title: t.title,
        date: t.date,
        due_date: t.dueDate,
        start: t.start,
        duration: t.duration,
        done: t.done,
        edu_id: t.eduId,
        category: t.category,
        group_id: t.groupId,
        group_title: t.groupTitle,
        group_due_date: t.groupDueDate,
        group_due_start: t.groupDueStart,
        lead_days: t.leadDays,
        notes: t.notes,
        checked_steps: t.checkedSteps,
        order_index: t.orderIndex,
        order_set_date: t.orderSetDate,
        actual_minutes: t.actualMinutes,
        date_manual: !!t.dateManual,
        ...(t.createdAt ? { created_at: t.createdAt } : {}),
      }));
      setTasks((ts) => [...ts, ...rows.map(fromRow)]);
      const { error } = await saveWithOptionalColumn("tasks", "date_manual", rows, (r) => supabase.from("tasks").insert(r));
      if (error) {
        reportSaveError();
        setTasks((ts) => ts.filter((t) => !rows.some((r) => r.id === t.id)));
      }
    },
    [userId]
  );

  const removeTasksByEduId = useCallback(async (eduId) => {
    setTasks((ts) => ts.filter((t) => t.eduId !== eduId));
    // handled server-side too via ON DELETE CASCADE on edu_id
  }, []);

  // Every caller is a person moving something (a calendar drag, "Move to today"), so the
  // day they picked is pinned the same way a date typed into the task itself is.
  const rescheduleTask = useCallback(async (taskId, dateISO, hour) => {
    const start = hour == null ? null : hour;
    setTasks((ts) => ts.map((t) => (t.id === taskId ? { ...t, date: dateISO, start, dateManual: !!dateISO } : t)));
    const patch = { date: dateISO, start, date_manual: !!dateISO };
    const { error } = await saveWithOptionalColumn("tasks", "date_manual", patch, (p) => supabase.from("tasks").update(p).eq("id", taskId));
    if (error) reportSaveError();
  }, []);

  // Renaming a category (see App.jsx's renameCategory) only touched the category list
  // itself — every task already tagged with the old name silently fell back to a
  // default color and dropped out of the filter dropdown instead of following the
  // rename. This carries every matching task over to the new name.
  const renameCategoryEverywhere = useCallback(async (oldKey, newKey) => {
    setTasks((ts) => ts.map((t) => (t.category === oldKey ? { ...t, category: newKey } : t)));
    const { error } = await supabase.from("tasks").update({ category: newKey }).eq("user_id", userId).eq("category", oldKey);
    if (error) reportSaveError();
  }, [userId]);

  return { tasks, loading, addTask, setTaskDone, setTaskCategory, renameTask, setTaskDate, setTaskDueDate, setTaskStart, setTaskDuration, setTaskNotes, toggleCheckedStep, setTaskCheckedSteps, removeTask, restoreTasks, removeTasksByEduId, rescheduleTask, setTaskOrder, renameCategoryEverywhere, setGroupDueDate };
}
