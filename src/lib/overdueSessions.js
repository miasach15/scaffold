import { addDays, dayBefore, getLocalToday, toISO } from "./dateHelpers";

const parseISO = (iso) => new Date(`${iso}T00:00:00`);
const nextDayISO = (iso) => toISO(addDays(parseISO(iso), 1));

// Joins an absorbed session's notes onto the target session's — the absorbed piece
// always comes FIRST, the target's own notes last. The session being absorbed is always
// the more-overdue one (planOverdueSessionReflow only ever absorbs into a day that's
// today or later), so it's the one that was actually due first; showing it after the
// target's own same-day content would read as "do today's own thing, then go back and
// do the older thing," backwards from the order they're actually meant to happen in.
// Skips re-appending content that's already present, so re-planning after a page
// refresh mid-run (see applyOverdueSessionOps) can't double it.
export const mergeAbsorbedNotes = (existingNotes, absorbedNotes) => {
  const existing = (existingNotes || "").trim();
  const absorbed = (absorbedNotes || "").trim();
  if (!absorbed) return existingNotes || null;
  if (!existing) return absorbed;
  if (existing.includes(absorbed)) return existingNotes;
  return `${absorbed}, ${existing}`;
};

// The actual per-series algorithm, shared by both Education sessions and "break it
// down" group steps below — given one assignment/project's own still-undone work
// sessions, its due date, and today, resolves every overdue one: shift it onto the
// nearest day before the due date that doesn't already have a session for this SAME
// series, or — only once every day in that window is already spoken for — absorb it
// into whatever's already on today instead. Mutates `working` in place (date/notes
// mutate as if already applied) so a second overdue session for the same series sees
// the first one's resolution rather than planning against stale state. Pushes planned
// operations onto `ops` as it goes.
function reflowSeries(working, dueISO, todayISO, ops) {
  const duePassed = dueISO <= todayISO;
  // Work never lands on the due date itself, same convention every scheduler in this
  // app already follows — so the shift window's last usable day is the day before.
  const maxWorkDay = duePassed ? todayISO : dayBefore(dueISO);

  // Resolve the oldest remaining overdue session for this task, one at a time, until
  // none are left — this is what makes two overdue sessions for the same task
  // process oldest-first: each pass re-reads `working` (already mutated by the
  // previous pass), so the loop naturally advances to the next-oldest.
  let guard = 0;
  while (guard++ < 200) {
    const overdue = working.filter((s) => !s.done && s.date < todayISO).sort((a, b) => a.date.localeCompare(b.date));
    if (overdue.length === 0) break;
    const target = overdue[0];

    if (duePassed) {
      const todaySession = working.find((s) => s.id !== target.id && s.date === todayISO);
      if (!todaySession) {
        ops.push({ type: "move", taskId: target.id, toDate: todayISO });
        target.date = todayISO;
      } else {
        ops.push({ type: "absorb", overdueTaskId: target.id, targetTaskId: todaySession.id, absorbedNotes: target.notes, absorbedCheckedSteps: target.checkedSteps });
        todaySession.notes = mergeAbsorbedNotes(todaySession.notes, target.notes);
        working.splice(working.indexOf(target), 1);
      }
      continue;
    }

    // Which of today..maxWorkDay already have a session for this task, split into
    // "done" (fixed in place, can't be displaced or landed on — the walk below steps
    // over these without touching them) and "not done" (can be pushed forward).
    const occupied = new Map();
    const doneDays = new Set();
    for (const s of working) {
      if (s.id === target.id || s.date < todayISO || s.date > maxWorkDay) continue;
      if (s.done) doneDays.add(s.date);
      else occupied.set(s.date, s);
    }

    let day = todayISO;
    let carrying = target;
    const chain = [];
    let foundFreeDay = false;
    while (day <= maxWorkDay) {
      if (doneDays.has(day)) {
        day = nextDayISO(day);
        continue;
      }
      if (!occupied.has(day)) {
        chain.push({ session: carrying, toDate: day });
        foundFreeDay = true;
        break;
      }
      chain.push({ session: carrying, toDate: day });
      carrying = occupied.get(day);
      day = nextDayISO(day);
    }

    if (foundFreeDay) {
      for (let i = chain.length - 1; i >= 0; i--) {
        const { session, toDate } = chain[i];
        ops.push({ type: "move", taskId: session.id, toDate });
        session.date = toDate;
      }
    } else {
      // Every day in the window is already taken (this project is already worked on
      // every single day between now and its due date) — absorb into today rather
      // than shift, since there's nowhere left to shift to.
      const todaySession = working.find((s) => s.id !== target.id && s.date === todayISO);
      if (todaySession) {
        ops.push({ type: "absorb", overdueTaskId: target.id, targetTaskId: todaySession.id, absorbedNotes: target.notes, absorbedCheckedSteps: target.checkedSteps });
        todaySession.notes = mergeAbsorbedNotes(todaySession.notes, target.notes);
        working.splice(working.indexOf(target), 1);
      } else {
        // Defensive fallback only — todaySession missing here would mean today was
        // free, which the walk above would already have caught.
        ops.push({ type: "move", taskId: target.id, toDate: todayISO });
        target.date = todayISO;
      }
    }
  }
}

