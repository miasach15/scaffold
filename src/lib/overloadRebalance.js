import { addDays, dayBefore, toISO } from "./dateHelpers";

const parseISO = (iso) => new Date(`${iso}T00:00:00`);

// Same load accounting as distributeDatesByLoad/sessionMinutesByLoad (dateHelpers.js) —
// minutes, counting undone tasks and all events, falling back to the same default-length
// assumptions for anything with no estimate of its own. Only looks at today onward —
// anything in the past is planOverdueSessionReflow's job (overdueSessions.js), not this one.
function loadByDate(tasks, events, todayISO) {
  const load = {};
  (tasks || []).forEach((t) => {
    if (!t.date || t.done || t.date < todayISO) return;
    load[t.date] = (load[t.date] || 0) + (t.duration ?? 30);
  });
  (events || []).forEach((e) => {
    if (!e.date || e.date < todayISO) return;
    load[e.date] = (load[e.date] || 0) + (e.duration ?? 60);
  });
  return load;
}

// Pure planning pass, no side effects or Supabase calls — given everything currently
// scheduled and a per-day capacity (minutes, from the student's own usable-window
// setting), finds any day over capacity and, if an Education work session (never a
// fixed-time task, a one-off with its own real due date, or a "break it down" task's own
// step — see below) sits on it, works out whether moving ONE such session to a lighter
// day — still within its own allowed window, today through the day before its real
// deadline — would actually help. Only plans the move if a genuinely lighter day exists
// there; otherwise leaves it put rather than forcing a shuffle that doesn't help anyone.
// Plans at most one move per overloaded day per call — call again after applying (the
// reactive effect in App.jsx does, since it re-runs whenever tasks change) to keep
// resolving a day that's still over after one move.
//
// A plain Task's own "break it down" steps (tasks.groupId) are NOT eligible here, even
// though they used to be — once a step is scheduled on a specific day (by the breakdown
// itself, or by hand), it stays there even if the day later gets busy. Silently bumping
// it elsewhere read as the app losing track of its own plan, not as helpful
// load-balancing; Education's own work sessions keep this behavior since that's a
// separate, already-working system.
export function planOverloadRebalance(tasks, events, eduItems, capacityMinutes, todayISO, manualPins, blockedDates) {
  if (!capacityMinutes || capacityMinutes <= 0) return [];
  const load = loadByDate(tasks, events, todayISO);
  const eduDueById = new Map((eduItems || []).map((e) => [e.id, e.dueDate]));
  const ops = [];
  // Tracks destinations already handed out to a given assignment's sessions THIS call —
  // `tasks` itself never changes mid-loop, so without this, two different overloaded days
  // each moving a session from the SAME assignment couldn't see each other's pick and
  // could both land on the same day, doubling up the exact thing `occupied` below exists
  // to prevent.
  const plannedDatesByEduId = new Map();

  for (const date of Object.keys(load).sort()) {
    if (load[date] <= capacityMinutes) continue;

    // Never move a session off the one day it's guaranteed to be on — the day right
    // before its own deadline (see assessmentStudyDates' "always the night before, no
    // matter what" rule elsewhere). Without this, a crowded calendar could silently bump
    // that mandatory last session to some other day, breaking that guarantee the moment
    // it actually mattered. Also never move one sitting exactly where someone just
    // manually put it (see App.jsx's setTaskDateManual) — this pass reruns on every task
    // change, including the change a manual edit itself just made, so without this a
    // deliberately-chosen day it is picked immediately bumps it right back off, reading
    // as the date silently correcting itself to something else.
    const movable = (tasks || []).filter((t) => {
      if (!(t.date === date && !t.done && t.start == null && t.eduId)) return false;
      if (t.dateManual || (manualPins && manualPins.get(t.id) === t.date)) return false;
      const deadline = eduDueById.get(t.eduId);
      return !deadline || t.date !== dayBefore(deadline);
    });
    if (movable.length === 0) continue;

    // Move the biggest one first — one well-chosen move is more likely to actually bring
    // the day back under capacity than several small ones.
    movable.sort((a, b) => (b.duration ?? 30) - (a.duration ?? 30));
    const session = movable[0];
    const deadline = eduDueById.get(session.eduId);
    const lastWorkDay = deadline ? dayBefore(deadline) : toISO(addDays(parseISO(todayISO), 14));
    if (lastWorkDay < todayISO) continue; // the deadline's basically now — nowhere left to move it to

    // Other sessions for this same assignment already occupy their own days — never
    // land two sessions for the same thing on the same day.
    const occupied = new Set(
      (tasks || [])
        .filter((t) => t.id !== session.id && !t.done && t.eduId === session.eduId)
        .map((t) => t.date)
    );
    (plannedDatesByEduId.get(session.eduId) || []).forEach((d) => occupied.add(d));

    // Starts searching from the session's OWN current day, never from today — relieving
    // an overloaded day is "push the excess further out to a lighter day ahead," never
    // "pull it backward to an earlier, emptier one." Today being empty (everything else
    // already finished) isn't an invitation to silently show tomorrow's work as due
    // today; it only ever moves forward or spreads sideways among equally-distant days.
    let cursor = date;
    let bestDate = null;
    let bestLoad = Infinity;
    while (cursor <= lastWorkDay) {
      // A day the student's marked fully off-limits (see Calendar's long-press) is never
      // a destination — same exclude-outright treatment every other scheduler here gives
      // it, not just deprioritized alongside ordinary load.
      if (cursor !== date && !occupied.has(cursor) && !(blockedDates && blockedDates.has(cursor))) {
        const l = load[cursor] || 0;
        if (l < bestLoad) { bestLoad = l; bestDate = cursor; }
      }
      cursor = toISO(addDays(parseISO(cursor), 1));
    }

    const sessionMinutes = session.duration ?? 30;
    // Only move if the target day would genuinely still have room — moving the overload
    // onto an equally- or more-loaded day wouldn't fix anything, just relocate it.
    if (bestDate && bestLoad + sessionMinutes <= capacityMinutes) {
      ops.push({ taskId: session.id, fromDate: date, toDate: bestDate });
      load[date] -= sessionMinutes;
      load[bestDate] = (load[bestDate] || 0) + sessionMinutes;
      if (!plannedDatesByEduId.has(session.eduId)) plannedDatesByEduId.set(session.eduId, []);
      plannedDatesByEduId.get(session.eduId).push(bestDate);
    }
  }

  return ops;
}

// Applies a plan from planOverloadRebalance in order.
export async function applyOverloadRebalance(ops, setTaskDate) {
  for (const op of ops) await setTaskDate(op.taskId, op.toDate);
}
