import { useState } from "react";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { BORDER, FIELD_TINT, INK, TONE, serifFont } from "../../lib/constants";
import { addDays, defaultLeadDays, formatShortDate, urgencyInfo, getLocalToday, inLeadWindow, isOverdueTask, sortOverdueOldestFirst, toISO } from "../../lib/dateHelpers";
import { compareTaskPriority, isStalePlainTask, staleSessionCount, STALE_SESSION_THRESHOLD } from "../../lib/taskPriority";
import { deleteBtn, inputStyle, noTypeDateProps } from "../../lib/styles";
import Checkbox from "../shared/Checkbox";
import UrgencyBadge from "../shared/UrgencyBadge";
import WhatNowModal from "./WhatNowModal";
import WorkTitle from "../shared/WorkTitle";

// How many overdue plain tasks show before collapsing behind "+N more" — a glance at
// what's oldest, not the whole backlog at once. Collapses again every fresh load; this
// is plain component state; it never persists.
const OVERDUE_VISIBLE_CAP = 3;

const VISIBLE_CAP = 5; // more than this and it stops being a glance — collapse the rest behind "Show more"

// Whether a one-off task has a spot in Today or "From earlier" above it.
export const isTaskInToday = (t, todayISO) => {
  if (!t.date || t.date <= todayISO) return true;
  if (t.dueDate && t.date !== t.dueDate) return false;
  return inLeadWindow(t.dueDate ?? t.date, defaultLeadDays(t), false);
};

