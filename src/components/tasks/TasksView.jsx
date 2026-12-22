import { useState } from "react";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { useCategoryColors, useCategoryKeys } from "../../hooks/CategoryColorsContext";
import { addDays, dayBefore, distributeDatesByLoad, groupItemsByDate, lightestDateInRange, sessionMinutesByLoad, timeToDecimal, toISO } from "../../lib/dateHelpers";
import { compareTaskPriority } from "../../lib/taskPriority";
import { uid } from "../../lib/id";
import { sanitizeStepTitle } from "../../lib/text";
import { askAI, daySchedule, photosForAI } from "../../lib/ai";
import { inputStyle, primaryBtn } from "../../lib/styles";
import { AddRow, DatePickerButton, EmptyState, List, SectionHeader, SubHeader } from "../shared/Misc";
import BreakdownPreviewModal from "../shared/BreakdownPreviewModal";
import PhotoPicker from "../shared/PhotoPicker";
import TodaySection, { isTaskInToday } from "./TodaySection";
import GroupedTaskRow from "./GroupedTaskRow";
import EduDeadlineRow from "./EduDeadlineRow";
import GoalDeadlineRow from "./GoalDeadlineRow";
import TaskRow from "./TaskRow";
import { FIELD_TINT, INK, PRIMARY_TINT, SURFACE } from "../../lib/constants";

const fieldLabelStyle = { fontSize: 11.5, color: "#93A0AD", fontWeight: 600, marginBottom: 6 };

