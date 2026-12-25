import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Flame, GripVertical, NotebookPen, Play, SkipForward } from "lucide-react";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { BORDER, CARD, CARD_SHADOW, FIELD_TINT, INK, MUTED, PRIMARY_DARK, PRIMARY_ON_FILL, PRIMARY_TEXT_ON_TINT, PRIMARY_TINT, SURFACE, TONE, serifFont } from "../../lib/constants";
import { ghostBtn, primaryBtn } from "../../lib/styles";

// The page's own header (greeting/date) stays flat — no card, just sitting on the
// page's background. "Today's steps" below it is the one real card on the page (see
// dv-hero) — the hierarchy reads as "this section is the point," everything else flat.
const flatSection = { background: "transparent", border: "none", borderRadius: 0, boxShadow: "none" };
import { addDays, currentStreak as habitStreak, decimalToTimeLabel, defaultLeadDays, formatDuration, formatShortDate, inLeadWindow, pad, toISO } from "../../lib/dateHelpers";
import { compareTaskPriority, effectiveRank, isStalePlainTask, isUrgentSoon, pinnedRankBetween, staleSessionCount, STALE_SESSION_THRESHOLD } from "../../lib/taskPriority";
import UrgencyBadge from "../shared/UrgencyBadge";
import Checkbox from "../shared/Checkbox";
import { EmptyState } from "../shared/Misc";
import FreehandIcon from "../shared/FreehandIcon";
import BrainDumpModal from "./BrainDumpModal";
import GettingStartedModal from "./GettingStartedModal";
import WorkTitle from "../shared/WorkTitle";
import StrikeThrough from "../shared/StrikeThrough";
import StepNotes from "../shared/StepNotes";
import { remainingNoteSteps } from "../../lib/stepNotes";
import Confetti from "../shared/Confetti";
import Skeleton from "../shared/Skeleton";