// A deliberately calm, low-chrome view of what's on your plate — no category cycling,
// just a checkbox, a title, and a delete button. Every row's title renders at the same
// size and weight — nothing here gets bolded over anything else; a slightly dimmed
// opacity (not weight) is the only cue that something isn't urgent yet. How something
// ends up here, and when it stops being dimmed:
//   1. No due date at all — persists every day, dimmed, until you finish it. No due date
//      means no urgency to signal, so it stays dimmed.
//   2. A plain due date (no breakdown) — persists every day too (defaultLeadDays), dimmed
//      until today falls within its urgency window (2 days by default, or "days needed"
//      if you set one), then undims with an "Urgent"/"Overdue" tag.
//   3. A "break it down" task (has multiple steps) — persists every day as ONE row for
//      the whole project, never dimmed, showing how many steps are left and what's next.
//      A multi-step project deserves daily attention regardless of how many days remain,
//      unlike a single plain task. Checking it off completes the next remaining step.
//   4. An Education deadline or goal action — only shows up once actually due/overdue
//      (today or earlier); these already have their own per-day/per-deadline scheduling.
//   5. An Education work session ("Work on X"/"Study X") — same as #4, only shows once
//      its scheduled day arrives. If more than one for the same assignment/assessment have
//      slipped by undone, only the most recent shows — never a pile of identically-
//      titled rows for the days you missed.
// The full Tasks list below has all the editing controls; this is just the glance one.
export default function TodaySection({ tasks, onToggleDone, onCheckOffStep, onRemove, onOpenFocus, onSetDate, onRescheduleTask, eduItems, onSetEduDone, onGoToEducation, goalChips, onToggleGoalChip, onGoToGoals, educationCategory, onOpenWhatsInTheWay }) {
  const CATEGORY_COLORS = useCategoryColors();
  const [expanded, setExpanded] = useState(false);
  const [whatNowOpen, setWhatNowOpen] = useState(false);
  // Checking something off here shouldn't yank it out of the list mid-glance — it stays
  // put, just visibly checked, so there's a moment of "yes, that's done" instead of it
  // vanishing instantly. This is session-local (resets on reload), not a real "recently
  // completed" log — once you leave and come back, done items fall out of Today as usual.
  const [justDone, setJustDone] = useState(() => new Set());
  const markJustDone = (id) => setJustDone((prev) => new Set(prev).add(id));
  // Which step's completion actually finished a breakdown (see groupItems' allDone
  // branch below) — unchecking the collapsed "all done" row needs to reopen THAT exact
  // step, not just a guess at "whichever step is scheduled latest." Those only agree
  // when steps happen to get finished in date order; finish them out of order (skip
  // ahead to a later step, then circle back) and the guess reopens the wrong one.
  const [lastCompletedStepByGroup, setLastCompletedStepByGroup] = useState(() => new Map());
  // Which "From earlier" row (by task id) currently has its native date input open —
  // only one at a time, same as TaskRow's own per-row editingDate toggle.
  const [editingOverdueId, setEditingOverdueId] = useState(null);
  // "From earlier" collapses behind "+N more" past 3 — a glance at the oldest first, not
  // the whole backlog dumped on you. Plain component state: it's collapsed again the
  // next time this page loads, on purpose (no punishment for how big the pile looks).
  const [showAllOverdue, setShowAllOverdue] = useState(false);
  const todayISO = getLocalToday();
  const dateLabel = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  // The cap below never hides something genuinely urgent — overdue, due today, tomorrow,
  // or the day after — no matter how many there are; it only ever trims the less-pressing
  // tail beyond that.
  const mustShowCutoff = toISO(addDays(new Date(todayISO + "T00:00:00"), 2));

  // Only a task/step you own gets a "Not today" button — pushing its date forward is
  // safe since it's self-imposed. Education deadlines and goal actions are external
  // commitments; snoozing those would just be lying to yourself about when they're due,
  // so they don't get one. Education work sessions (eduId set) are handled separately
  // below — they need collapsing, not a flat row per session. Overdue plain tasks are
  // excluded here too — they're pulled into their own "From earlier" group below
  // instead of mixing into this list.
  //
  // A future-dated plain task only shows early within its own lead window — and once
  // the carry-over arrow has explicitly pushed it forward (date no longer matches its
  // frozen dueDate), the lead window stops applying entirely: the whole point of
  // pushing it was "not today," so it waits for its new date to actually arrive
  // instead of the automatic lead-window surfacing bringing it right back.
  const taskItems = tasks
    .filter((t) => {
      if ((t.done && !justDone.has(t.id)) || t.groupId || t.eduId || isOverdueTask(t, todayISO)) return false;
      return isTaskInToday(t, todayISO);
    })
    .map((t) => ({
      id: t.id, title: t.title, date: t.date, dueDate: t.dueDate, leadDays: defaultLeadDays(t), isGroup: false, focusId: t.id, done: t.done, duration: t.duration,
      orderIndex: t.orderIndex, orderSetDate: t.orderSetDate, createdAt: t.createdAt,
      category: t.category || "Personal",
      col: CATEGORY_COLORS[t.category || "Personal"] || CATEGORY_COLORS.Personal,
      onToggle: () => { if (!t.done) markJustDone(t.id); onToggleDone(t.id, !t.done); }, onOpen: () => onOpenFocus(t.id, t.title),
      onRemove: onRemove ? () => onRemove(t.id) : null,
    }));

  // Plain, undone, overdue tasks — sorted oldest first, so whatever's been avoided
  // longest is right at the top, easiest to grab. No badge, no count, no "late" word:
  // the group label below is the only signal this carries. Grouped/Education tasks are
  // excluded — those already have their own collapse-to-one-row treatment below
  // (groupItems/eduSessionItems), so including them here too would double them up.
  const overdueTaskItems = sortOverdueOldestFirst(tasks.filter((t) => !t.groupId && !t.eduId), todayISO)
    .map((t) => ({
      id: t.id, title: t.title, date: t.date, done: t.done,
      col: CATEGORY_COLORS[t.category || "Personal"] || CATEGORY_COLORS.Personal,
      onToggle: () => { markJustDone(t.id); onToggleDone(t.id, true); },
      onOpen: () => onOpenFocus(t.id, t.title),
      // Carrying an overdue task forward clears any stale time it had — a 2pm slot from
      // the day it was supposed to happen doesn't mean anything on a new day, and leaving
      // it would silently re-pin the task to that same clock time, undoing the whole
      // point of "just move it forward, don't make me also go fix the time." Falls back
      // to a plain date-only move if rescheduleTask isn't wired in for some reason.
      onSetDate: onRescheduleTask
        ? (date) => onRescheduleTask(t.id, date, null)
        : onSetDate ? (date) => onSetDate(t.id, date) : null,
      onMoveToToday: onRescheduleTask
        ? () => onRescheduleTask(t.id, todayISO, null)
        : onSetDate ? () => onSetDate(t.id, todayISO) : null,
    }));
  const visibleOverdue = showAllOverdue ? overdueTaskItems : overdueTaskItems.slice(0, OVERDUE_VISIBLE_CAP);
  const hiddenOverdueCount = overdueTaskItems.length - visibleOverdue.length;

  // Education work sessions ("Work on X"/"Study X") collapse per assignment/assessment the
  // same way a "break it down" task collapses per group — a due/overdue, still-undone
  // session is this eduId's "next thing to do," but if several scheduled days have gone
  // by undone, only the most recent one shows. The earlier missed ones just drop out of
  // view rather than piling up as separate rows with the same title; the deadline itself
  // (below) already covers what's actually due regardless of how many sessions slipped.
  // A session whose assignment is already done (marked complete directly, or every
  // session finishing auto-completes it — see App.jsx's setTaskDone) shouldn't keep
  // showing as something to do just because that one particular session never got
  // individually checked off.
  const doneEduIds = new Set((eduItems || []).filter((e) => e.done).map((e) => e.id));
  const bySessionEdu = {};
  tasks.forEach((t) => {
    if (!t.eduId || t.groupId || doneEduIds.has(t.eduId) || (t.done && !justDone.has(t.id))) return;
    (bySessionEdu[t.eduId] ||= []).push(t);
  });
  const eduSessionItems = Object.values(bySessionEdu).flatMap((sessions) => {
    const due = sessions.filter((t) => t.date && t.date <= todayISO).sort((a, b) => a.date.localeCompare(b.date));
    if (due.length === 0) return [];
    // Which SESSION leads is still picked by its own scheduled work day (due or
    // overdue) — but the row itself sorts and shows a badge for the actual assignment's
    // due date, not that work day, so it lands and reads next to everything else by how
    // urgent the real deadline is. A flexible deadline (see Education's "This deadline
    // can move if it needs to") sorts as if it were a day later than it really is, so it
    // doesn't outrank an equally-close fixed deadline — same nudge Dashboard's own
    // "Anytime today" list already gives it, so the two pages agree on the order instead
    // of only Dashboard getting it right. Any OTHER session for this same assignment
    // that's also already due/overdue rides along as extraDueSteps (its own small
    // checkable line under this one row) instead of a second identical-looking row, or —
    // worse — silently dropping out of view the way an older missed session used to.
    const [next, ...extraDueSteps] = due;
    const parentEdu = (eduItems || []).find((e) => e.id === next.eduId);
    const dueDate = parentEdu?.dueDate || next.date;
    const sortDate = parentEdu?.flexible ? toISO(addDays(new Date(dueDate + "T00:00:00"), 1)) : dueDate;
    return [{
      id: next.id, eduId: next.eduId, title: next.title, date: dueDate, sortDate, leadDays: null, isGroup: false, isEduSession: true, focusId: next.id, done: next.done, duration: next.duration,
      orderIndex: next.orderIndex, orderSetDate: next.orderSetDate,
      category: next.category || "Personal",
      col: CATEGORY_COLORS[next.category || "Personal"] || CATEGORY_COLORS.Personal,
      extraDueSteps: extraDueSteps.map((s) => ({
        id: s.id, title: s.title,
        onToggle: () => {
          if (onCheckOffStep) onCheckOffStep(s.id);
          else { markJustDone(s.id); onToggleDone(s.id, true); }
        },
      })),
      // A session is a mini-task underneath the assignment it belongs to, same as a
      // breakdown step below — checking it off gets the same undo window instead of
      // committing the instant it's tapped (see App.jsx's requestStepDone).
      onToggle: () => {
        if (next.done) { onToggleDone(next.id, false); return; }
        if (onCheckOffStep) onCheckOffStep(next.id);
        else { markJustDone(next.id); onToggleDone(next.id, true); }
      },
      onOpen: () => onOpenFocus(next.id, next.title),
      onRemove: onRemove ? () => onRemove(next.id) : null,
    }];
  });

  // A "break it down" task always has 2+ steps (a single-step breakdown never gets
  // grouped in the first place — see confirmPlan), so every group here genuinely has
  // "multiple subtasks." Shown as one row for the whole project, same as an Education
  // work session above (eduSessionItems) — only once its earliest still-undone step is
  // actually due today or already overdue, not days ahead of that step's own scheduled
  // work day. Checking it off completes the earliest remaining step, and the sublabel
  // names what that step is. Snoozing pushes just that next step's work day forward, not
  // the project's own due date. Finishing the LAST step doesn't yank the whole project
  // off the list either — same justDone carry-over every other row gets, so it lingers
  // here, checked and struck through, for the rest of the session instead of vanishing
  // the instant it's complete.
  const byGroup = {};
  tasks.forEach((t) => {
    if (!t.groupId) return;
    (byGroup[t.groupId] ||= []).push(t);
  });
  const groupItems = Object.entries(byGroup).flatMap(([groupId, allSteps]) => {
    const remaining = allSteps.filter((s) => !s.done).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    const allDone = remaining.length === 0;
    const groupTitle = allSteps.find((s) => s.groupTitle)?.groupTitle || allSteps[0].title;
    const groupDueDate = allSteps.find((s) => s.groupDueDate)?.groupDueDate || null;
    if (allDone) {
      if (!justDone.has(`group-${groupId}`)) return []; // finished in an earlier session — stays gone
      const sorted = allSteps.slice().sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const next = sorted[sorted.length - 1];
      return [{
        id: `group-${groupId}`, groupId, title: groupTitle, date: groupDueDate, leadDays: null, isGroup: true, focusId: next.id, done: true, duration: next.duration,
        orderIndex: next.orderIndex, orderSetDate: next.orderSetDate,
        subLabel: "All steps done",
        category: next.category || "Personal",
        col: CATEGORY_COLORS[next.category || "Personal"] || CATEGORY_COLORS.Personal,
        onToggle: () => onToggleDone(lastCompletedStepByGroup.get(groupId) ?? next.id, false),
        onOpen: () => onOpenFocus(next.id, next.title),
        onRemove: null,
      }];
    }
    // Every step already due or overdue is still shown — postponing several onto today
    // never hides the rest — but as ONE row, not a pile of identical-looking rows for
    // the same project. The earliest-due one leads; any others ride along as
    // extraDueSteps, their own small checkable lines under this one row.
    const dueSteps = remaining.filter((s) => s.date && s.date <= todayISO);
    if (dueSteps.length === 0) return [];
    const [step, ...extraDue] = dueSteps;
    return [{
      id: `group-${groupId}-${step.id}`, groupId, title: groupTitle, date: groupDueDate, leadDays: null, isGroup: true, focusId: step.id, done: false, duration: step.duration,
      orderIndex: step.orderIndex, orderSetDate: step.orderSetDate,
      subLabel: `${remaining.length} step${remaining.length === 1 ? "" : "s"} left${step.date ? ` · next: ${step.title}` : ""}`,
      category: step.category || "Personal",
      col: CATEGORY_COLORS[step.category || "Personal"] || CATEGORY_COLORS.Personal,
      extraDueSteps: extraDue.map((s) => ({
        id: s.id, title: s.title,
        onToggle: () => {
          setLastCompletedStepByGroup((m) => new Map(m).set(groupId, s.id));
          if (onCheckOffStep) onCheckOffStep(s.id);
          else onToggleDone(s.id, true);
        },
      })),
      onToggle: () => {
        markJustDone(`group-${groupId}`);
        setLastCompletedStepByGroup((m) => new Map(m).set(groupId, step.id));
        if (onCheckOffStep) onCheckOffStep(step.id);
        else onToggleDone(step.id, true);
      },
      onOpen: () => onOpenFocus(step.id, step.title),
      // Only the one step this row is actually standing in for — same scope the
      // checkbox above already has, not "delete the whole project" from a collapsed
      // glance row.
      onRemove: onRemove ? () => onRemove(step.id) : null,
    }];
  });

  // An assignment with its own "Work on:"/"Study:"/"Finish:" sessions already has a row
  // above (eduSessionItems) — showing the deadline itself too is the same real-world
  // thing twice. Only an edu item with no linked session at all (shouldn't normally
  // happen, but covers it if one's sessions were ever removed) falls back to this row.
  const eduIdsWithSessions = new Set(tasks.filter((t) => t.eduId).map((t) => t.eduId));

  // Education deadlines and goal actions aren't real Tasks rows, so there's no Focus
  // Timer target for them (focusId stays null — no Start button shows for these).
  const eduDeadlineItems = (eduItems || [])
    .filter((e) => (!e.done || justDone.has(`edu-${e.id}`)) && e.dueDate && e.dueDate <= todayISO && !eduIdsWithSessions.has(e.id))
    .map((e) => ({
      id: `edu-${e.id}`, title: e.title, date: e.dueDate, eduType: e.type, leadDays: null, isGroup: false, focusId: null, done: e.done,
      category: educationCategory, col: CATEGORY_COLORS[educationCategory] || CATEGORY_COLORS.Personal,
      onToggle: () => { if (!e.done) markJustDone(`edu-${e.id}`); onSetEduDone(e.id, !e.done); }, onOpen: onGoToEducation,
    }));

  // Same one-action-at-a-time rule as Dashboard's own goal rows: only a single undone
  // action per goal shows, so the next one doesn't appear until this one's done. Which
  // one is "next" is picked by sequence — goalChips already comes through in milestone-
  // then-action order — never by whichever happens to have the earliest scheduled date;
  // an action's own date can lag behind where it sits in the list (not yet auto-
  // scheduled, or nudged out of order by a redistribute), and picking by date let a later
  // step jump the queue ahead of an earlier, still-undone one.
  // A just-finished action stays exempt so its own win animation/checkbox still gets to
  // play out here before it's gone, instead of being replaced mid-animation.
  const nextGoalChipByGoal = new Map();
  (goalChips || []).forEach((c) => {
    if (c.done || !c.date || c.date > todayISO) return; // a just-done item never competes for the slot
    if (!nextGoalChipByGoal.has(c.goalId)) nextGoalChipByGoal.set(c.goalId, c);
  });
  const goalItems = (goalChips || [])
    .filter((c) => (!c.done && nextGoalChipByGoal.get(c.goalId) === c) || (c.done && justDone.has(`goal-${c.id}`)))
    .map((c) => ({
      // `c.date` is the work-window-open day (can be earlier than the real due date
      // for a multi-day action); `dueDate` keeps the real deadline so the badge below
      // never says "Carried over"/"Due X" against a day that isn't actually due.
      id: `goal-${c.id}`, title: c.title, date: c.date, dueDate: c.dueDate, leadDays: null, isGroup: false, focusId: null, done: c.done, isGoalItem: true,
      category: c.category || "Personal", col: CATEGORY_COLORS[c.category] || CATEGORY_COLORS.Personal,
      onToggle: () => { if (!c.done) markJustDone(`goal-${c.id}`); onToggleGoalChip(c); }, onOpen: onGoToGoals,
    }));

  // Same shared ordering Dashboard's "Anytime today" and Tasks' own Upcoming list below
  // sort by (see compareTaskPriority) — overdue/due today/due tomorrow outranks anything
  // further out, then soonest due date within either tier; kind (assignment work, then
  // studying, then homework) only breaks a tie between two things due the exact same
  // day, e.g. a test due tomorrow doesn't jump ahead of homework due tomorrow — nor does
  // a test due in two days jump ahead of homework due sooner just for being a test. A
  // manual drag from Dashboard wins over all of that too (same freshness check every
  // page's sort uses), so a reorder shows up the same way everywhere it's dragged from,
  // not just on the page it happened on.
  const sortedAll = [...taskItems, ...groupItems, ...eduSessionItems, ...eduDeadlineItems].sort((a, b) =>
    compareTaskPriority(a, b, todayISO)
  );
  // Goal items always trail behind every real task, regardless of how soon they're due —
  // same rule Dashboard's "Anytime today" enforces (see its own goalUntimedItems push).
  // Appended after the sort, not folded into it, so a goal due today can't outrank a real
  // task the way compareTaskPriority alone would let it — same list, same order either page.
  sortedAll.push(...goalItems);
  // Capped at VISIBLE_CAP, same as before — except a must-show item (see mustShowCutoff
  // above, and a breakdown's own row, which always represents real current work) is never
  // one of the ones trimmed off. The cap still limits how many less-pressing items pad the
  // list out alongside them, so a day with 5 truly urgent things plus some that can wait
  // doesn't balloon past a plain glance.
  let shownCount = 0;
  const relevant = expanded
    ? sortedAll
    : sortedAll.filter((it) => {
        const mustShow = it.isGroup || (it.date && it.date <= mustShowCutoff);
        if (mustShow) { shownCount++; return true; }
        if (shownCount < VISIBLE_CAP) { shownCount++; return true; }
        return false;
      });
  const hiddenCount = sortedAll.length - relevant.length;
  // Items kept visible purely because they were just checked off (see justDone) don't
  // count as "still on your plate" — "What should I do right now?" should only ever
  // suggest something not actually done yet.
  const actionable = sortedAll.filter((it) => !it.done);

  return (
    <div style={{ borderBottom: `1px solid ${BORDER}`, paddingBottom: 24, marginBottom: 22 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontFamily: serifFont, fontSize: 26, fontWeight: 400, color: INK, letterSpacing: -0.25 }}>Today</div>
          <div style={{ fontSize: 13, color: "#93A0AD", marginBottom: 20 }}>{dateLabel}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {actionable.length > 0 && (
            <button
              onClick={() => setWhatNowOpen(true)}
              className="hoverable"
              style={{
                display: "inline-flex", alignItems: "center", gap: 6, background: FIELD_TINT, border: "none",
                borderRadius: 14, padding: "7px 13px 7px 10px", fontSize: 12.5, fontWeight: 500, color: INK, cursor: "pointer",
              }}
              title="Picks the one most pressing thing and hides everything else"
            >
              What should I do right now?
            </button>
          )}
        </div>
      </div>

      {overdueTaskItems.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          {/* The muted label is the only signal these are overdue — same row styling as
              anything else, no badge, no count, no "late"/"overdue" word on the row itself. */}
          <div style={{ fontSize: 13, fontWeight: 600, color: "#93A0AD", marginBottom: 10 }}>From earlier</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {visibleOverdue.map((it) => (
              <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", rowGap: 8 }}>
                <div style={{ width: 44, height: 44, margin: "-13px 0", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Checkbox checked={false} onClick={it.onToggle} color={it.col} />
                </div>
                <button
                  onClick={it.onOpen}
                  style={{ flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", padding: 0, fontSize: 15, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
                >
                  {it.title}
                </button>
                {it.onMoveToToday && (
                  <button
                    onClick={it.onMoveToToday}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#93A0AD", fontSize: 13, fontWeight: 500, textDecoration: "underline", minHeight: 44, minWidth: 44, padding: "0 12px", flexShrink: 0 }}
                  >
                    Move to today
                  </button>
                )}
                {editingOverdueId === it.id ? (
                  <input
                    type="date"
                    autoFocus
                    value={it.date || ""}
                    onChange={(e) => it.onSetDate?.(e.target.value)}
                    onBlur={() => setEditingOverdueId(null)}
                    {...noTypeDateProps}
                    style={{ ...inputStyle, width: 130, fontSize: 11.5, padding: "3px 6px", minHeight: 44 }}
                  />
                ) : (
                  it.onSetDate && (
                    <button
                      onClick={() => setEditingOverdueId(it.id)}
                      title={`${formatShortDate(it.date)} (tap to change)`}
                      style={{ background: "none", border: "none", padding: "0 4px", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", minHeight: 44, minWidth: 44, flexShrink: 0 }}
                    >
                      <span style={{ fontSize: 12, color: "#93A0AD" }}>{formatShortDate(it.date)}</span>
                    </button>
                  )
                )}
              </div>
            ))}
            {hiddenOverdueCount > 0 && (
              <button
                onClick={() => setShowAllOverdue(true)}
                style={{ alignSelf: "flex-start", background: "none", border: "none", padding: 0, fontSize: 12.5, color: "#93A0AD", fontWeight: 500, cursor: "pointer" }}
              >
                +{hiddenOverdueCount} more
              </button>
            )}
          </div>
        </div>
      )}

      {sortedAll.length === 0 ? (
        <div style={{ fontSize: 15, color: "#8FCBA3", padding: "8px 0 4px" }}>Nothing on your plate. Nice work.</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {relevant.map((it) => {
            // A goal action's/plain task's `date` is the day it's currently scheduled/
            // shown on (can drift from its real due date — a multi-day action's work
            // window, or a task that's been carried forward) — `dueDate` is the actual
            // deadline, so every urgency/badge check below reads against that instead.
            // An item kind with no separate due-date concept just falls back to `it.date`.
            const badgeDate = it.dueDate ?? it.date;
            const overdue = badgeDate && badgeDate < todayISO;
            const dueToday = badgeDate === todayISO;
            // Same urgencyInfo everything else in the app uses — so the label here reads
            // exactly like every other "N days overdue"/"Urgent — N days left" badge,
            // instead of a hand-rolled duplicate that drifted from it ("Overdue" with no
            // count, "Urgent — Nd left" abbreviated differently).
            const info = badgeDate ? urgencyInfo(badgeDate, false, it.leadDays) : null;
            const urgent = !overdue && !dueToday && info?.tone === "danger";
            const waitingOnWindow = !it.isGroup && badgeDate && it.leadDays && !overdue && !dueToday && !urgent; // has a date+leadDays but the window hasn't opened yet
            const active = it.isGroup || overdue || dueToday || urgent; // full-priority state
            // A due-today row used to show nothing here at all, while every other date
            // showed something — inconsistent enough to look broken. Now it always says so.
            const tagLabel = overdue || urgent || dueToday ? info.label : null;
            // Group/edu-session/deadline/goal rows don't carry a leadDays of their own
            // (see above), so tagLabel/waitingOnWindow stay silent for them outside the
            // overdue case — this fills that gap with a plain "due tomorrow"/"in N days"
            // read on the real date, whenever nothing else already said something about it.
            const showPlainDue = !it.done && !tagLabel && !waitingOnWindow && badgeDate && badgeDate !== todayISO;
            // Several of this same assignment's own sessions already came and went undone
            // — worth a nudge to switch to something else for a while, same as Dashboard's
            // own "Anytime today" row gives it.
            const stuckOnThis = !it.done && (staleSessionCount(tasks, { eduId: it.eduId, groupId: it.groupId }, todayISO) >= STALE_SESSION_THRESHOLD || isStalePlainTask(it, todayISO));
            // A group/Education row gets the same tappable picker as a plain task —
            // "push to tomorrow" and "open focus timer" both still make sense on one of
            // its steps; the modal itself (see WhatsInTheWayModal's isBreakdownStep) just
            // drops the "break it down" option for these, since they're already broken
            // into steps. `focusId` (not `id`, which is a synthetic group/edu composite
            // for a groupItems row) is always the real underlying task id.
            const stuckIsActionable = stuckOnThis && onOpenWhatsInTheWay && it.focusId;
            return (
              <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 10, opacity: it.done ? 0.5 : active ? 1 : 0.85 }}>
                <Checkbox
                  checked={!!it.done}
                  onClick={it.onToggle}
                  color={it.col}
                  title={it.isEduSession ? "Marks today's session done, not the whole assignment" : undefined}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <button
                    onClick={it.onOpen}
                    style={{
                      display: "block", width: "100%", textAlign: "left", background: "none", border: "none", padding: 0,
                      fontSize: 15, fontWeight: 400,
                      color: INK,
                      textDecoration: it.done ? "line-through" : "none",
                      whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                    }}
                  >
                    {it.isGoalItem && <span style={{ fontWeight: 400, color: "#B4BCC5" }}>Goal: </span>}
                    <WorkTitle title={it.title} mutedColor="#B4BCC5" />
                  </button>
                  {it.subLabel && <div style={{ fontSize: 11, color: "#B4BCC5", marginTop: 1 }}>{it.subLabel}</div>}
                  {it.extraDueSteps && it.extraDueSteps.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4, paddingLeft: 15 }}>
                      {it.extraDueSteps.map((s) => (
                        <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <Checkbox checked={false} onClick={(e) => { e.stopPropagation(); s.onToggle(); }} color={it.col} size={12} />
                          <span style={{ fontSize: 11, color: "#B4BCC5" }}>{s.title}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {stuckOnThis && (
                    stuckIsActionable ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); onOpenWhatsInTheWay(it.focusId); }}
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
                {!it.done && tagLabel && (
                  // Same flattened, always-neutral tone the shared UrgencyBadge renders
                  // everywhere else (Dashboard included) — overdue/urgent/due-today all
                  // say something different, but none of them get a colored alarm here.
                  <div style={{ fontSize: 11, color: TONE.neutral.text, whiteSpace: "nowrap", fontWeight: 600, flexShrink: 0 }}>{tagLabel}</div>
                )}
                {!it.done && waitingOnWindow && (
                  <div style={{ fontSize: 11, color: "#B4BCC5", whiteSpace: "nowrap", flexShrink: 0 }}>due {formatShortDate(badgeDate)}</div>
                )}
                {showPlainDue && (
                  <div style={{ flexShrink: 0 }}><UrgencyBadge iso={badgeDate} done={false} leadDays={null} /></div>
                )}
                {it.onRemove && (
                  <button onClick={it.onRemove} className="btn-delete" style={deleteBtn}>×</button>
                )}
              </div>
            );
          })}
          {hiddenCount > 0 && (
            <button
              onClick={() => setExpanded(true)}
              style={{ alignSelf: "flex-start", background: "none", border: "none", padding: 0, fontSize: 12.5, color: "#93A0AD", fontWeight: 500, cursor: "pointer" }}
            >
              Show {hiddenCount} more
            </button>
          )}
          {expanded && sortedAll.length > VISIBLE_CAP && (
            <button
              onClick={() => setExpanded(false)}
              style={{ alignSelf: "flex-start", background: "none", border: "none", padding: 0, fontSize: 12.5, color: "#93A0AD", fontWeight: 500, cursor: "pointer" }}
            >
              Show less
            </button>
          )}
        </div>
      )}

      {whatNowOpen && <WhatNowModal items={actionable} onClose={() => setWhatNowOpen(false)} onOpenFocus={onOpenFocus} />}
    </div>
  );
}