export default function TasksView({ tasks, events, onAddTask, onToggleDone, onCheckOffStep, onCheckOffNoteStep, onSetCategory, onRemove, onRemoveGroup, onOpenTaskDetail, onSetDate, onRescheduleTask, onSetStart, onUpdateGroupDueDate, onOpenFocus, eduItems, onSetEduDone, onUpdateEduDeadline, onAddEduSession, onRemoveEduItem, onGoToEducation, goalActionChips, goalMilestoneChips, onToggleGoalChip, onGoToGoals, educationCategory, onOpenWhatsInTheWay, stressLightened, blockedDates }) {
  const CATEGORY_COLORS = useCategoryColors();
  const categoryKeys = useCategoryKeys();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [category, setCategory] = useState("Personal");
  const [showMore, setShowMore] = useState(false);
  // The quick-add row stays collapsed behind a single "+ New Task" button until you
  // actually want to add one, instead of always taking up space at the top of the list.
  const [showAddForm, setShowAddForm] = useState(false);
  const [useAI, setUseAI] = useState(false); // "Break it into steps" — for a task that's really a multi-day project
  const [scheduleMode, setScheduleMode] = useState("every"); // "every" = use the whole window, "pick" = cap it to N free days
  const [pickDaysCount, setPickDaysCount] = useState(""); // how many days, not which — see distributeDatesByLoad's maxDays
  const [startFrom, setStartFrom] = useState("today"); // "today" or "tomorrow" — only matters in "every day" mode
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState([]);
  const [breakingDown, setBreakingDown] = useState(false);
  const [breakdownError, setBreakdownError] = useState(null);
  const [pendingPlan, setPendingPlan] = useState(null); // { items } — shown for review before anything is added
  const [showInToday, setShowInToday] = useState(false);
  const [showLater, setShowLater] = useState(false); // "Later" bucket in the main list stays collapsed by default — don't turn a long task list into its own wall of overwhelm
  // Checking something off here shouldn't yank it out of the list mid-glance — same
  // session-local carry-over TodaySection gives its own rows: it stays put, visibly
  // struck through, until this view is freshly loaded again.
  const [justDone, setJustDone] = useState(() => new Set());
  const markJustDone = (id) => setJustDone((prev) => new Set(prev).add(id));
  const todayISO = toISO(new Date());
  const handleToggleDone = (id, done) => {
    if (done) markJustDone(id);
    onToggleDone(id, done);
  };
  const handleSetEduDone = (id, done) => {
    if (done) markJustDone(`edu-${id}`);
    onSetEduDone(id, done);
  };

  const resetForm = () => {
    setTitle(""); setDate(""); setTime(""); setDetails(""); setPhotos([]); setBreakdownError(null); setUseAI(false); setScheduleMode("every"); setPickDaysCount(""); setStartFrom("today"); setShowMore(false); setShowAddForm(false);
  };

  const breakDownTask = async () => {
    if (!title.trim() || !date || breakingDown) return;
    setBreakingDown(true);
    setBreakdownError(null);
    try {
      const data = await askAI("generate-task-plan", {
        title: title.trim(), details: details.trim(), dueDate: date, lightened: stressLightened,
        images: photosForAI(photos), schedule: daySchedule(date, tasks, events, blockedDates),
      });
      const rawSteps = (data?.steps || []).filter((s) => s.title);
      if (rawSteps.length === 0) throw new Error(data?.problem || "No steps came back. Try adding a bit more detail.");
      const steps = rawSteps.map((s) => sanitizeStepTitle(s.title));
      const stepMinutes = rawSteps.map((s) => (typeof s.minutes === "number" ? s.minutes : 60));

      const todayISO = toISO(new Date());
      // "Every day" mode normally starts today (if there's still time before it's due) —
      // "starting tomorrow" instead skips today entirely, for whenever today's already
      // spoken for and the first step shouldn't land on it. Only relevant in "every day"
      // mode; "pick days" already lets the day-count itself account for that.
      const defaultStartISO = date > todayISO ? todayISO : date;
      const startISO = scheduleMode === "every" && startFrom === "tomorrow"
        ? (toISO(addDays(new Date(), 1)) > date ? date : toISO(addDays(new Date(), 1)))
        : defaultStartISO;
      const lastWorkDay = dayBefore(date);
      const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
      const maxDays = scheduleMode === "pick" && Number(pickDaysCount) >= 1 ? Number(pickDaysCount) : null;
      // Never schedule a step on the day right before a test — that day's for studying,
      // not for also starting on an unrelated project, even if the calendar happens to
      // look quiet on it. Unioned with whatever the student's herself marked fully
      // off-limits (see Calendar's long-press) — either reason excludes a day outright.
      const examEveDates = (eduItems || []).filter((e) => e.type === "Assessment" && e.dueDate).map((e) => dayBefore(e.dueDate));
      const effectiveBlockedDates = new Set([...examEveDates, ...(blockedDates || [])]);
      const dates = distributeDatesByLoad(startISO, endISO, steps.length, tasks, events, maxDays, undefined, effectiveBlockedDates);
      // distributeDatesByLoad spreads steps evenly across the whole window rather than
      // packing from the front — so shifting the window's start to tomorrow isn't enough
      // on its own; the first step could still land days into it. "Starting tomorrow"
      // means the first step IS tomorrow, so force it explicitly (dates[0] is already the
      // earliest of the batch by construction, so this can't collide with dates[1]).
      if (scheduleMode === "every" && startFrom === "tomorrow" && dates.length > 0) dates[0] = startISO;
      // A quieter day gets a longer sitting, a day already carrying other tasks/events gets
      // a shorter one — same load-aware idea distributeDatesByLoad already uses to pick
      // WHICH days, applied here to how much time each one actually gets (same pattern
      // App.jsx's addEduItem uses for Education work sessions). Starts from each step's OWN
      // minutes estimate (see generate-task-plan) rather than one flat number for all of them.
      // When there isn't enough runway before it's due to give every step its own day,
      // distributeDatesByLoad packs more than one onto the same date instead — several
      // small steps sharing a day (shown as one row with its little steps listed as
      // notes, see groupItemsByDate below) reads as an approachable bundle, not an
      // overflow to avoid. That day's duration is the SUM of everything actually packed
      // onto it, capped at 90 minutes — about two steps' worth at most, never "this one
      // day got a 3-hour block."
      const dateCounts = {};
      dates.forEach((d) => { dateCounts[d] = (dateCounts[d] || 0) + 1; });
      const singleIdxs = dates.map((_, i) => i).filter((i) => dateCounts[dates[i]] === 1);
      const singleMinutes = sessionMinutesByLoad(singleIdxs.map((i) => dates[i]), tasks, events, singleIdxs.map((i) => stepMinutes[i]), { min: 20, max: 45 });
      const minutesByDate = {};
      singleIdxs.forEach((i, j) => { minutesByDate[dates[i]] = singleMinutes[j]; });
      dates.forEach((d, i) => {
        if (dateCounts[d] > 1) minutesByDate[d] = Math.min(90, (minutesByDate[d] || 0) + stepMinutes[i]);
      });
      const items = groupItemsByDate(steps.map((stepTitle, i) => ({ title: stepTitle, date: dates[i] })), title.trim())
        .map((it) => ({ ...it, duration: minutesByDate[it.date] }));
      setPendingPlan({ items });
    } catch (e) {
      setBreakdownError(e.message || "Couldn't reach the planner. It may not be set up yet.");
    } finally {
      setBreakingDown(false);
    }
  };

  const confirmPlan = () => {
    if (!pendingPlan || pendingPlan.items.length === 0) return;
    // More than one step — group them under one collapsed row in the Tasks list instead
    // of showing a row per day. A single-step "breakdown" just becomes a normal task.
    const groupId = pendingPlan.items.length > 1 ? uid() : null;
    const groupTitle = groupId ? title.trim() : null;
    // The group's own overall due date/time (separate from each step's work day) so it
    // shows up in the calendar's "Due" row like everything else that's actually due.
    const groupDueDate = groupId ? date : null;
    const groupDueStart = groupId && time ? timeToDecimal(time) : null;
    pendingPlan.items.forEach((it) => onAddTask({ title: it.title, date: it.date, start: null, duration: it.duration ?? null, category, groupId, groupTitle, groupDueDate, groupDueStart, notes: it.notes || null, dateManual: !!it.dateManual }));
    setPendingPlan(null);
    resetForm();
  };

  // A manual way to add another step to an already-created breakdown — e.g. right after
  // pushing its due date out and there's now more room. Lands on the lightest-loaded day
  // from the day after the group's current last step through the day before the due
  // date (floored at today), instead of mechanically taking the very next day regardless
  // of how busy it already is — with the group's own uniform title — same "rename later
  // if you want" flow as any new task.
  const addGroupStep = (group) => {
    const category = group.remainingItems[0]?.category || "Personal";
    const todayISO = toISO(new Date());
    const existingDates = group.remainingItems.map((t) => t.date).filter(Boolean).sort();
    const lastDate = existingDates[existingDates.length - 1];
    const dayAfterLast = lastDate ? toISO(addDays(new Date(lastDate + "T00:00:00"), 1)) : todayISO;
    const floor = dayAfterLast < todayISO ? todayISO : dayAfterLast;
    const cap = group.groupDueDate ? dayBefore(group.groupDueDate) : null;
    const newDate = cap ? (floor > cap ? cap : lightestDateInRange(floor, cap, tasks, events, new Set(blockedDates || []))) : floor;
    onAddTask({ title: group.groupTitle, date: newDate, start: null, duration: null, category, groupId: group.groupId, groupTitle: group.groupTitle, groupDueDate: group.groupDueDate, groupDueStart: group.groupDueStart, notes: null });
  };

  const add = () => {
    if (!title.trim()) return;
    if (useAI) { breakDownTask(); return; }
    const hasTime = date && time;
    // Tasks are one-off now — no repeat option. A chore or routine that comes back on
    // its own schedule belongs in Habits instead.
    // The date is just the due date now, stored as-is — no picking a "work day" for you.
    // A task with a future (or no) due date just sits in Today until you get to it, and
    // goes urgent a couple days out on its own (see TodaySection / defaultLeadDays).
    onAddTask({
      title: title.trim(),
      date: date || null,
      start: hasTime ? timeToDecimal(time) : null,
      duration: hasTime ? 60 : null,
      category,
    });
    resetForm();
  };

  // Tasks linked to an Education item (the auto-generated "Work on"/"Study" sessions for
  // assignments/tests/homework) stay out of the Upcoming Tasks list below — a week's
  // worth of near-identical "Work on: Essay" rows is exactly the clutter this list
  // shouldn't have. They still show up in Today (below) when they're due today, and
  // always on the Calendar for their actual day.
  const plainTasks = tasks.filter((t) => !t.eduId);

  // A "break it down" task collapses to one row (see GroupedTaskRow) instead of a row
  // per step — the Tasks list should show one task, not every day you're working on it.
  const byGroup = {};
  plainTasks.forEach((t) => {
    if (!t.groupId) return;
    (byGroup[t.groupId] ||= []).push(t);
  });
  const groupRows = Object.entries(byGroup)
    .map(([groupId, items]) => {
      // A step that's done stays in view (struck through) for the rest of the session
      // once it was checked off here — see justDone above — instead of disappearing
      // out of the expanded list the instant it's complete.
      const remainingItems = items.filter((t) => !t.done || justDone.has(t.id)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const withDueInfo = items.find((t) => t.groupDueDate);
      return {
        groupId,
        groupTitle: items.find((t) => t.groupTitle)?.groupTitle || "Task",
        groupDueDate: withDueInfo?.groupDueDate || null,
        groupDueStart: withDueInfo?.groupDueStart ?? null,
        items, remainingItems, doneCount: items.filter((t) => t.done).length, total: items.length,
      };
    })
    // remainingItems above already keeps a just-finished step around, so a group whose
    // very last step was just checked off here still has a length here — the whole
    // group only actually drops off once it was already fully done before this view
    // loaded.
    .filter((g) => g.remainingItems.length > 0);

  // A finished task lingers here, struck through, for the rest of the session (see
  // justDone) instead of dropping off the list the instant it's checked.
  const singleTasks = plainTasks.filter((t) => !t.groupId && (!t.done || justDone.has(t.id)));

  // Homework/assignment/assessment deadlines (not the day-by-day work sessions) show up here
  // too, so "what's due" is all in one place — homework, essays, everything.
  const eduDeadlines = (eduItems || []).filter((e) => e.dueDate && (!e.done || justDone.has(`edu-${e.id}`)));

  // Milestone due dates only — those are real deadlines. Individual goal actions are the
  // day-to-day small steps, so they show in Today instead, not here.
  const milestoneDeadlines = (goalMilestoneChips || []).filter((c) => !c.done);

  // Same shared ordering Dashboard's "Anytime today" and Tasks' own Today glance above
  // sort by (see compareTaskPriority) — due date always wins first (urgent tier, then
  // soonest due date), with kind (assignment work, then studying, then homework) only
  // breaking a tie between two things due the exact same day. A manual drag from
  // Dashboard wins over all of that too, so a reorder
  // shows up the same way here as it does there. Each wrapper carries its own title/groupId/
  // eduType/orderIndex/orderSetDate passthrough so the shared comparator (which only
  // knows about those generic fields, not this file's `task`/`group`/`edu`/`chip` shapes)
  // can read them; a group/deadline/milestone has no single duration of its own, so it
  // just sits at a neutral default there rather than always winning or losing a tie.
  const combined = [
    ...singleTasks.map((t) => ({ type: "single", date: t.date, task: t, title: t.title, duration: t.duration, orderIndex: t.orderIndex, orderSetDate: t.orderSetDate })),
    ...groupRows.map((g) => ({ type: "group", date: g.groupDueDate || g.remainingItems[0]?.date || null, group: g, title: g.groupTitle, groupId: g.groupId, duration: null })),
    ...eduDeadlines.map((e) => ({ type: "edu", date: e.dueDate, edu: e, title: e.title, eduType: e.type, duration: null })),
    ...milestoneDeadlines.map((c) => ({ type: "goal", date: c.date, chip: c, title: c.title, duration: null })),
  ].sort((a, b) => compareTaskPriority(a, b, todayISO));

  // Today, at the top of this page, already lists some of these. Listing them again right
  // underneath made the page read as twice the work, so they sit behind one button here,
  // which is still where their dates, category and steps can be edited.
  const isInToday = (item) => {
    const due = (t) => !t.done && t.date && t.date <= todayISO;
    if (item.type === "single") return isTaskInToday(item.task, todayISO);
    if (item.type === "group") return item.group.items.some(due);
    if (item.type === "edu") {
      const sessions = tasks.filter((t) => t.eduId === item.edu.id);
      return sessions.length > 0 ? sessions.some(due) : item.edu.dueDate <= todayISO;
    }
    return false; // a milestone's deadline never shows in Today, only its steps do
  };
  const inTodayItems = combined.filter(isInToday);
  const rest = combined.filter((item) => !isInToday(item));

  // Same instinct as Today's cap — a long flat list is its own kind of overwhelm. Split
  // into what actually needs attention this week (overdue counts as "this week" too) vs.
  // everything further out or with no date at all, which stays collapsed until you ask.
  const weekAheadISO = toISO(addDays(new Date(), 7));
  const thisWeekItems = rest.filter((item) => item.date && item.date <= weekAheadISO);
  const laterItems = rest.filter((item) => !item.date || item.date > weekAheadISO);

  // No stored series id for repeating edu items — same "rest of the series" logic as
  // Education's own delete control (see EducationView's eduHasFollowing), so deleting an
  // assignment from here offers the same "this one" vs. "+ following" choice.
  const eduHasFollowing = (item) =>
    eduItems.some((e) => e.id !== item.id && e.title === item.title && e.type === item.type && e.subject === item.subject && e.dueDate >= item.dueDate);

  const renderComboItem = (item) => {
    if (item.type === "single") {
      return <TaskRow key={item.task.id} t={item.task} onToggleDone={handleToggleDone} onSetCategory={onSetCategory} onRemove={onRemove} onOpenDetail={onOpenTaskDetail} onOpenFocus={onOpenFocus} onSetDate={onSetDate} onSetStart={onSetStart} onCheckOffNoteStep={onCheckOffNoteStep} showDate />;
    }
    if (item.type === "edu") {
      const sessions = tasks.filter((t) => t.eduId === item.edu.id && (!t.done || justDone.has(t.id))).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
      const allSessions = tasks.filter((t) => t.eduId === item.edu.id);
      return (
        <EduDeadlineRow
          key={`edu-${item.edu.id}`}
          item={item.edu}
          col={CATEGORY_COLORS[educationCategory] || CATEGORY_COLORS.Personal}
          sessions={sessions}
          doneCount={allSessions.filter((t) => t.done).length}
          total={allSessions.length}
          onToggleItemDone={handleSetEduDone}
          onToggleDone={handleToggleDone}
          onSetCategory={onSetCategory}
          onRemove={onRemove}
          onOpenDetail={onOpenTaskDetail}
          onOpenFocus={onOpenFocus}
          onSetDate={onSetDate}
          onSetStart={onSetStart}
          onUpdateDeadline={onUpdateEduDeadline}
          onAddSession={onAddEduSession ? () => onAddEduSession(item.edu.id) : null}
          onRemoveItem={onRemoveEduItem}
          hasFollowing={eduHasFollowing(item.edu)}
          onOpen={onGoToEducation}
        />
      );
    }
    if (item.type === "goal") {
      // A milestone's "done" is derived from whether all its actions are done — there's
      // no independent toggle for it, so the checkbox just takes you to Goals too, same
      // as clicking the row itself.
      return <GoalDeadlineRow key={`goal-${item.chip.id}`} item={item.chip} onToggle={onGoToGoals} onOpen={onGoToGoals} />;
    }
    return (
      <GroupedTaskRow
        key={item.group.groupId}
        groupTitle={item.group.groupTitle}
        groupDueDate={item.group.groupDueDate}
        groupDueStart={item.group.groupDueStart}
        remainingItems={item.group.remainingItems}
        doneCount={item.group.doneCount}
        total={item.group.total}
        onToggleDone={handleToggleDone}
        onCheckOffStep={onCheckOffStep}
        onCheckOffNoteStep={onCheckOffNoteStep}
        onSetCategory={onSetCategory}
        onRemove={onRemove}
        onRemoveGroup={onRemoveGroup ? () => onRemoveGroup(item.group.groupId) : null}
        onOpenDetail={onOpenTaskDetail}
        onOpenFocus={onOpenFocus}
        onSetDate={onSetDate}
        onSetStart={onSetStart}
        onSetGroupDeadline={(newDate, newStart) => onUpdateGroupDueDate(item.group.groupId, newDate, newStart)}
        onAddStep={() => addGroupStep(item.group)}
      />
    );
  };

  return (
    <div>
      <SectionHeader
        title="Tasks"
        right={
          !showAddForm && (
            <button
              onClick={() => setShowAddForm(true)}
              className="btn-primary hoverable"
              style={{ ...primaryBtn, display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Plus size={14} strokeWidth={2.5} /> New Task
            </button>
          )
        }
      />

      <TodaySection
        tasks={tasks}
        onToggleDone={handleToggleDone}
        onCheckOffStep={onCheckOffStep}
        onRemove={onRemove}
        onOpenFocus={onOpenFocus}
        onSetDate={onSetDate}
        onRescheduleTask={onRescheduleTask}
        eduItems={eduItems}
        onSetEduDone={handleSetEduDone}
        onGoToEducation={onGoToEducation}
        goalChips={goalActionChips}
        onToggleGoalChip={onToggleGoalChip}
        onGoToGoals={onGoToGoals}
        educationCategory={educationCategory}
        onOpenWhatsInTheWay={onOpenWhatsInTheWay}
      />

      <div data-tour="tasks-add">
        {showAddForm && (
          <>
            <AddRow>
              <input
                autoFocus
                placeholder="Write a task and hit Enter..."
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && add()}
                style={{ ...inputStyle, flex: 1 }}
              />
              <button onClick={add} disabled={breakingDown} className="btn-primary" style={{ ...primaryBtn, opacity: breakingDown ? 0.6 : 1 }}>
                {useAI ? (breakingDown ? "Breaking it down..." : "Break it down for me") : "Add"}
              </button>
              <button onClick={resetForm} title="Cancel" style={{ background: "none", border: "none", color: "#C2C9D1", fontSize: 20, cursor: "pointer", padding: "0 4px" }}>
                ×
              </button>
            </AddRow>
            <button
              onClick={() => setShowMore((x) => !x)}
              className="hoverable"
              style={{
                display: "inline-flex", alignItems: "center", gap: 5, background: FIELD_TINT,
                border: "none", borderRadius: 10, padding: "6px 12px 6px 9px",
                fontSize: 12, fontWeight: 600, color: "#7B8794", cursor: "pointer",
                marginBottom: showMore ? 10 : 16,
              }}
            >
              {showMore ? <ChevronUp size={13} strokeWidth={2.5} /> : <Plus size={13} strokeWidth={2.5} />}
              {showMore ? "Hide options" : "Due date, category, or break it down for a bigger task"}
            </button>
          </>
        )}
      </div>

      {showMore && (
        <div style={{ background: SURFACE, borderRadius: 14, padding: "16px 18px", marginBottom: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <div>
            <div style={fieldLabelStyle}>Due by</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <DatePickerButton value={date} onChange={(e) => setDate(e.target.value)} title="Optional: a task with no due date just sits in Today until you finish it" placeholder="Due date" />
              {date && (
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} title="Optional: a specific time it's due, works fine alongside breaking it down" style={{ ...inputStyle, width: 112, padding: "4px 8px", fontSize: 12.5 }} />
              )}
            </div>
          </div>

          <div data-tour="tasks-category">
            <div style={fieldLabelStyle}>Category</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {categoryKeys.map((c) => (
                <button
                  key={c}
                  onClick={() => setCategory(c)}
                  style={{
                    padding: "4px 11px", borderRadius: 10, fontSize: 11.5, fontWeight: 600, border: "none",
                    background: category === c ? CATEGORY_COLORS[c].bg : FIELD_TINT,
                    color: category === c ? INK : "#93A0AD",
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
            {category === educationCategory && (
              <div style={{ fontSize: 11.5, color: "#7B8794", background: FIELD_TINT, borderRadius: 10, padding: "8px 10px", marginTop: 8 }}>
                A test, essay, or homework plans better from{" "}
                <button
                  type="button"
                  onClick={onGoToEducation}
                  style={{ background: "none", border: "none", padding: 0, font: "inherit", fontWeight: 600, color: "var(--primary-dark, #5849C4)", cursor: "pointer", textDecoration: "underline" }}
                >
                  {educationCategory}
                </button>{" "}
                instead — it plans work sessions and tracks toward your grade automatically.
              </div>
            )}
          </div>

          {date && (
            <div>
              <div style={fieldLabelStyle}>Bigger than one sitting?</div>
              {!useAI ? (
                // One small button — the schedule/details choices only show up once you've
                // turned it on, instead of competing for attention up front.
                <button
                  onClick={() => setUseAI(true)}
                  className="hoverable"
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5, background: FIELD_TINT, border: "none",
                    borderRadius: 10, padding: "5px 11px 5px 8px", fontSize: 11.5, fontWeight: 600, color: "#7B8794", cursor: "pointer",
                  }}
                >
                  <Plus size={12} strokeWidth={2.5} /> Break it down with AI
                </button>
              ) : (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <div
                      style={{
                        padding: "5px 10px", borderRadius: 10, fontSize: 11.5, fontWeight: 600,
                        border: "none", background: PRIMARY_TINT, color: "#1A1A2E",
                      }}
                      title="Splits it into named steps leading up to this date, collapsed into one row you can expand"
                    >
                      Break it down with AI
                    </div>
                    <button
                      onClick={() => { setUseAI(false); setScheduleMode("every"); }}
                      title="Cancel"
                      style={{ background: "none", border: "none", color: "#C2C9D1", fontSize: 15, cursor: "pointer", padding: "0 4px" }}
                    >
                      ×
                    </button>
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 2, background: FIELD_TINT, borderRadius: 10, padding: 3 }}>
                      <button
                        onClick={() => setScheduleMode("every")}
                        style={{
                          padding: "5px 10px", borderRadius: 8, fontSize: 11.5, fontWeight: scheduleMode === "every" ? 600 : 500, border: "none",
                          background: scheduleMode === "every" ? "#fff" : "transparent",
                          color: scheduleMode === "every" ? "#1A1A2E" : "#93A0AD",
                          boxShadow: scheduleMode === "every" ? "0 1px 3px rgba(26,26,46,0.12)" : "none",
                        }}
                        title="Steps can land on any day between now and the due date"
                      >
                        Every day
                      </button>
                      <button
                        onClick={() => setScheduleMode("pick")}
                        style={{
                          padding: "5px 10px", borderRadius: 8, fontSize: 11.5, fontWeight: scheduleMode === "pick" ? 600 : 500, border: "none",
                          background: scheduleMode === "pick" ? "#fff" : "transparent",
                          color: scheduleMode === "pick" ? "#1A1A2E" : "#93A0AD",
                          boxShadow: scheduleMode === "pick" ? "0 1px 3px rgba(26,26,46,0.12)" : "none",
                        }}
                        title="Only use a set number of your least-busy days (this figures out which ones)"
                      >
                        Pick days
                      </button>
                    </div>
                    {scheduleMode === "pick" && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8 }}>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          placeholder="Days"
                          value={pickDaysCount}
                          onChange={(e) => setPickDaysCount(e.target.value)}
                          title="How many days you're free to spread this across (picks your quietest days automatically)"
                          style={{ ...inputStyle, width: 70 }}
                        />
                        <span style={{ fontSize: 12, color: "#93A0AD" }}>days you're free</span>
                      </div>
                    )}
                    {scheduleMode === "every" && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                        <span style={{ fontSize: 12, color: "#93A0AD" }}>Starting</span>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 2, background: FIELD_TINT, borderRadius: 9, padding: 3 }}>
                          {["today", "tomorrow"].map((f) => (
                            <button
                              key={f}
                              onClick={() => setStartFrom(f)}
                              style={{
                                padding: "4px 10px", borderRadius: 7, fontSize: 11.5, fontWeight: startFrom === f ? 600 : 500, textTransform: "capitalize", border: "none",
                                background: startFrom === f ? "#fff" : "transparent",
                                color: startFrom === f ? "#1A1A2E" : "#93A0AD",
                                boxShadow: startFrom === f ? "0 1px 3px rgba(26,26,46,0.12)" : "none",
                              }}
                            >
                              {f}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <textarea
                      value={details}
                      onChange={(e) => setDetails(e.target.value)}
                      placeholder="Optional details to help break it down (what's the deliverable, who's it for)"
                      rows={2}
                      style={{ ...inputStyle, width: "100%", resize: "vertical" }}
                    />
                    <PhotoPicker photos={photos} onChange={(update) => { setPhotos(update); setBreakdownError(null); }} disabled={breakingDown} />
                    {breakdownError && <div style={{ fontSize: 12, color: "#B03A3A", marginTop: 6 }}>{breakdownError}</div>}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {combined.length === 0 ? (
        <>
          <SubHeader>Tasks</SubHeader>
          <EmptyState text="No tasks yet. Add one above or click a cell on the Calendar." icon="task-list-clipboard-check" />
        </>
      ) : (
        <>
          <SubHeader>This week</SubHeader>
          {thisWeekItems.length === 0 ? (
            <EmptyState text={inTodayItems.length > 0 ? "Nothing else due this week." : "Nothing due this week."} />
          ) : (
            <List>{thisWeekItems.map(renderComboItem)}</List>
          )}

          {inTodayItems.length > 0 && (
            <>
              <button
                onClick={() => setShowInToday((x) => !x)}
                aria-expanded={showInToday}
                className="hoverable"
                style={{
                  display: "flex", alignItems: "center", gap: 5, background: FIELD_TINT, border: "none",
                  borderRadius: 10, padding: "6px 12px 6px 9px", fontSize: 12, fontWeight: 600, color: "#7B8794", cursor: "pointer",
                  marginTop: 14, marginBottom: showInToday ? 10 : 0,
                }}
              >
                {showInToday ? <ChevronUp size={13} strokeWidth={2.5} /> : <ChevronDown size={13} strokeWidth={2.5} />}
                {showInToday ? "Hide what's in Today" : `Edit the ${inTodayItems.length} already in Today`}
              </button>
              {showInToday && <List>{inTodayItems.map(renderComboItem)}</List>}
            </>
          )}

          {laterItems.length > 0 && (
            <>
              <button
                onClick={() => setShowLater((x) => !x)}
                className="hoverable"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5, background: FIELD_TINT, border: "none",
                  borderRadius: 10, padding: "6px 12px 6px 9px", fontSize: 12, fontWeight: 600, color: "#7B8794", cursor: "pointer",
                  marginTop: 14, marginBottom: showLater ? 10 : 0,
                }}
              >
                {showLater ? <ChevronUp size={13} strokeWidth={2.5} /> : <ChevronDown size={13} strokeWidth={2.5} />}
                {showLater ? "Hide later tasks" : `${laterItems.length} more later / no date`}
              </button>
              {showLater && <List>{laterItems.map(renderComboItem)}</List>}
            </>
          )}
        </>
      )}

      {pendingPlan && (
        <BreakdownPreviewModal
          heading={title || "Your task"}
          items={pendingPlan.items}
          onChangeItems={(items) => setPendingPlan((p) => ({ ...p, items }))}
          onConfirm={confirmPlan}
          onCancel={() => setPendingPlan(null)}
        />
      )}
    </div>
  );
}