// A timed task/event row in "Today's Scaffolded Steps" — a colored timeline dot (solid
// for the first/soonest item, a paler ring for the rest) connected by a line down to the
// next row, per category color. Figma's dashboard mockup carries this same treatment.
function TimelineRow({ item, col, isFirst, isLast, isPast, onCheckOffNoteStep }) {
  return (
    <div style={{ display: "flex", gap: 12, paddingBottom: isLast ? 0 : 14, opacity: isPast ? 0.45 : 1 }}>
      <div style={{ width: 62, fontSize: 11.5, color: MUTED, flexShrink: 0, paddingTop: 8 }}>{decimalToTimeLabel(item.start)}</div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 10, flexShrink: 0 }}>
        <div style={{ width: 10, height: 10, borderRadius: "50%", flexShrink: 0, marginTop: 8, background: isPast ? "transparent" : isFirst ? col.accent : "#fff", border: isPast ? `1.5px solid ${BORDER}` : isFirst ? "none" : `1.5px solid ${col.border}` }} />
        {!isLast && <div style={{ flex: 1, width: 1.5, background: col.border, marginTop: 2 }} />}
      </div>
      <div style={{ flex: 1, background: "transparent", borderRadius: 10, padding: "8px 12px", minWidth: 0 }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: MUTED, textTransform: "uppercase" }}>{item.category}</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          <WorkTitle title={item.title} mutedColor={MUTED} />
        </div>
        <StepNotes notes={item.notes} title={item.title} taskId={item.id} checkedSteps={item.checkedSteps} onCheckOffStep={onCheckOffNoteStep ? (step) => onCheckOffNoteStep(item.id, step) : undefined} />
      </div>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export default function DashboardView({ profile, events, tasks, habits, eduItems, goals, loading, onSetHabitDone, onToggleDone, setView, onSelectDay, onStartFocus, onAddTask, onPushTomorrow, onReorderTasks, autoOpenBrainDump, onAutoOpenBrainDumpHandled, hasActiveFocusSession, focusSlotRef, onCheckOffStep, onCheckOffNoteStep, onOpenWhatsInTheWay, goalActionChips, goalMilestoneChips, onToggleGoalChip, onReorderGoalChip }) {
  const CATEGORY_COLORS = useCategoryColors();
  // Reordering "Anytime today" uses pointer events, not native HTML5 drag-and-drop —
  // native drag doesn't work at all on touch in most mobile browsers, and gives no
  // feedback on where a card will land until you actually release it. This tracks the
  // dragged row's live position as the pointer moves and reflows the list immediately;
  // the new order is only persisted (via onReorderTasks) once, on release.
  const [draggingId, setDraggingId] = useState(null);
  const [liveOrder, setLiveOrder] = useState(null); // ids in their current on-screen order, only while dragging
  // "Anytime today" stays a glance, not a wall — capped at UNTIMED_VISIBLE_CAP unless
  // expanded. A must-show item (overdue/due today/tomorrow/the day after, or a
  // breakdown's own row — always real current work) is never one of the ones the cap
  // trims off; it only ever limits how many less-pressing items pad the list out
  // alongside them.
  const [untimedExpanded, setUntimedExpanded] = useState(false);
  // "Looking ahead" (right column, below Habits) opens at a 3-day glance, same
  // show-more idea as "Anytime today" above — full week only once asked for.
  const [upcomingExpanded, setUpcomingExpanded] = useState(false);
  // Which date chip is open, if any — null means just the dates show, no list under
  // them. Picking the same one again closes it; picking a different one swaps to it.
  const [selectedUpcomingDay, setSelectedUpcomingDay] = useState(null);
  // "Anytime today" has no justDone-style lingering (see TodaySection) — a done item
  // drops out of todaysUntimed the instant it's done, so without this the checkbox's
  // own pop/tick-draw/strike-through would never get to actually play: the row (and its
  // Checkbox) would already be unmounted before the animation's first frame. This holds
  // the real onToggleDone/onCheckOffStep call back just long enough for that small win
  // to play out, with the row still sitting right where it was the whole time.
  const [pendingDoneIds, setPendingDoneIds] = useState(() => new Set());
  const ROW_WIN_MS = 340;
  const completeWithWinAnimation = (id, commit) => {
    if (pendingDoneIds.has(id)) return;
    setPendingDoneIds((ids) => new Set(ids).add(id));
    setTimeout(() => {
      commit();
      setPendingDoneIds((ids) => { const next = new Set(ids); next.delete(id); return next; });
    }, ROW_WIN_MS);
  };
  const dragRef = useRef(null); // mutable { id, order, grabOffsetY } for the active gesture, so the move/up listeners don't need to resubscribe on every reflow
  const rowElsRef = useRef({}); // task id -> row DOM node, for hit-testing during drag
  // Every OTHER row's bounding-rect top right before a reorder actually happens, so the
  // layout effect below can animate each one in from where it WAS instead of just
  // snapping to its new slot (a "FLIP" — see apple-design's momentum/continuity notes).
  const prevRowRectsRef = useRef({});
  const onReorderTasksRef = useRef(onReorderTasks);
  onReorderTasksRef.current = onReorderTasks;
  // handleUp (set up once, below) needs each item's full data and today's date to
  // compute the dropped item's new pinned rank — refs so it always reads the latest
  // render's values instead of whatever was captured when the effect first ran.
  const untimedByIdRef = useRef(new Map());
  const todayISORef = useRef(null);

  // Same pointer-based drag-and-FLIP scheme as "Anytime today" above, kept as its own
  // separate state/refs rather than sharing — the Goals section is a different list in a
  // different column, and persists through a different table (see onReorderGoalChip /
  // dashboardOrderIndex in useGoals) than tasks' order_index.
  const [draggingGoalId, setDraggingGoalId] = useState(null);
  const [liveGoalOrder, setLiveGoalOrder] = useState(null);
  const goalDragRef = useRef(null);
  const goalRowElsRef = useRef({});
  const prevGoalRowRectsRef = useRef({});
  const goalItemsByIdRef = useRef(new Map());
  const onReorderGoalChipRef = useRef(onReorderGoalChip);
  onReorderGoalChipRef.current = onReorderGoalChip;

  useEffect(() => {
    const handleMove = (e) => {
      const cur = goalDragRef.current;
      if (!cur) return;
      const y = e.clientY;
      const others = cur.order.filter((id) => id !== cur.id);
      let insertAt = others.length;
      for (let i = 0; i < others.length; i++) {
        const el = goalRowElsRef.current[others[i]];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (y < rect.top + rect.height / 2) { insertAt = i; break; }
      }
      others.splice(insertAt, 0, cur.id);
      if (others.length !== cur.order.length || !others.every((id, i) => id === cur.order[i])) {
        const rects = {};
        others.forEach((id) => {
          if (id === cur.id) return;
          const el = goalRowElsRef.current[id];
          if (el) rects[id] = el.getBoundingClientRect().top;
        });
        prevGoalRowRectsRef.current = rects;
        cur.order = others;
        setLiveGoalOrder(others);
      }
      const draggedEl = goalRowElsRef.current[cur.id];
      if (draggedEl) {
        draggedEl.style.transform = "";
        const flowTop = draggedEl.getBoundingClientRect().top;
        draggedEl.style.transform = `translateY(${y - cur.grabOffsetY - flowTop}px)`;
      }
    };
    const handleUp = () => {
      const cur = goalDragRef.current;
      if (cur) {
        const el = goalRowElsRef.current[cur.id];
        if (el) { el.style.transition = ""; el.style.transform = ""; el.style.zIndex = ""; }
      }
      goalDragRef.current = null;
      setDraggingGoalId(null);
      setLiveGoalOrder(null);
      if (!cur) return;
      const idx = cur.order.indexOf(cur.id);
      const byId = goalItemsByIdRef.current;
      const prevItem = idx > 0 ? byId.get(cur.order[idx - 1]) : null;
      const nextItem = idx < cur.order.length - 1 ? byId.get(cur.order[idx + 1]) : null;
      const today = todayISORef.current;
      const prevRank = prevItem ? effectiveRank(prevItem, today) : null;
      const nextRank = nextItem ? effectiveRank(nextItem, today) : null;
      const newRank = pinnedRankBetween(prevRank, nextRank);
      const droppedChip = byId.get(cur.id)?.goalChip;
      if (droppedChip) onReorderGoalChipRef.current?.(droppedChip, newRank);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, []);

  useLayoutEffect(() => {
    if (!liveGoalOrder) return;
    const prevRects = prevGoalRowRectsRef.current;
    liveGoalOrder.forEach((id) => {
      if (id === draggingGoalId) return;
      const el = goalRowElsRef.current[id];
      const prevTop = prevRects[id];
      if (!el || prevTop == null) return;
      const newTop = el.getBoundingClientRect().top;
      const delta = prevTop - newTop;
      if (!delta) return;
      el.style.transition = "none";
      el.style.transform = `translateY(${delta}px)`;
      // eslint-disable-next-line no-unused-expressions
      el.offsetHeight;
      el.style.transition = "transform 180ms ease";
      el.style.transform = "";
    });
  }, [liveGoalOrder, draggingGoalId]);

  useEffect(() => {
    const handleMove = (e) => {
      const cur = dragRef.current;
      if (!cur) return;
      const y = e.clientY;
      const others = cur.order.filter((id) => id !== cur.id);
      let insertAt = others.length;
      for (let i = 0; i < others.length; i++) {
        const el = rowElsRef.current[others[i]];
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (y < rect.top + rect.height / 2) { insertAt = i; break; }
      }
      others.splice(insertAt, 0, cur.id);
      if (others.length !== cur.order.length || !others.every((id, i) => id === cur.order[i])) {
        const rects = {};
        others.forEach((id) => {
          if (id === cur.id) return;
          const el = rowElsRef.current[id];
          if (el) rects[id] = el.getBoundingClientRect().top;
        });
        prevRowRectsRef.current = rects;
        cur.order = others;
        setLiveOrder(others);
      }
      // The dragged row follows the pointer 1:1, respecting where it was actually
      // grabbed (apple-design §2) — recomputed fresh against the row's CURRENT flow
      // position every move (not a fixed drag-start baseline), so a mid-drag reorder
      // above never causes it to visually jump.
      const draggedEl = rowElsRef.current[cur.id];
      if (draggedEl) {
        draggedEl.style.transform = ""; // measure its flow position, not wherever last frame's transform put it
        const flowTop = draggedEl.getBoundingClientRect().top;
        draggedEl.style.transform = `translateY(${y - cur.grabOffsetY - flowTop}px)`;
      }
    };
    const handleUp = () => {
      const cur = dragRef.current;
      if (cur) {
        const el = rowElsRef.current[cur.id];
        if (el) { el.style.transition = ""; el.style.transform = ""; el.style.zIndex = ""; }
      }
      dragRef.current = null;
      setDraggingId(null);
      setLiveOrder(null);
      if (!cur) return;
      // Only the ONE item that actually got dragged needs a persisted position — its
      // neighbors' own relative order never changed, so nothing else gets touched (see
      // pinnedRankBetween in taskPriority.js). Its new rank is computed from whichever
      // two items it landed between in THIS gesture's final order, whatever those
      // happen to be (auto-sorted, or pinned from an earlier drag of their own).
      const idx = cur.order.indexOf(cur.id);
      const byId = untimedByIdRef.current;
      const prevItem = idx > 0 ? byId.get(cur.order[idx - 1]) : null;
      const nextItem = idx < cur.order.length - 1 ? byId.get(cur.order[idx + 1]) : null;
      const today = todayISORef.current;
      const prevRank = prevItem ? effectiveRank(prevItem, today) : null;
      const nextRank = nextItem ? effectiveRank(nextItem, today) : null;
      const newRank = pinnedRankBetween(prevRank, nextRank);
      onReorderTasksRef.current?.(cur.id, newRank);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, []);

  // The "play" half of FLIP: right after liveOrder changes (so after React has already
  // reflowed every row into its new slot, but before the browser paints), snap each
  // non-dragged row back to where it visually WAS, then transition it to its real
  // (identity) position — it reads as sliding into place instead of teleporting there.
  useLayoutEffect(() => {
    if (!liveOrder) return;
    const prevRects = prevRowRectsRef.current;
    liveOrder.forEach((id) => {
      if (id === draggingId) return; // the dragged row is handled separately, via direct pointer tracking above
      const el = rowElsRef.current[id];
      const prevTop = prevRects[id];
      if (!el || prevTop == null) return;
      const newTop = el.getBoundingClientRect().top;
      const delta = prevTop - newTop;
      if (!delta) return;
      el.style.transition = "none";
      el.style.transform = `translateY(${delta}px)`;
      // Forces a reflow so the browser registers the starting transform above before
      // animating away from it.
      // eslint-disable-next-line no-unused-expressions
      el.offsetHeight;
      el.style.transition = "transform 180ms ease";
      el.style.transform = "";
    });
  }, [liveOrder, draggingId]);

  const todayISO = toISO(new Date());

  // A goal action can surface here before it's actually due — same early-and-carries-
  // forward treatment a plain due-dated task already gets below (see todaysUntimed) —
  // rather than staying invisible until its own due date arrives. It still competes for
  // one of the shared "Anytime today" slots (see UNTIMED_VISIBLE_CAP below), so this
  // can't flood the list; it just means a goal action doesn't need to wait its turn the
  // way the old due-or-overdue-only filter forced it to.
  // A milestone's own deadline is different — it's a real deadline, not a day-to-day
  // step, so it keeps the old due-or-overdue-only rule (see dueGoalMilestones below). It
  // also has no independently-settable "done" (derived from its actions), so its row
  // just opens Goals rather than offering a checkbox that would silently no-op.
  // Only a single undone action per goal shows at once — same "one row, work through it
  // in order" idea as a task breakdown's own group row above. The next action for that
  // goal only appears once this one is checked off, instead of every goal action for the
  // same goal landing on the list at the same time.
  // Which one is "next" is picked by sequence — goalActionChips already comes through in
  // milestone-then-action order (see App.jsx's dueChips) — never by whichever happens to
  // have the earliest scheduled date. An action's own date can lag behind where it sits
  // in the list (not yet auto-scheduled, or nudged out of order by a redistribute), and
  // picking by date let a later step jump the queue ahead of an earlier, still-undone one.
  // Same "one row per goal" rule applies across milestones AND actions together, not
  // just within each kind on its own — a goal whose milestone deadline lands today used
  // to still also show its next action as a SECOND row for the exact same goal. A
  // milestone is the real deadline, so it wins; that goal's action row waits its turn,
  // same as any other action behind an already-showing one for its own goal.
  const dueGoalMilestonesRaw = (goalMilestoneChips || []).filter((c) => !c.done && c.date && c.date <= todayISO).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
  const nextGoalMilestoneByGoal = new Map();
  dueGoalMilestonesRaw.forEach((c) => {
    if (!nextGoalMilestoneByGoal.has(c.goalId)) nextGoalMilestoneByGoal.set(c.goalId, c);
  });
  const dueGoalMilestones = Array.from(nextGoalMilestoneByGoal.values());
  const milestoneGoalIds = new Set(dueGoalMilestones.map((c) => c.goalId));
  const dueGoalActionsRaw = (goalActionChips || []).filter((c) => !c.done && c.date && !milestoneGoalIds.has(c.goalId));
  const nextGoalActionByGoal = new Map();
  dueGoalActionsRaw.forEach((c) => {
    if (!nextGoalActionByGoal.has(c.goalId)) nextGoalActionByGoal.set(c.goalId, c);
  });
  const dueGoalActions = Array.from(nextGoalActionByGoal.values());
  // Folded into "Anytime today" as plain rows (not a separate labeled section) — same
  // synthetic-item trick TodaySection already uses to merge goal chips into its own
  // unified list. `goalKind` distinguishes the two for the checkbox handler below. Shown
  // in its own "Goals" section (right column) rather than mixed into "Anytime today" —
  // sorted by compareTaskPriority same as everywhere else, just among themselves.
  // orderIndex/orderSetDate carry each chip's own dashboardOrderIndex/dashboardOrderSetDate
  // (see useGoals) onto the synthetic row — same fields effectiveRank already reads for
  // a dragged task, so a drag here slots into the exact same sort as everything else,
  // just among these goal items only (isGoalItem is true for all of them, so the tier it
  // adds is the same constant on both sides of every comparison below).
  const goalUntimedItems = [
    ...dueGoalMilestones.map((c) => ({ id: `goal-${c.id}`, title: c.title, date: c.date, duration: null, notes: null, category: c.category, isGoalItem: true, goalKind: "milestone", goalChip: c, orderIndex: c.dashboardOrderIndex, orderSetDate: c.dashboardOrderSetDate })),
    // `c.date` is the work-window-open day (can be earlier than the real due date for
    // a multi-day action) — the row's own urgency badge shows `c.dueDate` instead (see
    // App.jsx's dueChips), so it never claims "Carried over"/"Due X" against a day that
    // isn't actually the action's deadline.
    ...dueGoalActions.map((c) => ({ id: `goal-${c.id}`, title: c.title, date: c.date, dueDate: c.dueDate, duration: null, notes: null, category: c.category, isGoalItem: true, goalKind: "action", goalChip: c, orderIndex: c.dashboardOrderIndex, orderSetDate: c.dashboardOrderSetDate })),
  ].sort((a, b) => compareTaskPriority(a, b, todayISO));
  const goalItemsById = new Map(goalUntimedItems.map((g) => [g.id, g]));
  goalItemsByIdRef.current = goalItemsById;
  const displayGoalItems = liveGoalOrder ? liveGoalOrder.map((id) => goalItemsById.get(id)).filter(Boolean) : goalUntimedItems;
  const startGoalDrag = (id) => (e) => {
    if (!onReorderGoalChip) return;
    e.preventDefault();
    const order = goalUntimedItems.map((g) => g.id);
    const el = goalRowElsRef.current[id];
    const grabOffsetY = el ? e.clientY - el.getBoundingClientRect().top : 0;
    goalDragRef.current = { id, order, grabOffsetY };
    setDraggingGoalId(id);
    setLiveGoalOrder(order);
  };

  // Tasks always come first and are ordered by how urgent they are — a timed task is
  // more pressing the sooner today it's due, so those sort by start time ascending;
  // untimed ones (no fixed slot, so nothing to rank them against each other by) follow
  // after. Events are fixed appointments, not something to act on, so they're kept as
  // their own list below the tasks rather than interleaved by time with them.
  const todaysTimedTasks = tasks.filter((t) => t.date === todayISO && t.start != null && !t.done && !t.groupId && !t.eduId).sort((a, b) => a.start - b.start);
  // A "break it down" project collapses to ONE row here — same as an Education work
  // session below (eduSessionItems) — and only once its earliest still-undone step is
  // actually due today or already overdue, never days ahead of its own scheduled work
  // day. Before, this showed the project's next step every single day it was active,
  // regardless of that step's own date — which read as "why is this here, it's not due
  // until Friday" the moment you checked the breakdown's own per-step dates on Tasks.
  const activeGroupSteps = {};
  tasks.forEach((t) => {
    if (!t.groupId || t.done) return;
    (activeGroupSteps[t.groupId] ||= []).push(t);
  });
  const groupItems = Object.values(activeGroupSteps)
    .map((steps) => steps.filter((s) => s.date && s.date <= todayISO).sort((a, b) => (a.date || "").localeCompare(b.date || "")))
    .filter((due) => due.length > 0)
    // Every step already due or overdue is still shown — postponing several onto today
    // never hides the rest — but as ONE row, not a pile of identical rows for the same
    // assignment. The earliest-due one leads (checkbox, due badge, Start); any others
    // ride along as extraDueSteps, rendered as their own small checkable lines under it
    // (see the row renderer) instead of duplicating the whole row's chrome.
    .map(([lead, ...extraDueSteps]) => {
      const carriedOver = !!lead.date && lead.date < todayISO;
      const dueDate = lead.groupDueDate || lead.date;
      return { ...lead, date: dueDate, dueDate, carriedOver, extraDueSteps };
    });
  // Same idea for Education work sessions ("Work on X"/"Study X") — only the most
  // recent due-or-overdue, still-undone session per assignment shows, never a pile of
  // rows with the same title for every day that slipped by.
  // A session whose assignment is already done (marked complete directly, or every
  // session finishing auto-completes it — see App.jsx's setTaskDone) shouldn't keep
  // showing as something to do just because that one particular session row never got
  // individually checked off.
  const doneEduIds = new Set((eduItems || []).filter((e) => e.done).map((e) => e.id));
  const activeEduSessions = {};
  tasks.forEach((t) => {
    if (!t.eduId || t.groupId || t.done || doneEduIds.has(t.eduId)) return;
    (activeEduSessions[t.eduId] ||= []).push(t);
  });
  const eduSessionItems = Object.values(activeEduSessions)
    .map((sessions) => sessions.filter((t) => t.date && t.date <= todayISO).sort((a, b) => a.date.localeCompare(b.date)))
    .filter((due) => due.length > 0)
    // Same reasoning as groupItems above — every session already due or overdue shows,
    // not just the earliest one, but as ONE row with the rest as extraDueSteps rather
    // than a pile of rows for the same assignment.
    .map(([lead, ...extraDueSteps]) => {
      const parent = (eduItems || []).find((e) => e.id === lead.eduId);
      // Same swap as groupItems above — the session's own work day picked it, but the
      // assignment/test's real due date is what the row sorts and shows a badge by. A
      // flexible deadline (see Education's "This deadline can move if it needs to") sorts
      // as if it were a day later than it really is, so it doesn't outrank an equally-close
      // fixed deadline — sortDate is separate from date so the badge itself still shows the
      // real due date, not the nudged one.
      const dueDate = parent?.dueDate || lead.date;
      const sortDate = parent?.flexible ? toISO(addDays(new Date(dueDate + "T00:00:00"), 1)) : dueDate;
      return { ...lead, date: dueDate, sortDate, extraDueSteps };
    });
  // A plain due-dated task (no AI breakdown, not from Education, not recurring)
  // doesn't just sit invisible until the exact day it's due — same mechanism a
  // Homework item already gets (a reminder every day until it's actually done, not
  // just a ping the night before): it surfaces within its lead window, same as
  // TodaySection's own taskItems. And once its due date has passed without being
  // done, it carries forward onto today instead of vanishing on a date that's
  // scrolled by, matching the same treatment Calendar gives an overdue item. Either
  // way it lands in "Anytime today," since a specific time slot from its original day
  // doesn't apply once it's showing early or carried over.
  //
  // One thing the lead window alone doesn't cover: once the carry-over arrow has
  // explicitly pushed a task forward (its `date` no longer matches its frozen
  // `dueDate`), it must stop showing today even if today still falls within the
  // original due date's lead window — the whole point of pushing it was "not
  // today," and the automatic lead-window surfacing would otherwise silently bring
  // it right back the moment you tried to make it go away.
  const todaysUntimed = [
    ...tasks.filter((t) => t.date === todayISO && t.start == null && !t.done && !t.groupId && !t.eduId),
    ...tasks.filter((t) => {
      if (t.done || t.groupId || t.eduId || t.isRecurring || !t.date || t.date === todayISO) return false;
      if (t.date < todayISO) return true;
      if (t.dueDate && t.date !== t.dueDate) return false;
      return inLeadWindow(t.dueDate ?? t.date, defaultLeadDays(t), t.done);
    }),
    ...groupItems,
    ...eduSessionItems,
    // Goal items are their own section (right column) now, not mixed in here — see
    // goalUntimedItems. A manually dragged item (today's own drag only — see
    // pinnedRankBetween) lands exactly where it was dropped, interleaved with whatever
    // wasn't dragged; short of that, due date always wins first (urgent tier, then
    // soonest due date), with kind (assignment work, then studying, then homework) only
    // breaking a tie between two things due the exact same day.
  ].sort((a, b) => compareTaskPriority(a, b, todayISO));
  const todaysEvents = events.filter((e) => e.date === todayISO && e.start != null).sort((a, b) => a.start - b.start);

  // "Do you have enough time today?" — free time left before the day's over, minus
  // whatever's still ahead on today's schedule, compared against how long the rest of
  // "Anytime today" will actually take. No separate difficulty rating exists (or needs
  // to) — a task's own picked duration already stands in for how big a lift it is.
  const now = new Date();
  const nowDecimal = now.getHours() + now.getMinutes() / 60;
  const dayStart = profile?.whatnowWindowStart ?? 9;
  // Deliberately NOT profile.whatnowWindowEnd — in Settings that field is "when should
  // 'What now?' nudges stop pinging me," not "when does my day end." Reusing it here kept
  // reading as "no free time left" the moment it hit 9pm by default, even on an evening
  // she was still wide awake and working — a late, generous cutoff instead, since every
  // report of this being wrong has been "I actually have more time," never the reverse.
  const dayEnd = 23;
  // Three empty calendar hours aren't automatically three productive ones — the after-
  // school buffer (Settings > Pace & capacity) is a flat tax on the day's usable window,
  // covering the energy dip/commute time that's never really available for schoolwork.
  // Only on an actual school day, though — there's no "after school" on a Saturday.
  const isWeekday = now.getDay() >= 1 && now.getDay() <= 5;
  const bufferHours = isWeekday ? (profile?.afterSchoolBufferMinutes ?? 0) / 60 : 0;
  const windowHoursLeft = Math.max(0, dayEnd - Math.max(nowDecimal, dayStart) - bufferHours);
  // A different buffer from the one above — not once at the start of the day, but
  // around EVERY fixed commitment still ahead: walking out of one thing and into the
  // next isn't instant, so each remaining event "costs" its own length plus this
  // padding before and after, not just its bare duration. Only real fixed-time events
  // count against free time here — a timed task is still flexible work (it can move),
  // so it shouldn't eat into "free time" the way an actual commitment does.
  // An event already underway only costs whatever's still left of it, not its whole
  // length — otherwise something like a 6:00-7:30 commitment kept "costing" the full 90
  // minutes even at 6:45, with only 45 left, silently eating free time that's actually
  // open. Same logic for the walk-in buffer: it doesn't apply once you're already there.
  const transitionBufferMin = profile?.transitionBufferMinutes ?? 0;
  const committedMin = todaysEvents
    .filter((item) => item.start + (item.duration || 60) / 60 > nowDecimal)
    .reduce((sum, item) => {
      const endDecimal = item.start + (item.duration || 60) / 60;
      const remainingMin = Math.max(0, endDecimal - Math.max(item.start, nowDecimal)) * 60;
      const walkInBufferMin = item.start > nowDecimal ? transitionBufferMin : 0;
      return sum + remainingMin + walkInBufferMin + transitionBufferMin;
    }, 0);
  const freeHoursLeft = Math.max(0, windowHoursLeft - committedMin / 60);
  // Row 0 of this list IS "the suggestion" — highlighted with its own Start button below
  // — so it's always whatever compareTaskPriority itself put first (urgency, then due
  // date, then a same-day manual drag), same order Tasks' own Today list uses. This used
  // to swap in whatever today's quickest item was instead, whenever the schedule looked
  // tight — but that meant Dashboard's own order could silently disagree with Tasks' for
  // the exact same day, and a short-but-distant-due-date item could jump to the very top
  // over something actually due soon. Dragging a different row into the top spot is
  // still how you change what starts right now.
  const baseUntimedOrder = todaysUntimed;
  const untimedById = new Map(todaysUntimed.map((t) => [t.id, t]));
  untimedByIdRef.current = untimedById;
  todayISORef.current = todayISO;
  const displayUntimed = liveOrder ? liveOrder.map((id) => untimedById.get(id)).filter(Boolean) : baseUntimedOrder;
  // The same task the top "Anytime today" row highlights — the Focus Session widget
  // below is tied to this one task, same as that row's own Start button.
  const heroTask = displayUntimed[0] || null;
  const UNTIMED_VISIBLE_CAP = 5;
  const untimedMustShowCutoff = toISO(addDays(new Date(todayISO + "T00:00:00"), 2));
  let untimedShownCount = 0;
  const visibleUntimed = untimedExpanded
    ? displayUntimed
    : displayUntimed.filter((t) => {
        const mustShow = !!t.groupId || !!t.carriedOver || (t.date && t.date <= untimedMustShowCutoff);
        if (mustShow) { untimedShownCount++; return true; }
        if (untimedShownCount < UNTIMED_VISIBLE_CAP) { untimedShownCount++; return true; }
        return false;
      });
  const hiddenUntimedCount = displayUntimed.length - visibleUntimed.length;
  const startDrag = (id) => (e) => {
    if (!onReorderTasks) return;
    e.preventDefault();
    const order = baseUntimedOrder.map((t) => t.id);
    // Where WITHIN the row it was actually grabbed — stays constant for the whole drag,
    // so the row tracks the finger from that exact point instead of snapping its top
    // edge to the pointer (apple-design §2).
    const el = rowElsRef.current[id];
    const grabOffsetY = el ? e.clientY - el.getBoundingClientRect().top : 0;
    dragRef.current = { id, order, grabOffsetY };
    setDraggingId(id);
    setLiveOrder(order);
  };

  // Finished today, across whatever kind of item it was — its own quiet "wins" list
  // below Habits, and the count "Today's steps" shows next to the finish-time estimate.
  const doneTodayTasks = tasks.filter((t) => t.date === todayISO && t.done);
  // Same win, same list — a goal action is just as real a step as a task, so finishing
  // one belongs right alongside everything else done today instead of only living on
  // the Goals page. Same date-as-proxy assumption as doneTodayTasks above.
  const doneTodayGoalActions = (goalActionChips || []).filter((c) => c.date === todayISO && c.done);
  // A single streak number is the only multi-day progress signal anywhere in the app —
  // this is a plain win count across the last 7 days (today included), same "done" data
  // doneTodayTasks above already reads, just widened from one day to a week. Tasks only
  // ever carry a due date, not a real completed-at timestamp, so "done this week" is the
  // same date-as-proxy assumption doneTodayTasks already makes for "today" — nothing new
  // being assumed, just the same approximation over a longer window.
  const weekAgoISO = toISO(addDays(new Date(todayISO + "T00:00:00"), -6));
  const tasksDoneThisWeek = tasks.filter((t) => t.done && t.date && t.date >= weekAgoISO && t.date <= todayISO).length;
  const habitChecksThisWeek = (habits || []).reduce((sum, h) => sum + h.doneDates.filter((d) => d >= weekAgoISO && d <= todayISO).length, 0);
  const thisWeekWinCount = tasksDoneThisWeek + habitChecksThisWeek;
  // "Looking ahead" — a read-only glance at what's coming, not another queue to manage:
  // no drag, no Start button, no carry-forward collapsing (that's specifically a "today"
  // concept for stuff that already slipped by, and none of these days have happened
  // yet). Just, per day, whatever's actually scheduled: plain tasks/breakdown steps/edu
  // sessions whose own date is that day, anything due that day without a session landing
  // on it too (so a deadline several days out that has no work session yet still shows),
  // and events.
  const UPCOMING_DEFAULT_DAYS = 3;
  const UPCOMING_MAX_DAYS = 7;
  const upcomingDays = Array.from({ length: upcomingExpanded ? UPCOMING_MAX_DAYS : UPCOMING_DEFAULT_DAYS }, (_, i) => {
    const date = addDays(new Date(todayISO + "T00:00:00"), i + 1);
    const iso = toISO(date);
    const dayTasks = tasks.filter((t) => t.date === iso && !t.done && !(t.eduId && doneEduIds.has(t.eduId))).sort((a, b) => (a.start ?? 99) - (b.start ?? 99));
    const eduIdsWithSessionThatDay = new Set(dayTasks.map((t) => t.eduId).filter(Boolean));
    const dueWithoutSession = (eduItems || []).filter((e) => e.dueDate === iso && !e.done && !eduIdsWithSessionThatDay.has(e.id));
    const dayEvents = events.filter((e) => e.date === iso).sort((a, b) => (a.start ?? 99) - (b.start ?? 99));
    return { iso, date, dayTasks, dueWithoutSession, dayEvents };
  });
  const remainingStepCount = todaysTimedTasks.length + todaysUntimed.length;
  const scaffoldedTotalCount = remainingStepCount + doneTodayTasks.length + doneTodayGoalActions.length;
  // The end-of-day moment — "Today's steps" actually hitting zero, not just never having
  // had anything on it — gets the app's biggest celebration (see showDayConfetti below),
  // once, right when it happens, not replayed on every re-render while the day stays
  // finished.
  const allDoneToday = scaffoldedTotalCount > 0 && remainingStepCount === 0 && todaysEvents.length === 0;
  const [showDayConfetti, setShowDayConfetti] = useState(false);
  const wasAllDoneTodayRef = useRef(false);
  useEffect(() => {
    if (allDoneToday && !wasAllDoneTodayRef.current) {
      setShowDayConfetti(true);
      const t = setTimeout(() => setShowDayConfetti(false), 2600);
      wasAllDoneTodayRef.current = allDoneToday;
      return () => clearTimeout(t);
    }
    wasAllDoneTodayRef.current = allDoneToday;
  }, [allDoneToday]);
  // A brand-new account, not just a light day — nothing in Tasks, Education, Habits, or
  // Calendar yet at all. The empty "Today's steps" card otherwise just reads as
  // unfinished; a guided first action gives it somewhere to go instead.
  const isFirstUse = tasks.length === 0 && eduItems.length === 0 && habits.length === 0 && events.length === 0;
  // Once everything actually due today is finished, the earliest not-yet-due step of
  // any multi-day assignment/breakdown — offered, never forced, and never moved onto
  // today just because today's empty (see planOverloadRebalance). Starting it doesn't
  // touch its real date at all; only actually finishing it today does (see App.jsx's
  // requestStepDone/planEarlyCompletionShift), which is what pulls the rest of that
  // same assignment's remaining steps one slot earlier to fill the gap.
  // Independent of whether there's still an event later today (an event isn't
  // something you "finish") AND of whether anything was ever due today in the first
  // place — "I finished everything" and "nothing was due yet" both land here the same
  // way: today's task list is clear, so there's room to get ahead if you want to.
  const todayClear = todaysTimedTasks.length === 0 && todaysUntimed.length === 0;
  const upcomingHeadStart = todayClear
    ? tasks.filter((t) => !t.done && t.date && t.date > todayISO && (t.groupId || t.eduId)).sort((a, b) => a.date.localeCompare(b.date))[0] || null
    : null;
  const [showBrainDump, setShowBrainDump] = useState(false);
  // Once the whole first-time guided setup finishes (tour, then Settings, events,
  // schoolwork — see App.jsx's postTourStep), landing here opens Brain Dump on its own.
  useEffect(() => {
    if (autoOpenBrainDump) {
      setShowBrainDump(true);
      onAutoOpenBrainDumpHandled?.();
    }
  }, [autoOpenBrainDump, onAutoOpenBrainDumpHandled]);

  // Nothing in Tasks or Goals yet (habits/events/schoolwork don't count — those have
  // their own places to start) leaves no obvious first move, so this asks directly
  // instead of leaving it to be discovered in the nav. "Maybe later" (or adding either
  // one) dismisses it for the rest of the session — it isn't meant to nag on every
  // visit, just the ones where there's truly nothing to work from yet.
  const [dismissedGettingStarted, setDismissedGettingStarted] = useState(false);
  const hasNoTasksOrGoals = tasks.length === 0 && (goals || []).length === 0;
  const showGettingStarted = hasNoTasksOrGoals && !dismissedGettingStarted && !loading;

  const firstName = (profile?.name || "").trim().split(" ")[0];

  // Tasks/events/habits/eduItems each fetch independently of the profile that already
  // gated the rest of the app in — without this, the moment profile resolves this page
  // mounted and briefly rendered as if everything were genuinely empty ("Nothing
  // scheduled for today yet.", no habits) right up until the real data landed a beat
  // later. The greeting/date above is real (profile's already in hand); only the
  // data-shaped body below is placeholder, roughly mirroring what's about to replace it.
  //
  // Only for the very FIRST load, though — those same hooks also silently re-fetch in
  // the background every time this tab regains focus (see useRealtimeSync), to pick up
  // whatever changed on another device while this one was away. Without this guard,
  // every single tab switch flashed the whole page back to this skeleton and loading
  // placeholders the instant you returned, reading exactly like the page had reloaded —
  // once real data's actually on screen, a background refresh should update it quietly
  // in place, never yank the page back to a loading state to do it.
  const everLoadedRef = useRef(false);
  if (!loading) everLoadedRef.current = true;
  if (loading && !everLoadedRef.current) {
    return (
      <div className="dv-root" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ ...flatSection, padding: "14px 0 20px", marginBottom: 20, borderBottom: `1px solid ${BORDER}`, flexShrink: 0 }}>
          <div style={{ fontFamily: serifFont, fontSize: 26, color: INK, letterSpacing: -0.3 }}>
            {greeting()}{firstName ? `, ${firstName}` : ""}
          </div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>
            {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 28, flex: 1, minHeight: 0 }} className="dashboard-grid">
          <div className="dv-col" style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0 }}>
            <div className="dv-hero" style={{ background: CARD, borderRadius: 18, boxShadow: CARD_SHADOW, padding: "26px 26px 24px" }}>
              <Skeleton width={150} height={24} style={{ marginBottom: 22 }} />
              {[78, 60, 45].map((pct, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: i === 2 ? 0 : 18 }}>
                  <Skeleton width={20} height={20} radius={6} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Skeleton width={`${pct}%`} height={13} style={{ marginBottom: 6 }} />
                    <Skeleton width={`${Math.max(pct - 35, 20)}%`} height={10} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="dv-col" style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
            <div>
              <Skeleton width={88} height={10} style={{ marginBottom: 12 }} />
              <Skeleton width={106} height={106} radius={53} style={{ margin: "0 auto" }} />
            </div>
            <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16 }}>
              <Skeleton width={56} height={10} style={{ marginBottom: 12 }} />
              {[1, 2].map((i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
                  <Skeleton width={16} height={16} radius={4} />
                  <Skeleton width={`${55 - i * 10}%`} height={12} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dv-root" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ ...flatSection, padding: "14px 0 20px", marginBottom: 20, borderBottom: `1px solid ${BORDER}`, flexShrink: 0, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: serifFont, fontSize: 26, color: INK, letterSpacing: -0.3 }}>
            {greeting()}{firstName ? `, ${firstName}` : ""}
          </div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>
            {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18, flexShrink: 0 }}>
          <button
            onClick={() => setShowBrainDump(true)}
            className="hoverable"
            style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, border: "none", background: "none", cursor: "pointer", color: INK, fontSize: 13.5, fontWeight: 500, padding: 0 }}
          >
            <NotebookPen size={16} strokeWidth={1.8} /> Brain dump
          </button>
        </div>
      </div>

      {showBrainDump && (
        <BrainDumpModal
          onClose={() => setShowBrainDump(false)}
          onAddTask={onAddTask}
          tasks={tasks}
          events={events}
          educationCategory={profile?.educationCategory}
          onGoToEducation={() => { setShowBrainDump(false); setView("education"); }}
          stressLightened={!!profile?.stressLightenedUntil && profile.stressLightenedUntil >= toISO(new Date())}
          blockedDates={profile?.blockedDates}
        />
      )}

      {showGettingStarted && (
        <GettingStartedModal
          onPickTask={() => { setDismissedGettingStarted(true); setView("tasks"); }}
          onPickGoal={() => { setDismissedGettingStarted(true); setView("goals"); }}
          onDismiss={() => setDismissedGettingStarted(true)}
        />
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 28, flex: 1, minHeight: 0 }} className="dashboard-grid">
        <style>{`
          @media (max-width: 900px) {
            .dashboard-grid { grid-template-columns: 1fr !important; flex: none !important; min-height: 0 !important; }
            /* Below the breakpoint where the dashboard stops being a single fixed-height
               screen (see App.jsx's ".dashboard-wrap" comment), the whole page scrolls
               normally instead of each column scrolling on its own — so both need to fall
               back to natural content height here, leaving .dashboard-wrap as the one
               real scroll container. */
            .dv-root, .dv-col { flex: none !important; min-height: 0 !important; overflow: visible !important; }
            /* The right-side padding/negative-margin pair on .dv-col/.dv-hero only exists
               to buffer the card's shadow from desktop's overflow-x clipping (see the
               comment further down) — moot now that .dv-col is overflow:visible above, and
               left uncleared it just reads as the card sitting off-center, flush left with
               a gap on the right. */
            .dv-col { padding-right: 0 !important; }
            .dv-hero { margin-right: 0 !important; }
          }
          /* The hero card's generous 26px padding reads fine with a wide desktop column
             next to it, but on a narrow phone it's real width taken away from every row
             inside — two gutters' worth, on top of the page's own 16px margin — which is
             exactly the kind of thing that makes a screen feel cramped rather than just
             cozy. Pulled in (not removed) below 640px; the card itself, title size, and
             spacing all step down together instead of just the padding shrinking oddly
             on its own. */
          @media (max-width: 640px) {
            .dv-hero { padding: 16px 16px 14px !important; }
            .dv-hero-title { font-size: 24px !important; }
          }
        `}</style>

        {/* overflow-y:auto here (for the scrolling list below) forces overflow-x to
            compute to auto too, per spec, whenever one axis isn't "visible" — which clips
            anything rendered outside this column's own padding-box edge. Buffering BOTH
            sides equally (two earlier attempts) insets the card's left edge away from the
            page title above it, which reads as misaligned — worse than a slightly-clipped
            shadow. So only the right side gets real buffer for the shadow to fade into; the
            left stays flush (padding-left 0, no compensating margin) to match the page's
            own left edge exactly. */}
        <div className="dv-col" style={{ display: "flex", flexDirection: "column", gap: 20, minWidth: 0, flex: 1, minHeight: 0, overflowY: "auto", padding: "0 26px 0 0" }}>
          <div className="dv-hero" style={{ background: CARD, borderRadius: 18, boxShadow: CARD_SHADOW, padding: "26px 26px 24px", margin: "0 -4px 0 0", flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 16, gap: 10, flexWrap: "wrap" }}>
              <div className="dv-hero-title" style={{ fontFamily: serifFont, fontSize: 29, color: INK, letterSpacing: -0.4 }}>Today's steps</div>
              <div style={{ fontSize: 11.5, color: MUTED, flexShrink: 0 }}>
                {scaffoldedTotalCount > 0 && (
                  remainingStepCount > 0
                    // "How much slack do I actually have today" matters more than "when
                    // will my list be finished" — the free-hours figure answers that
                    // directly, so it stands in for the old estimated-finish-time clause.
                    ? `${remainingStepCount} step${remainingStepCount === 1 ? "" : "s"} left · ${freeHoursLeft > 0 ? `≈${formatDuration(freeHoursLeft * 60)} free left today` : "no free time left today"}`
                    // An event (tutoring, practice) still ahead isn't "all done" just because the tasks
                    // are — "Next:" (not "Then {title}") so a plain one-word event title like "school"
                    // reads as a schedule entry, not as a sentence fragment ("then school").
                    : (() => {
                        const upcomingEvent = todaysEvents.find((e) => e.start + (e.duration || 60) / 60 > nowDecimal);
                        return upcomingEvent ? `Next: ${upcomingEvent.title}` : "All done for today";
                      })()
                )}
              </div>
            </div>
            {todaysTimedTasks.length === 0 && todaysUntimed.length === 0 && todaysEvents.length === 0 ? (
              isFirstUse ? (
                <div style={{ padding: "6px 0 4px" }}>
                  <div style={{ fontSize: 13, color: MUTED, marginBottom: 14 }}>
                    Nothing here yet. A test, essay, or homework plans best from {profile?.educationCategory || "School"} — everything else can start right here.
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button onClick={() => setShowBrainDump(true)} className="hoverable" style={primaryBtn}>
                      Add something that's stressing you out
                    </button>
                    <button onClick={() => setView("education")} style={ghostBtn}>
                      Plan my first assignment
                    </button>
                  </div>
                </div>
              ) : scaffoldedTotalCount > 0 ? (
                // Everything that WAS on today's list is finished, not "nothing was ever
                // scheduled" — different moment, worth the biggest win the app has
                // (full confetti, a real headline) instead of a flat empty-state line.
                <div style={{ textAlign: "center", padding: "20px 0 10px" }}>
                  {showDayConfetti && <Confetti />}
                  <FreehandIcon name="fireworks-2" size={52} color={PRIMARY_TEXT_ON_TINT} style={{ marginBottom: 8 }} />
                  <div style={{ fontFamily: serifFont, fontSize: 21, fontWeight: 500, color: INK, letterSpacing: -0.3 }}>
                    That's everything for <span style={{ fontStyle: "italic" }}>today</span>.
                  </div>
                </div>
              ) : (
                <EmptyState text="Nothing scheduled for today yet." />
              )
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {todaysTimedTasks.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {todaysTimedTasks.map((item, i) => (
                      <TimelineRow key={item.id} item={item} col={CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Personal} isFirst={i === 0} isLast={i === todaysTimedTasks.length - 1} isPast={item.start + (item.duration || 60) / 60 <= nowDecimal} onCheckOffNoteStep={onCheckOffNoteStep} />
                    ))}
                  </div>
                )}
                {displayUntimed.length > 0 && (
                  <div style={{ marginTop: todaysTimedTasks.length > 0 ? 10 : 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED, marginBottom: 8 }}>Anytime today</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      {visibleUntimed.map((t) => {
                        const isTop = !!heroTask && t.id === heroTask.id;
                        const col = CATEGORY_COLORS[t.category] || CATEGORY_COLORS.Personal;
                        // Several of this same assignment's own sessions already came and went
                        // undone — not "a lot left to do," specifically "stuck on this one
                        // thing a while" — worth a nudge to switch to something else for now.
                        const stuckOnThis = staleSessionCount(tasks, { eduId: t.eduId, groupId: t.groupId }, todayISO) >= STALE_SESSION_THRESHOLD || isStalePlainTask(t, todayISO);
                        // A group/Education item gets the same tappable "What's in the
                        // way?" picker as a plain task — "push to tomorrow" and "open focus
                        // timer" both still make sense on one of its steps; the modal itself
                        // (see WhatsInTheWayModal's isBreakdownStep) just drops the "break it
                        // down" option, since this is already broken into steps.
                        const stuckIsActionable = stuckOnThis && onOpenWhatsInTheWay;
                        return (
                          <div key={t.id}>
                          <div
                            ref={(el) => { if (el) rowElsRef.current[t.id] = el; else delete rowElsRef.current[t.id]; }}
                            style={{
                              display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: isTop ? 10 : 8, rowGap: 8, padding: "10px 12px", borderRadius: 14,
                              background: "transparent",
                              border: "none",
                              // Lifted, not faded — it's being carried, not discarded. zIndex
                              // keeps it drawn over whatever row it's currently passing over
                              // while following the pointer (see startDrag/handleMove above).
                              boxShadow: draggingId === t.id ? "0 10px 24px rgba(15,23,42,0.18)" : "none",
                              zIndex: draggingId === t.id ? 2 : "auto",
                              position: draggingId === t.id ? "relative" : undefined,
                            }}
                          >
                            {/* Kept together, and never squeezed below 170px — on a narrow
                                phone the trailing controls (badge/skip/Start) wrap to their
                                own line below instead of all fighting the title for space on
                                one line, which is what was cutting titles down to a few
                                characters before the ellipsis. */}
                            <div style={{ display: "flex", alignItems: "center", gap: isTop ? 10 : 8, flex: "1 1 170px", minWidth: 0 }}>
                              {onReorderTasks && (
                                <div
                                  onPointerDown={startDrag(t.id)}
                                  title="Drag to reorder (the top spot is what Start launches)"
                                  style={{ display: "flex", flexShrink: 0, color: isTop ? PRIMARY_TEXT_ON_TINT : "var(--check-border, #D1D5DB)", cursor: "grab", touchAction: "none", padding: 5, margin: -5 }}
                                >
                                  <GripVertical size={14} strokeWidth={2} />
                                </div>
                              )}
                              {onToggleDone && (
                                // A breakdown step or education session is a mini-task
                                // underneath a bigger assignment/project — checking it
                                // off gets the same undo window as the "other steps"
                                // list below instead of committing instantly, since it's
                                // easy to tap by accident and there's no later moment to
                                // notice and fix it. A plain one-off task still commits
                                // right away, same as always.
                                <Checkbox
                                  checked={pendingDoneIds.has(t.id)}
                                  onClick={() => {
                                    // Several comma-joined micro-steps can share this one
                                    // task row (see StepNotes/groupItemsByDate) — checking
                                    // the row's own box only finishes the row's REAL task
                                    // once the "Next: X" one is the only one left. Short of
                                    // that, it just crosses off "Next: X" and lets the row's
                                    // own StepNotes promote whatever's left, same as tapping
                                    // one of ITS checkboxes — never silently finishes every
                                    // other bundled step at once. Still routed through the
                                    // same win-animation wrapper either way — without it,
                                    // this box never actually flips to `checked`, so the
                                    // pop/tick that confirms a tap "took" never played at
                                    // all, which read as the app not saving the check-off.
                                    const remaining = remainingNoteSteps(t.notes, t.title, t.checkedSteps);
                                    const commit = remaining.length > 1 && onCheckOffNoteStep
                                      ? () => onCheckOffNoteStep(t.id, remaining[0])
                                      : () => ((t.groupId || t.eduId) && onCheckOffStep ? onCheckOffStep(t.id) : onToggleDone(t.id, true));
                                    completeWithWinAnimation(t.id, commit);
                                  }}
                                  color={isTop ? { border: PRIMARY_DARK } : col}
                                  size={isTop ? undefined : 16}
                                />
                              )}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div>
                                  <StrikeThrough done={pendingDoneIds.has(t.id)} fontSize={13} fontWeight={600} color={INK}>
                                    <WorkTitle title={t.title} mutedColor={isTop ? PRIMARY_TEXT_ON_TINT : MUTED} />
                                  </StrikeThrough>
                                </div>
                                <StepNotes notes={t.notes} title={t.title} taskId={t.id} checkedSteps={t.checkedSteps} onCheckOffStep={onCheckOffNoteStep ? (step) => onCheckOffNoteStep(t.id, step) : undefined} color={isTop ? PRIMARY_TEXT_ON_TINT : undefined} />
                                {/* Other steps of this SAME assignment/project that are also
                                    already due or overdue (e.g. one got carried over onto a day
                                    another was already scheduled for) — shown here as their own
                                    checkable lines under the one row, instead of a second full
                                    row repeating the title/due badge/Start button for the exact
                                    same thing. */}
                                {t.extraDueSteps && t.extraDueSteps.length > 0 && (
                                  <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4, paddingLeft: 15 }}>
                                    {t.extraDueSteps.map((s) => (
                                      <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                        <Checkbox
                                          checked={pendingDoneIds.has(s.id)}
                                          onClick={() => completeWithWinAnimation(s.id, () => ((s.groupId || s.eduId) && onCheckOffStep ? onCheckOffStep(s.id) : onToggleDone(s.id, true)))}
                                          color={{ border: isTop ? PRIMARY_TEXT_ON_TINT : MUTED }}
                                          size={12}
                                        />
                                        <span style={{ fontSize: 11, color: isTop ? PRIMARY_TEXT_ON_TINT : MUTED }}>{s.notes || s.title}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {stuckOnThis && (
                                  stuckIsActionable ? (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); onOpenWhatsInTheWay(t.id); }}
                                      style={{ background: "none", border: "none", padding: 0, fontSize: 11, color: TONE.warn.text, marginTop: 1, cursor: "pointer", textDecoration: "underline", textAlign: "left" }}
                                    >
                                      Stuck on this a while — what's in the way?
                                    </button>
                                  ) : (
                                    <div style={{ fontSize: 11, color: TONE.warn.text, marginTop: 1 }}>
                                      Stuck on this a while — maybe switch for a bit.
                                    </div>
                                  )
                                )}
                              </div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, marginLeft: "auto" }}>
                              {t.date && (
                                <div style={{ flexShrink: 0 }}><UrgencyBadge iso={t.dueDate ?? t.date} done={t.done} leadDays={t.groupId || t.eduId ? null : defaultLeadDays(t)} /></div>
                              )}
                              {onPushTomorrow && (t.groupId || t.eduId || isUrgentSoon(t.date, todayISO)) && (
                                // An assignment/group row's own id always points at a
                                // step that's already due or overdue (see groupItems/
                                // eduSessionItems above), so it always gets the button.
                                // A plain task only gets it once it's genuinely urgent
                                // soon (due today/tomorrow/overdue) — any earlier than
                                // that (just showing via the generous lead-window rule)
                                // and pushing it forward would land on a day that still
                                // reads as "the deadline moved," not "I'll get to this
                                // tomorrow," since a plain task has no separate work day
                                // distinct from its own due date. padding+negative-margin
                                // enlarges the tap target well past the visible icon
                                // (same trick the drag handle above uses) — at 14px + 2px
                                // padding this was an 18x18 hit box, easy to miss on a phone.
                                <button
                                  onClick={() => onPushTomorrow(t.id)}
                                  title="Not getting to this tonight? Push it to tomorrow."
                                  style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 9, margin: "-9px -3px", display: "flex", flexShrink: 0 }}
                                >
                                  <SkipForward size={14} strokeWidth={2.2} />
                                </button>
                              )}
                              {isTop && onStartFocus && (
                                <button
                                  onClick={() => onStartFocus(t.id, t.title)}
                                  className="hoverable"
                                  style={{
                                    flexShrink: 0, padding: "6px 14px", borderRadius: 14, border: "none", cursor: "pointer",
                                    background: PRIMARY_DARK, color: PRIMARY_ON_FILL, fontSize: 12, fontWeight: 500,
                                  }}
                                >
                                  Start
                                </button>
                              )}
                            </div>
                          </div>
                          </div>
                        );
                      })}
                    </div>
                    {hiddenUntimedCount > 0 && (
                      <button
                        onClick={() => setUntimedExpanded(true)}
                        style={{ alignSelf: "flex-start", background: "none", border: "none", padding: "6px 0 0", fontSize: 12, color: MUTED, fontWeight: 500, cursor: "pointer" }}
                      >
                        Show {hiddenUntimedCount} more
                      </button>
                    )}
                    {untimedExpanded && displayUntimed.length > UNTIMED_VISIBLE_CAP && (
                      <button
                        onClick={() => setUntimedExpanded(false)}
                        style={{ alignSelf: "flex-start", background: "none", border: "none", padding: "6px 0 0", fontSize: 12, color: MUTED, fontWeight: 500, cursor: "pointer" }}
                      >
                        Show less
                      </button>
                    )}
                  </div>
                )}
                {todaysEvents.length > 0 && (
                  <div style={{ marginTop: todaysTimedTasks.length > 0 || todaysUntimed.length > 0 ? 4 : 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED, marginBottom: 6 }}>Today's events</div>
                    <div style={{ display: "flex", flexDirection: "column" }}>
                      {todaysEvents.map((item, i) => (
                        <TimelineRow key={item.id} item={item} col={CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Personal} isFirst={i === 0} isLast={i === todaysEvents.length - 1} isPast={item.start + (item.duration || 60) / 60 <= nowDecimal} onCheckOffNoteStep={onCheckOffNoteStep} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {/* Shown whenever today's actual tasks are done, whether or not an event is
                still ahead later today (see todayClear above) — rendered once here
                rather than duplicated inside both branches above. */}
            {todayClear && upcomingHeadStart && onStartFocus && (
              <div style={{ textAlign: "center", padding: "16px 0 2px", marginTop: 14, borderTop: `1px solid ${BORDER}` }}>
                {/* A rounded rect, not a pill — but a soft tint, not the solid/bold
                    primaryBtn fill: this is an optional extra, not the page's one real
                    call to action, so it reads quieter than that. The due-date caveat
                    lives in the tooltip instead of sitting under it as its own line;
                    the button's own wording already says what it does. */}
                <button
                  onClick={() => onStartFocus(upcomingHeadStart.id, upcomingHeadStart.title)}
                  className="hoverable"
                  title={`Still due ${formatShortDate(upcomingHeadStart.date)} — only moves up if you finish it today`}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6,
                    padding: "10px 16px", borderRadius: 14, border: "none", background: PRIMARY_TINT, color: PRIMARY_TEXT_ON_TINT,
                    fontSize: 13, fontWeight: 500, cursor: "pointer", minHeight: 40,
                  }}
                >
                  <Play size={12} color={PRIMARY_TEXT_ON_TINT} /> Get a head start on "{upcomingHeadStart.title}"
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="dv-col" style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0, flex: 1, minHeight: 0, overflowY: "auto" }}>
          {/* Sits FIRST in the right column now, ahead of Habits — that's "the corner"
              for Dashboard's own copy of the focus timer. When a session is already
              running, this becomes an empty slot: App.jsx portals the SAME
              floating-timer component (see FocusTimerModal's portalTarget) into it
              instead of leaving the idle picker showing underneath, so there's never two
              timers visible at once. Leaving Dashboard unmounts this slot, which is
              exactly what lets the timer reappear as the normal floating bottom-right
              card everywhere else. */}
          {hasActiveFocusSession && (
            <div
              ref={(node) => {
                focusSlotRef(node);
                // This div only ever mounts the instant a session starts (it's gated on
                // hasActiveFocusSession), so a fresh ref callback firing with a real node
                // IS "Start was just pressed." On the stacked single-column mobile layout
                // the right column — and this slot with it — sits well below "Today's
                // steps," so the newly-running timer would otherwise land off-screen with
                // no sign anything happened. "nearest" makes this a no-op on desktop's
                // two-column layout, where the slot is already in view.
                if (node) requestAnimationFrame(() => node.scrollIntoView({ behavior: "smooth", block: "nearest" }));
              }}
              style={{ flexShrink: 0 }}
            />
          )}

          {/* No card at all — border+background were still reading as an equal peer to
              Today's steps no matter how much the content inside shrank, since two
              same-shaped boxes side by side register as "two cards of comparable
              importance" regardless of their internal sizing. Sitting flush in the
              column, same as every other section on this page (everything but Today's
              steps itself, which is the one deliberate card — see dv-hero above), is
              what actually settles that. The bound task's own category color is still the
              one accent used throughout. No duration
              picker here anymore — every round is a fixed 20 minutes (see
              FocusTimerModal's BLOCK_MIN), auto-chained up to a budget that scales with
              the task's own estimate, so there's nothing to choose up front. Pressing
              Start calls the exact same onStartFocus the row's own Start button does —
              this is just a second way in. */}
          {!hasActiveFocusSession && (() => {
            const col = heroTask ? CATEGORY_COLORS[heroTask.category] || CATEGORY_COLORS.Personal : null;
            const accent = col ? col.accent : MUTED;
            return (
              <div style={{ flexShrink: 0 }}>
                <div style={{ fontSize: 10.5, fontWeight: 600, color: MUTED, textTransform: "uppercase", letterSpacing: 0.3, marginBottom: 4 }}>Focus session</div>
                {heroTask ? (
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 600, color: INK, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>{heroTask.title}</div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: MUTED, whiteSpace: "nowrap", flexShrink: 0 }}>
                      {heroTask.category}
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: MUTED }}>Nothing to start yet.</div>
                )}

                <div style={{ position: "relative", width: 106, height: 106, margin: "10px auto 9px" }}>
                  <svg width="106" height="106" viewBox="0 0 106 106">
                    <circle cx="53" cy="53" r="44" fill="none" stroke={accent} strokeWidth="6" opacity={0.85} />
                  </svg>
                  <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                    <div style={{ fontFamily: serifFont, fontSize: 22, color: INK }}>{pad(20)}:00</div>
                  </div>
                </div>

                {heroTask && (
                  <button
                    onClick={() => onStartFocus(heroTask.id, heroTask.title)}
                    className="hoverable"
                    style={{
                      display: "flex", alignItems: "center", justifyContent: "center", gap: 5, width: "100%",
                      padding: "7px", borderRadius: 14, border: "none", background: FIELD_TINT, color: MUTED,
                      fontSize: 12.5, fontWeight: 500, cursor: "pointer",
                    }}
                  >
                    <Play size={11} color={MUTED} /> Start to focus
                  </button>
                )}
              </div>
            );
          })()}

          {/* Underneath the focus timer, not mixed into "Anytime today" — flush with the
              column, same as every other section here (no card/background — see the
              focus session block above for why that matters). The only "lift" is a small
              Freehand icon and the app's own existing accent color on the checkboxes,
              not a new color or a box competing with Today's steps for attention. */}
          <div style={{ flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <FreehandIcon name="creativity-idea-bulb" size={14} color={PRIMARY_DARK} />
                <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED }}>Goals</div>
              </div>
              {goalUntimedItems.length > 0 && (
                <div style={{ fontSize: 11, color: MUTED, flexShrink: 0 }}>
                  {goalUntimedItems.filter((g) => pendingDoneIds.has(g.id)).length} of {goalUntimedItems.length}
                </div>
              )}
            </div>
            {goalUntimedItems.length === 0 ? (
              <EmptyState text="No goal steps due yet." />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {displayGoalItems.map((g) => {
                  const done = pendingDoneIds.has(g.id);
                  return (
                    <div
                      key={g.id}
                      ref={(el) => { if (el) goalRowElsRef.current[g.id] = el; else delete goalRowElsRef.current[g.id]; }}
                      style={{
                        display: "flex", alignItems: "center", gap: 10,
                        boxShadow: draggingGoalId === g.id ? "0 10px 24px rgba(15,23,42,0.18)" : "none",
                        zIndex: draggingGoalId === g.id ? 2 : "auto",
                        position: draggingGoalId === g.id ? "relative" : undefined,
                      }}
                    >
                      {onReorderGoalChip && (
                        <div
                          onPointerDown={startGoalDrag(g.id)}
                          title="Drag to reorder"
                          style={{ display: "flex", flexShrink: 0, color: "var(--check-border, #D1D5DB)", cursor: "grab", touchAction: "none", padding: 5, margin: -5 }}
                        >
                          <GripVertical size={14} strokeWidth={2} />
                        </div>
                      )}
                      <Checkbox
                        checked={g.goalKind === "milestone" ? false : done}
                        onClick={() => (g.goalKind === "milestone" ? setView("goals") : completeWithWinAnimation(g.id, () => onToggleGoalChip?.(g.goalChip)))}
                        color={{ border: PRIMARY_DARK }}
                        size={15}
                      />
                      <div style={{ flex: 1, minWidth: 0, cursor: "pointer" }} onClick={() => setView("goals")}>
                        <StrikeThrough done={done} fontSize={12.5} fontWeight={500} color={INK}>
                          <WorkTitle title={g.title} mutedColor={MUTED} />
                        </StrikeThrough>
                      </div>
                      {g.date && <div style={{ flexShrink: 0 }}><UrgencyBadge iso={g.dueDate ?? g.date} done={false} leadDays={null} /></div>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED }}>Habits</div>
              {habits.length > 0 && (
                <div style={{ fontSize: 11, color: MUTED, flexShrink: 0 }}>
                  {habits.filter((h) => h.doneDates.includes(todayISO)).length} of {habits.length}
                </div>
              )}
            </div>
            {habits.length === 0 ? (
              <EmptyState text="No habits yet." />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {habits.map((h) => {
                  const done = h.doneDates.includes(todayISO);
                  const streak = habitStreak(h.doneDates);
                  return (
                    <div key={h.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <Checkbox checked={done} onClick={() => onSetHabitDone(h.id, todayISO, !done)} color={{ border: PRIMARY_DARK }} size={15} />
                      <div style={{ flex: 1, fontSize: 12.5, color: done ? MUTED : INK, textDecoration: done ? "line-through" : "none" }}>{h.title}</div>
                      {streak > 0 && (
                        <div style={{ display: "flex", alignItems: "center", gap: 3, color: MUTED, fontSize: 10, flexShrink: 0 }}>
                          <Flame size={9} color={MUTED} fill={MUTED} strokeWidth={0} /> {streak}d
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Wins stack up here as they happen — empty (and hidden) first thing in the
              morning, so there's nothing to scroll past before you've done anything yet. */}
          {(doneTodayTasks.length > 0 || doneTodayGoalActions.length > 0) && (
            <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED }}>Done today</div>
                {thisWeekWinCount > 0 && (
                  <div style={{ fontSize: 11, color: MUTED }}>{thisWeekWinCount} win{thisWeekWinCount === 1 ? "" : "s"} this week</div>
                )}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {doneTodayTasks.map((t) => (
                  <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Checkbox checked onClick={() => onToggleDone(t.id, false)} color={CATEGORY_COLORS[t.category] || CATEGORY_COLORS.Personal} size={15} />
                    <div style={{ flex: 1, fontSize: 12.5, color: MUTED, textDecoration: "line-through", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title}</div>
                  </div>
                ))}
                {doneTodayGoalActions.map((c) => (
                  <div key={`goal-${c.id}`} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Checkbox checked onClick={() => onToggleGoalChip?.(c)} color={CATEGORY_COLORS[c.category] || CATEGORY_COLORS.Personal} size={15} />
                    <div style={{ flex: 1, fontSize: 12.5, color: MUTED, textDecoration: "line-through", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Goal: {c.title}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ borderTop: `1px solid ${BORDER}`, paddingTop: 16, flexShrink: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED, marginBottom: 8 }}>Looking ahead</div>
            {/* Just the dates, nothing else, until you actually tap one — this used to
                dump every day's full list on the page unasked, which is exactly the
                "don't show me unless I click" complaint this re-does. Picking a date
                again (same one) closes it back up. */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {upcomingDays.map(({ iso, date, dayTasks, dueWithoutSession, dayEvents }, i) => {
                const itemCount = dayTasks.length + dueWithoutSession.length + dayEvents.length;
                const label = i === 0 ? "Tmrw" : date.toLocaleDateString(undefined, { weekday: "short" });
                const selected = selectedUpcomingDay === iso;
                return (
                  <button
                    key={iso}
                    onClick={() => setSelectedUpcomingDay(selected ? null : iso)}
                    style={{
                      display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minWidth: 42,
                      padding: "6px 8px", borderRadius: 10, cursor: "pointer", border: "none",
                      background: selected ? PRIMARY_DARK : FIELD_TINT,
                    }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 600, color: selected ? PRIMARY_ON_FILL : INK }}>{label}</span>
                    <span style={{ fontSize: 9.5, color: selected ? PRIMARY_ON_FILL : MUTED, opacity: selected ? 0.8 : 1 }}>{date.getDate()}</span>
                    {/* One dot per thing scheduled that day (capped at 4, since a chip
                        this narrow can't fit more) instead of a single dot whose size
                        only hinted at how much is on it. Fixed-height wrapper keeps every
                        chip the same height whether or not that day has anything on it. */}
                    <span style={{ height: 4, display: "flex", alignItems: "center", gap: 2, marginTop: 1 }}>
                      {Array.from({ length: Math.min(itemCount, 4) }).map((_, dotIndex) => (
                        <span key={dotIndex} style={{ width: 4, height: 4, borderRadius: "50%", background: selected ? PRIMARY_ON_FILL : PRIMARY_DARK }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              onClick={() => setUpcomingExpanded((v) => !v)}
              style={{ alignSelf: "flex-start", background: "none", border: "none", padding: "6px 0 0", fontSize: 12, color: MUTED, fontWeight: 500, cursor: "pointer" }}
            >
              {upcomingExpanded ? "Show less" : "Show the rest of the week"}
            </button>

            {selectedUpcomingDay && (() => {
              const day = upcomingDays.find((d) => d.iso === selectedUpcomingDay);
              if (!day) return null;
              const { dayTasks, dueWithoutSession, dayEvents } = day;
              const itemCount = dayTasks.length + dueWithoutSession.length + dayEvents.length;
              return (
                <div style={{ marginTop: 10, background: SURFACE, borderRadius: 12, padding: "10px 12px" }}>
                  {itemCount === 0 ? (
                    <div style={{ fontSize: 12, color: MUTED }}>Nothing yet.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {dayTasks.map((t) => {
                        const col = CATEGORY_COLORS[t.category] || CATEGORY_COLORS.Personal;
                        return (
                          <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: INK }}>
                            <div style={{ width: 6, height: 6, borderRadius: "50%", background: col.accent, flexShrink: 0 }} />
                            <div style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.title}</div>
                          </div>
                        );
                      })}
                      {dueWithoutSession.map((e) => (
                        <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: TONE.warn.text }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", background: TONE.warn.text, flexShrink: 0 }} />
                          <div style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Due: {e.title}</div>
                        </div>
                      ))}
                      {dayEvents.map((e) => (
                        <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: MUTED }}>
                          <div style={{ width: 6, height: 6, borderRadius: "50%", border: `1.5px solid ${MUTED}`, flexShrink: 0, boxSizing: "border-box" }} />
                          <div style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.title}{e.start != null ? ` · ${decimalToTimeLabel(e.start)}` : ""}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    onClick={() => { onSelectDay?.(selectedUpcomingDay); setView("calendar"); }}
                    style={{ display: "block", background: "none", border: "none", padding: "8px 0 0", fontSize: 11.5, color: MUTED, fontWeight: 500, cursor: "pointer" }}
                  >
                    Open in calendar
                  </button>
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}

