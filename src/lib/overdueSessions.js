import { addDays, dayBefore, getLocalToday, toISO } from "./dateHelpers";
import { isUrgentSoon } from "./taskPriority";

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
function reflowSeries(working, dueISO, todayISO, ops, blockedDates) {
  const duePassed = dueISO <= todayISO;
  // Work never lands on the due date itself, same convention every scheduler in this
  // app already follows — so the shift window's last usable day is the day before.
  const maxWorkDay = duePassed ? todayISO : dayBefore(dueISO);

  if (duePassed) {
    // Resolve the oldest remaining overdue session for this task, one at a time, until
    // none are left — everything funnels onto or into today regardless of how many
    // there are, so there's no earlier/later relationship between them left to keep
    // straight once the due date itself has already passed.
    let guard = 0;
    while (guard++ < 200) {
      const overdue = working.filter((s) => !s.done && s.date < todayISO).sort((a, b) => a.date.localeCompare(b.date));
      if (overdue.length === 0) break;
      const target = overdue[0];
      const todaySession = working.find((s) => s.id !== target.id && s.date === todayISO);
      if (!todaySession) {
        ops.push({ type: "move", taskId: target.id, toDate: todayISO });
        target.date = todayISO;
      } else {
        ops.push({ type: "absorb", overdueTaskId: target.id, targetTaskId: todaySession.id, absorbedNotes: target.notes, absorbedCheckedSteps: target.checkedSteps });
        todaySession.notes = mergeAbsorbedNotes(todaySession.notes, target.notes);
        working.splice(working.indexOf(target), 1);
      }
    }
    return;
  }

  // Nothing to reflow if nothing in this series is actually overdue — a session
  // already sitting somewhere sensible in the future (an Assessment's own "week
  // before" window, say) isn't a problem this pass exists to fix, and laying the
  // whole queue out below doesn't know about that narrower window: left unguarded, it
  // happily "resolves" a perfectly fine series by yanking every session forward onto
  // the earliest open days starting from today, the moment this runs (on load, and
  // every midnight) and today happens to be earlier than where things already sit.
  const hasOverdue = working.some((s) => !s.done && s.date && s.date < todayISO);
  if (!hasOverdue) return;

  // Every not-done session for this series that belongs somewhere between today and
  // the due date — whether it's overdue already or already sitting in that window —
  // laid out together in ONE pass, in the exact order they're already in (earliest
  // date first), one to a day, skipping any day a done session has already claimed
  // (fixed in place, never displaced or landed on).
  //
  // This used to resolve one overdue session at a time instead — the single oldest
  // one, re-picked fresh after each move, same as the duePassed branch above — which
  // interleaved them: each newly-placed session took over today's one slot and bumped
  // whatever had just landed there back a day, and repeating that for every overdue
  // session in a series could fully reverse their order by the end — a LATER step
  // (e.g. "write the essay using the doc name") landing before an EARLIER one it
  // actually depends on (e.g. "name the doc"). Laying every one of them out together
  // up front, in their original order, can't do that: whichever was scheduled first
  // always gets whichever slot comes first.
  // A not-yet-overdue session the student herself deliberately moved (see
  // setTaskDueDate/dateManual) is never swept up into this layout just because some
  // OTHER session in the same series is overdue — e.g. moving "Film NYC shots" off a
  // day she'll be traveling shouldn't get undone the moment some other step in the
  // same project needs reflowing. Still counts as occupying its own day, same as a
  // done session does, so nothing else lands on it. One that's manual but has ITSELF
  // gone overdue isn't protected — it still needs the same resolution anything else
  // overdue gets, manual or not.
  const manual = working.filter((s) => !s.done && s.dateManual && s.date && s.date >= todayISO);
  const manualIds = new Set(manual.map((s) => s.id));
  const queue = working.filter((s) => !s.done && s.date && s.date <= maxWorkDay && !manualIds.has(s.id)).sort((a, b) => a.date.localeCompare(b.date));
  if (queue.length === 0) return;

  const claimedDays = new Set([
    ...working.filter((s) => s.done && s.date >= todayISO && s.date <= maxWorkDay).map((s) => s.date),
    ...manual.map((s) => s.date),
  ]);
  const allSlots = [];
  for (let day = todayISO; day <= maxWorkDay; day = nextDayISO(day)) {
    if (!claimedDays.has(day)) allSlots.push(day);
  }
  // A day the student's marked fully off-limits (see Calendar's long-press) is excluded
  // outright, same as every other scheduler here — unless that would leave nothing to
  // actually resolve this overdue work onto, in which case falling back to using it
  // anyway beats silently leaving the session stuck in the past forever.
  const openSlots = blockedDates && blockedDates.size > 0 ? allSlots.filter((d) => !blockedDates.has(d)) : allSlots;
  const slots = openSlots.length > 0 ? openSlots : allSlots;

  // Every day in the window is already taken — not enough slots for the whole queue.
  // The oldest ones beyond capacity absorb into whichever session ends up on today
  // (the first one that DOES get a real slot) rather than shifting, since there's
  // nowhere left to shift to — same "pile into today" fallback a single overdue
  // session already got. Absorbed oldest-last so the merged notes still read in their
  // original order (oldest first, the target's own original content last — see
  // mergeAbsorbedNotes).
  const overflow = Math.max(0, queue.length - slots.length);
  for (let i = overflow - 1; i >= 0; i--) {
    const absorbed = queue[i];
    const target = queue[overflow];
    ops.push({ type: "absorb", overdueTaskId: absorbed.id, targetTaskId: target.id, absorbedNotes: absorbed.notes, absorbedCheckedSteps: absorbed.checkedSteps });
    target.notes = mergeAbsorbedNotes(target.notes, absorbed.notes);
    working.splice(working.indexOf(absorbed), 1);
  }

  // Applied last-slot-first — moving the latest-scheduled one first always vacates the
  // day the next-latest one needs, so at every point in an in-order apply, the day a
  // session is moving to has already been cleared. No transient collision even if a
  // refresh lands mid-apply, same invariant a chain shift always kept.
  for (let i = queue.length - 1; i >= overflow; i--) {
    const s = queue[i];
    const slot = slots[i - overflow];
    if (s.date !== slot) {
      ops.push({ type: "move", taskId: s.id, toDate: slot });
      s.date = slot;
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
export function planOverdueSessionReflow(tasks, eduItems, todayISO = getLocalToday(), blockedDates) {
  const ops = [];
  const sessionsByEdu = new Map();
  const groupSeries = new Map(); // groupId -> { dueISO, sessions }
  for (const t of tasks) {
    if (t.eduId) {
      if (!sessionsByEdu.has(t.eduId)) sessionsByEdu.set(t.eduId, []);
      sessionsByEdu.get(t.eduId).push({ id: t.id, date: t.date, done: t.done, notes: t.notes, checkedSteps: t.checkedSteps, dateManual: t.dateManual });
    } else if (t.groupId) {
      if (!groupSeries.has(t.groupId)) groupSeries.set(t.groupId, { dueISO: t.groupDueDate, sessions: [] });
      groupSeries.get(t.groupId).sessions.push({ id: t.id, date: t.date, done: t.done, notes: t.notes, checkedSteps: t.checkedSteps, dateManual: t.dateManual });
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
    reflowSeries(working, dueISO, todayISO, ops, blockedDates);
  }

  for (const { dueISO, sessions } of groupSeries.values()) {
    // A project with every step already done has nothing left to reflow — same
    // reasoning as item.done above, just inferred from the steps themselves since a
    // "break it down" project has no separate done flag of its own.
    if (sessions.every((s) => s.done)) continue;
    reflowSeries(sessions, dueISO || toISO(addDays(parseISO(todayISO), 7)), todayISO, ops, blockedDates);
  }

  return ops;
}

// Plans what happens when the student explicitly pushes ONE task forward by a day (the
// Dashboard "push to tomorrow" button) — for something she already knows she's not
// getting to tonight. Always lands on the day AFTER wherever it's currently sitting, no
// matter how full that day already is or whether anything else is scheduled there — the
// one exception is another not-done session for the exact same assignment/breakdown
// (matching eduId or groupId) already sitting on that day, which this absorbs into
// rather than stacking a second row for the same assignment on the same day. An
// already-overdue task lands back on TODAY first, not straight on tomorrow — nextDayISO
// of a date that's already days in the past is itself still in the past, which used to
// silently write an even-more-confusingly-dated, still-overdue date instead of actually
// catching it up to the present.
//
// Only ever called on something genuinely urgent soon (due today/tomorrow/overdue) —
// Dashboard hides this button for a plain task still only showing early via the
// generous lead-window rule, before it reads as urgent (see DashboardView.jsx), since
// nudging THAT one by a day could jump its due date somewhere confusing. Once it IS
// urgent-soon, advancing from its own date is exactly "push this out one more day" —
// due tomorrow moves to the day after, not a no-op that silently does nothing.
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
  const toDate = task.date < todayISO ? todayISO : nextDayISO(task.date);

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

// Plans the bulk reschedule for the weekly stress check-in (see StressCheckInModal) —
// answering "overwhelmed" pushes everything NOT genuinely urgent off of today's plate
// onto whichever day ahead is already lightest, instead of leaving the full original
// pile sitting there. Only ever touches today's own not-done items; an Education
// session or breakdown step scheduled for some OTHER day is left exactly where it is —
// this is "today feels like too much," not a full-calendar reshuffle. Never pushes
// anything past its own real deadline (a plain task's dueDate, a breakdown's
// groupDueDate, or the parent assignment's dueDate for an Education session) — least of
// all past tomorrow for anything within a day or two of being due, which isUrgentSoon
// already protects by leaving it untouched entirely.
export function planStressLighten(tasks, eduItems, todayISO, blockedDates) {
  const eduDueById = new Map((eduItems || []).map((e) => [e.id, e.dueDate]));
  const windowEnd = toISO(addDays(parseISO(todayISO), 6));
  const loadByDate = {};
  (tasks || []).forEach((t) => {
    if (!t.date || t.done) return;
    loadByDate[t.date] = (loadByDate[t.date] || 0) + (t.duration ?? 30);
  });

  const ops = [];
  const todays = (tasks || []).filter((t) => !t.done && t.date === todayISO);
  for (const t of todays) {
    const dueISO = t.groupId ? t.groupDueDate : t.eduId ? eduDueById.get(t.eduId) : t.dueDate;
    if (isUrgentSoon(dueISO || t.date, todayISO)) continue;

    const ceiling = dueISO ? dayBefore(dueISO) : windowEnd;
    const cap = ceiling < windowEnd ? ceiling : windowEnd;
    if (cap <= todayISO) continue; // no room to push without crossing its own deadline

    let best = null;
    let bestLoad = Infinity;
    for (let cursor = nextDayISO(todayISO); cursor <= cap; cursor = nextDayISO(cursor)) {
      // A day marked fully off-limits (see Calendar's long-press) is never a destination
      // here either — this is a "spread today's own load out," not "ignore what she's
      // blocked," pass.
      if (blockedDates && blockedDates.has(cursor)) continue;
      const l = loadByDate[cursor] || 0;
      if (l < bestLoad) { bestLoad = l; best = cursor; }
    }
    if (!best) continue;

    ops.push({ type: "move", taskId: t.id, toDate: best });
    loadByDate[t.date] = (loadByDate[t.date] || 0) - (t.duration ?? 30);
    loadByDate[best] = (loadByDate[best] || 0) + (t.duration ?? 30);
  }
  return ops;
}

// Applies a plan from planStressLighten.
export async function applyStressLighten(ops, setTaskDate) {
  for (const op of ops) await setTaskDate(op.taskId, op.toDate);
}