// Pure planning pass — no Supabase calls, no side effects. Given every task and
// edu_item, works out what has to move or merge to clear every overdue, not-done work
// session — an Education session (`eduId` set) or a "break it down" project step
// (`groupId` set) alike — without ever putting two sessions for the same assignment/
// project on the same day UNLESS every other day between now and its due date is
// already spoken for. Returns a flat, already-ordered list of operations; apply them in
// order with applyOverdueSessionOps.
//
// Re-running this against whatever actually landed in the database (rather than
// blindly re-running a cached plan) is what makes an interrupted run self-correcting:
// a chain shift is planned last-link-first specifically so that at every point in an
// in-order apply, the day a session is moving to has already been vacated — so even a
// refresh mid-chain leaves a state with no date collisions, and replanning from there
// picks up exactly where it left off. An absorb is a plain update-then-delete;
// mergeAbsorbedNotes' "already there" check keeps a re-run from double-absorbing if a
// refresh lands between those two writes.
export function planOverdueSessionReflow(tasks, eduItems, todayISO = getLocalToday()) {
  const ops = [];
  const sessionsByEdu = new Map();
  const groupSeries = new Map(); // groupId -> { dueISO, sessions }
  for (const t of tasks) {
    if (t.eduId) {
      if (!sessionsByEdu.has(t.eduId)) sessionsByEdu.set(t.eduId, []);
      sessionsByEdu.get(t.eduId).push({ id: t.id, date: t.date, done: t.done, notes: t.notes, checkedSteps: t.checkedSteps });
    } else if (t.groupId) {
      if (!groupSeries.has(t.groupId)) groupSeries.set(t.groupId, { dueISO: t.groupDueDate, sessions: [] });
      groupSeries.get(t.groupId).sessions.push({ id: t.id, date: t.date, done: t.done, notes: t.notes, checkedSteps: t.checkedSteps });
    }
  }

  for (const item of eduItems) {
    // An assignment marked done has nothing left to reflow — without this, a session
    // nobody ever individually checked off (the assignment got marked done some other
    // way, or this is a leftover row from before it was) gets walked forward onto
    // today forever, one day at a time, with no due date left to stop it.
    if (item.done) continue;
    const working = sessionsByEdu.get(item.id);
    if (!working || working.length === 0) continue;
    const dueISO = item.dueDate || toISO(addDays(parseISO(todayISO), 7));
    reflowSeries(working, dueISO, todayISO, ops);
  }

  for (const { dueISO, sessions } of groupSeries.values()) {
    // A project with every step already done has nothing left to reflow — same
    // reasoning as item.done above, just inferred from the steps themselves since a
    // "break it down" project has no separate done flag of its own.
    if (sessions.every((s) => s.done)) continue;
    reflowSeries(sessions, dueISO || toISO(addDays(parseISO(todayISO), 7)), todayISO, ops);
  }

  return ops;
}

// Plans what happens when the student explicitly pushes ONE task forward by a day (the
// Dashboard "push to tomorrow" button) — for something she already knows she's not
// getting to tonight. This always means "work on it the next day," relative to TODAY —
// never the task's own date, and never its due date. Always lands on the very next day,
// no matter how full that day already is or whether anything else is scheduled there —
// the one exception is another not-done session for the exact same assignment/breakdown
// (matching eduId or groupId) already sitting on that day, which this absorbs into
// rather than stacking a second row for the same assignment on the same day. An
// already-overdue task lands back on TODAY first, not straight on tomorrow — nextDayISO
// of a date that's already days in the past is itself still in the past, which used to
// silently write an even-more-confusingly-dated, still-overdue date instead of actually
// catching it up to the present.
//
// `task` here is always the real underlying row (looked up by id), never a display-level
// override — an Education session or breakdown step's row on Dashboard always shows its
// OWN work day as `date` (already due or overdue by the time this button appears; see
// groupItems/eduSessionItems in DashboardView.jsx), so anchoring off TODAY instead of
// off `task.date` changes nothing for those in practice. What it does fix: a plain task
// only showing EARLY via the lead-window rule (not actually due yet) used to advance
// from its own future date instead, which silently pushed the due date itself forward a
// day — reading as "the deadline moved," not "I'll get to this tomorrow."
//
// Whatever subtask bullets (see StepNotes) were sitting on this session's notes carry
// forward with it, same as the automatic overnight reflow below (mergeAbsorbedNotes) —
// carrying something over is supposed to mean "I'll still get to this," not "throw away
// what I'd already written down about it." A plain move keeps its notes exactly as they
// were; an absorb merges them onto whatever's already on the target day instead of
// dropping them.
export function planPushTaskToNextDay(tasks, taskId) {
  const task = tasks.find((t) => t.id === taskId);
  if (!task || !task.date) return [];

  const isAssignmentWork = !!(task.eduId || task.groupId);
  const sameAssignment = (other) =>
    other.id !== task.id && !other.done &&
    ((task.eduId && other.eduId === task.eduId) || (task.groupId && other.groupId === task.groupId));

  const todayISO = getLocalToday();
  const toDate = task.date < todayISO ? todayISO : nextDayISO(todayISO);

  const existing = isAssignmentWork ? tasks.find((t) => t.date === toDate && sameAssignment(t)) : null;
  if (existing) return [{ type: "absorb", overdueTaskId: task.id, targetTaskId: existing.id, absorbedNotes: task.notes, absorbedCheckedSteps: task.checkedSteps }];
  return [{ type: "move", taskId: task.id, toDate }];
}

// Plans what happens when a breakdown step or Education work session finishes BEFORE
// its own scheduled day — getting ahead, not just catching up. The remaining not-done
// steps for that same assignment (matched by groupId or eduId) that were scheduled
// AFTER it each compact one slot earlier, taking over the slot the step before it in
// the sequence used to occupy (the one just-finished step's own slot becomes the first
// of those). A plain task (no groupId/eduId) or a step finished on or after its own
// scheduled day returns nothing — there's no "ahead of schedule" to collapse, and
// nothing else to shift. Returns `{taskId, fromDate, toDate}` so a caller can snapshot
// `fromDate` before applying, and put everything back exactly where it was if the
// completion itself gets undone (see App.jsx's requestStepDone/undoStepDone).
export function planEarlyCompletionShift(tasks, completedTaskId, todayISO) {
  const t = (tasks || []).find((x) => x.id === completedTaskId);
  if (!t || !t.date || t.date <= todayISO) return [];
  if (!t.groupId && !t.eduId) return [];
  const siblings = (tasks || [])
    .filter((x) => x.id !== t.id && !x.done && x.date && x.date > t.date && ((t.groupId && x.groupId === t.groupId) || (t.eduId && x.eduId === t.eduId)))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (siblings.length === 0) return [];
  const slots = [t.date, ...siblings.slice(0, -1).map((s) => s.date)];
  return siblings.map((s, i) => ({ taskId: s.id, fromDate: s.date, toDate: slots[i] }));
}

// Applies (or, with ops built from the OPPOSITE fromDate/toDate — see undoStepDone —
// reverses) a plan from planEarlyCompletionShift.
export async function applyEarlyCompletionShift(ops, setTaskDate) {
  for (const op of ops) await setTaskDate(op.taskId, op.toDate);
}

// Applies a plan from planOverdueSessionReflow in order. Keeps its own running notes
// and checked-steps per task id (rather than re-reading the `tasks` array, which stays
// fixed for the duration of this call) so two absorbs into the same session within one
// pass merge onto each other correctly instead of each overwriting the other's write.
export async function applyOverdueSessionOps(ops, tasks, { setTaskDate, setTaskNotes, setTaskCheckedSteps, removeTask }) {
  const notesById = new Map(tasks.map((t) => [t.id, t.notes]));
  const checkedStepsById = new Map(tasks.map((t) => [t.id, t.checkedSteps || []]));
  for (const op of ops) {
    if (op.type === "move") {
      await setTaskDate(op.taskId, op.toDate);
    } else {
      const current = notesById.get(op.targetTaskId);
      const merged = mergeAbsorbedNotes(current, op.absorbedNotes);
      if (merged !== current) {
        await setTaskNotes(op.targetTaskId, merged);
        notesById.set(op.targetTaskId, merged);
      }
      // A mini-step already checked off on the session being absorbed away has to stay
      // checked on the survivor — its own checked_steps entry otherwise simply vanishes
      // along with the row that tracked it, which is exactly what reads as "a step I
      // already checked off came back" the next time the merged note text renders as a
      // fresh, unchecked "Next: ..." line.
      const targetChecked = checkedStepsById.get(op.targetTaskId) || [];
      const absorbedChecked = op.absorbedCheckedSteps || [];
      const newlyChecked = absorbedChecked.filter((s) => !targetChecked.includes(s));
      if (newlyChecked.length > 0 && setTaskCheckedSteps) {
        const unioned = [...targetChecked, ...newlyChecked];
        await setTaskCheckedSteps(op.targetTaskId, unioned);
        checkedStepsById.set(op.targetTaskId, unioned);
      }
      await removeTask(op.overdueTaskId);
    }
  }
}
