import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./hooks/AuthProvider";
import { useProfile } from "./hooks/useProfile";
import { useEvents } from "./hooks/useEvents";
import { useTasks } from "./hooks/useTasks";
import { useGoals } from "./hooks/useGoals";
import { useHabits } from "./hooks/useHabits";
import { useLists } from "./hooks/useLists";
import { useEduItems } from "./hooks/useEduItems";
import { useGrades } from "./hooks/useGrades";
import { useUsageTracking } from "./hooks/useUsageTracking";
import { useFeedback } from "./hooks/useFeedback";
import { supabase } from "./lib/supabase";
import { askAI, daySchedule, photosForAI } from "./lib/ai";
import { undoableMoves, mergeMoves, movesLabel } from "./lib/autoMoves";

import AuthScreen from "./components/auth/AuthScreen";
import ResetPasswordScreen from "./components/auth/ResetPasswordScreen";
import Sidebar from "./components/nav/Sidebar";
import DashboardView from "./components/dashboard/DashboardView";
import CalendarView from "./components/calendar/CalendarView";
import MonthView from "./components/calendar/MonthView";
import QuickAddModal from "./components/calendar/QuickAddModal";
import GroupDetailModal from "./components/calendar/GroupDetailModal";
import GoalChipModal from "./components/calendar/GoalChipModal";
import TasksView from "./components/tasks/TasksView";
import FocusTimerModal from "./components/focus/FocusTimerModal";
import TaskDetailModal from "./components/tasks/TaskDetailModal";
import UndoToast from "./components/shared/UndoToast";
import HomeworkFollowUpToast from "./components/shared/HomeworkFollowUpToast";
import SaveErrorToast from "./components/shared/SaveErrorToast";
import CompletionToast from "./components/shared/CompletionToast";
import { reportCompletion } from "./lib/completionCelebration";
import { useUndoableDelete } from "./hooks/useUndoableDelete";
import { useDarkMode } from "./hooks/useDarkMode";
import { usePushNotifications } from "./hooks/usePushNotifications";
import EduSessionsModal from "./components/education/EduSessionsModal";
import { CategoryColorsProvider } from "./hooks/CategoryColorsContext";
import PullToRefresh from "./components/shared/PullToRefresh";

// These pages aren't needed for first paint (the app opens on Calendar) — loading them
// as separate chunks keeps the initial bundle smaller. Calendar/Tasks stay eager since
// they're where the app actually starts.
const GoalsView = lazy(() => import("./components/goals/GoalsView"));
const HabitsView = lazy(() => import("./components/habits/HabitsView"));
const ListsView = lazy(() => import("./components/lists/ListsView"));
const EducationView = lazy(() => import("./components/education/EducationView"));
const GradesView = lazy(() => import("./components/grades/GradesView"));
// Opened now and then, or once ever, so nobody should wait on them to see their day.
// Each carries its own Suspense so opening one never blanks the page behind it.
const lazyModal = (load) => {
  const Loaded = lazy(load);
  return function LazyModal(props) {
    return <Suspense fallback={null}><Loaded {...props} /></Suspense>;
  };
};
const FeedbackModal = lazyModal(() => import("./components/shared/FeedbackModal"));
const CanvasImportModal = lazyModal(() => import("./components/nav/CanvasImportModal"));
const SettingsModal = lazyModal(() => import("./components/nav/SettingsModal"));
const TourOverlay = lazyModal(() => import("./components/nav/TourOverlay"));
const WeeklyReviewModal = lazyModal(() => import("./components/review/WeeklyReviewModal"));
const OnboardingQuiz = lazyModal(() => import("./components/onboarding/OnboardingQuiz"));
const SearchModal = lazyModal(() => import("./components/shared/SearchModal"));

import { addDays, assessmentStudyDates, dateRangeISO, dayBefore, distributeDatesByLoad, groupItemsByDate, lightestDateInRange, repeatDates, sessionMinutesByLoad, startOfWeek, studyRampMinutes, timeToDecimal, toISO } from "./lib/dateHelpers";
import { sanitizeStepTitle } from "./lib/text";
import { reportSaveError } from "./lib/saveErrors";
import { uid } from "./lib/id";
import BreakdownPreviewModal from "./components/shared/BreakdownPreviewModal";
import WhatsInTheWayModal from "./components/shared/WhatsInTheWayModal";
import StressCheckInModal from "./components/shared/StressCheckInModal";
import { applyEarlyCompletionShift, applyOverdueSessionOps, applyStressLighten, isPinned, planClearBlockedDay, planEarlyCompletionShift, planOverdueSessionReflow, planPushTaskToNextDay, planStressLighten } from "./lib/overdueSessions";
import { applyOverloadRebalance, planOverloadRebalance } from "./lib/overloadRebalance";
import { BUNDLED_THEMES, DEFAULT_CATEGORY_COLOR_KEYS, FALLBACK_CATEGORY_COLOR_ROTATION, INK, PAPER_BG, PRIMARY, SURFACE, ensureReadable, resolveCategoryColor, resolveTheme, textColorForFill } from "./lib/constants";
import { primaryBtn } from "./lib/styles";
import { shouldAutoCompleteEduItem } from "./lib/eduAutoComplete";
import { loadFocusSession, clearFocusSession } from "./lib/focusSessionStore";

export default function App() {
  const { user, loading: authLoading, signOut, passwordRecovery } = useAuth();
  // Applied at this level (not inside ScaffoldApp) so it covers the auth/reset screens too.
  const { darkMode, toggleDarkMode, setDarkMode } = useDarkMode();

  if (authLoading) return <FullScreenMessage text="Loading..." />;
  if (passwordRecovery) return <ResetPasswordScreen />;
  if (!user) return <AuthScreen />;
  return <ScaffoldApp userId={user.id} onSignOut={signOut} darkMode={darkMode} onToggleDarkMode={toggleDarkMode} onSetDarkMode={setDarkMode} />;
}

function FullScreenMessage({ text }) {
  return (
    <div style={{ minHeight: "100dvh", display: "flex", alignItems: "center", justifyContent: "center", background: PAPER_BG, color: "#93A0AD", fontFamily: "'DM Sans', -apple-system, sans-serif" }}>
      {text}
    </div>
  );
}

function ScaffoldApp({ userId, onSignOut, darkMode, onToggleDarkMode, onSetDarkMode }) {
  // Whether profile has loaded at least once — see the full-screen loading gate below.
  const profileEverLoadedRef = useRef(false);
  const { profile, loading: profileLoading, updateProfile } = useProfile(userId);
  // Whether the weekly stress check-in's "Overwhelmed" answer is still in effect (see
  // StressCheckInModal/answerStressCheckin) — every AI breakdown call reads this so new
  // steps lean smaller/fewer while it's active, same bias everywhere one gets generated.
  const stressLightened = !!profile?.stressLightenedUntil && profile.stressLightenedUntil >= toISO(new Date());
  const { events, loading: eventsLoading, addEvents, updateEvent, removeEvent, renameCategoryEverywhere: renameCategoryInEvents } = useEvents(userId);
  const { tasks, loading: tasksLoading, addTask, setTaskDone: setTaskDoneRaw, setTaskCategory, renameTask, setTaskDate, setTaskDueDate, setTaskStart, setTaskDuration, setTaskNotes, toggleCheckedStep, setTaskCheckedSteps, removeTask, restoreTasks, removeTasksByEduId, rescheduleTask, setTaskOrder, renameCategoryEverywhere: renameCategoryInTasks, setGroupDueDate } = useTasks(userId);
  const { goals, loading: goalsLoading, addGoal, removeGoal, renameGoal, setGoalCategory, setGoalDeadline, addMilestone, removeMilestone, renameMilestone, setMilestoneDueDate, addAction, moveAction, setActionDone, removeAction, renameAction, setActionDueDate, setMilestoneDashboardOrder, setActionDashboardOrder, regenerateMilestoneWithAI, renameCategoryEverywhere: renameCategoryInGoals } = useGoals(userId, tasks, events, profile?.blockedDates);
  const { habits, loading: habitsLoading, addHabit, addHabitsBulk, removeHabit, setDone: setHabitDone } = useHabits(userId);
  const { lists, addList, removeList, renameList, addItem: addListItem, setItemDone: setListItemDone, removeItem: removeListItem, renameItem: renameListItem } = useLists(userId);
  const { eduItems, loading: eduItemsLoading, addEduItems, setDone: setEduDoneRaw, removeItem: removeEduItemRaw, restoreItems: restoreEduItems, setScore: setEduScore, setGradeCategory: setEduGradeCategory, setItemWeight: setEduItemWeight, setDeadline: setEduDeadlineRaw, setFlexible: setEduFlexible, setSubject: setEduSubject, setCanvasId } = useEduItems(userId);
  // A little celebration the moment a whole assignment actually finishes — not a mini-
  // step, not a session, the deadline itself going from not-done to done, however that
  // happens (the deadline row's own checkbox, the auto-complete cascade once every
  // session is done, Homework's "mark completely done", a Calendar chip tap). Checked
  // against the CURRENT eduItems snapshot, not whatever the caller already believed, so
  // re-marking something already done (or a brand-new already-done manual grade entry,
  // see addManualGradeItem) never fires a confetti burst for nothing.
  const setEduDone = (id, done) => {
    if (done) {
      const item = eduItems.find((e) => e.id === id);
      if (item && !item.done) reportCompletion(item.title);
    }
    return setEduDoneRaw(id, done);
  };
  const { classes: gradeClasses, ensureClass: ensureGradeClass, endTerm: endGradeTerm, addCategory: addGradeCategory, renameCategory: renameGradeCategory, setCategoryWeight: setGradeCategoryWeight, setCategoryScoreMode: setGradeCategoryScoreMode, removeCategory: removeGradeCategory, removeClass: removeGradeClass } = useGrades(userId);
  // One instance for the whole session (not one inside Settings, which would only exist
  // while that modal happens to be open) — so a stale/missing subscription self-heals as
  // soon as the profile loads, not only on the rare occasion someone opens Settings and
  // notices. Covers all three reminder kinds, not just one of them.
  const push = usePushNotifications(userId, !!(profile && (profile.whatnowNotifications || profile.startReminders || profile.morningPush)));

  // Checking off the last "Work on:"/"Study:" session for an assignment finishes the
  // assignment itself, too — without this, the sessions disappear (see EducationView's
  // "only the latest undone one shows") but the deadline row stays open forever unless
  // separately checked off by hand, which reads as the SAME thing needing two different
  // "done" actions. Symmetric the other way too: unchecking a session un-finishes the
  // assignment if it had auto-completed this way.
  const [hwFollowUp, setHwFollowUp] = useState(null); // { eduId, title } | null
  const hwFollowUpTimerRef = useRef(null);
  const setTaskDone = (id, done, actualMinutes) => {
    setTaskDoneRaw(id, done, actualMinutes);
    const t = tasks.find((x) => x.id === id);
    if (!t?.eduId) return;
    const linked = tasks.filter((x) => x.eduId === t.eduId);
    const allDoneAfter = linked.every((x) => (x.id === id ? done : x.done));
    const eduItem = eduItems.find((e) => e.id === t.eduId);
    if (!eduItem) return;
    // Un-checking a session re-opens the assignment, but only if it had auto-completed
    // this way — that must never flip an assignment that was ALREADY marked done some
    // other way (the deadline row's own checkbox, or the Upcoming list) back to not-done,
    // which would silently undo a "this is already turned in" set independently of its
    // sessions.
    if (!done) {
      if (eduItem.done) setEduDone(t.eduId, false);
      return;
    }
    if (eduItem.done) return;
    // Homework's daily sessions are all pre-scheduled up front (see addEduItem) — a
    // session finishing is ambiguous on its own, since it could be the whole assignment
    // done in one sitting, or just that day's piece with more still to come. Only the
    // student actually knows which, so ask instead of silently guessing from the date
    // (see eduAutoComplete.js). Nothing to ask when this was the only session ever
    // scheduled for it — there's no "just today" to distinguish it from.
    if (eduItem.type === "Homework" && linked.length > 1) {
      if (hwFollowUpTimerRef.current) clearTimeout(hwFollowUpTimerRef.current);
      hwFollowUpTimerRef.current = setTimeout(() => {
        setHwFollowUp(null);
        hwFollowUpTimerRef.current = null;
      }, 7000);
      setHwFollowUp({ eduId: t.eduId, title: eduItem.title });
      return;
    }
    if (shouldAutoCompleteEduItem({ allLinkedSessionsDone: allDoneAfter })) setEduDone(t.eduId, true);
  };
  const resolveHwFollowUp = (wholeThing) => {
    if (hwFollowUpTimerRef.current) {
      clearTimeout(hwFollowUpTimerRef.current);
      hwFollowUpTimerRef.current = null;
    }
    if (wholeThing && hwFollowUp) setEduDone(hwFollowUp.eduId, true);
    setHwFollowUp(null);
  };

  const [view, setView] = useState("dashboard");
  useUsageTracking(userId, view);
  const { addFeedback } = useFeedback();
  // Set once the whole first-time guided setup (tour → Settings → events → schoolwork,
  // see postTourStep) actually lands on Dashboard — never during the tour itself, since
  // the tour's own "dashboard" steps would otherwise pop Brain Dump open on top of it.
  // Dashboard reads this once to auto-open Brain Dump, then clears it, so it never pops
  // open again on later visits.
  const [autoOpenBrainDump, setAutoOpenBrainDump] = useState(false);
  // On a Sunday, the current Mon-Sun week is basically over — landing on it by default
  // shows six days already in the past and hides tomorrow's fresh Monday entirely. Jump
  // straight to next week's Monday instead; any other day still opens on its own normal
  // current week.
  const [weekStart, setWeekStart] = useState(() => {
    const d = new Date();
    return d.getDay() === 0 ? startOfWeek(addDays(d, 1)) : startOfWeek(d);
  });
  // ISO date string, or null for week view. A cramped 7-column week grid is hard to use
  // on a phone-width screen, so start narrow screens on today's single-day view instead
  // — still just a starting point, switching to week view from there works the same as ever.
  const [dayView, setDayViewRaw] = useState(() => (typeof window !== "undefined" && window.innerWidth < 640 ? toISO(new Date()) : null));
  const [monthView, setMonthView] = useState(null); // Date anchor, or null when not in month mode
  const [modal, setModal] = useState(null);
  const [editingEvent, setEditingEvent] = useState(null);
  const [focusTask, setFocusTask] = useState(null);
  // Set (via a callback ref) once Dashboard has mounted its own focus-timer slot, and
  // reset back to null automatically when Dashboard unmounts (React calls a callback ref
  // with null on unmount) — that's what lets the floating corner timer reappear the
  // moment you navigate away, with no extra effect needed.
  const [dashboardFocusSlot, setDashboardFocusSlot] = useState(null);
  const [editingTask, setEditingTask] = useState(null);
  // Which Calendar due-chip popup is open — a "break it down" project's overall due
  // chip, a goal's own deadline, or a milestone's due date. Only ever set from Calendar
  // (see onChipClick below); only the identifying fields are kept, not a snapshot of the
  // chip's own date/title, so the popup always reads the live value even after editing
  // it from right there.
  const [openChip, setOpenChip] = useState(null);
  const [showWeeklyReview, setShowWeeklyReview] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStarted, setTourStarted] = useState(false);
  // Guides a brand-new user through three stops after the tour: Settings (opened by
  // finishTour below), then Calendar ("add any upcoming events"), then Education ("add
  // any upcoming schoolwork") — each stop's own "Done" banner advances to the next. null
  // once the whole sequence is finished or was never started (a tour replay from inside
  // Settings doesn't trigger this).
  const [postTourStep, setPostTourStep] = useState(null);
  // Which real nav element the tour wants highlighted right now, if any (see
  // TourOverlay's spotlightTarget) — passed straight through to Sidebar, which owns the
  // actual button and knows how to reveal/highlight it (open the mobile drawer, glow the
  // right icon).
  const [tourSpotlight, setTourSpotlight] = useState(null);
  const [showSearch, setShowSearch] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);

  useEffect(() => {
    if (profile && profile.onboarded && !profile.tourSeen && !tourStarted) {
      setTourOpen(true);
      setTourStarted(true);
    }
  }, [profile, tourStarted]);

  // Automatic overdue-session reflow (see src/lib/overdueSessions.js) — runs once
  // tasks/edu items have loaded, and again at every local midnight the app happens to
  // still be open across, so a session's own date never sits in the past. A short note
  // says what moved (see noteAutoMoves).
  // Refs (not the tasks/eduItems values themselves) back both the callback and the
  // dependency check so the midnight timer always plans against whatever's actually
  // loaded at the moment it fires, not a stale snapshot from when the effect first ran.
  const tasksRef = useRef(tasks);
  const eduItemsRef = useRef(eduItems);
  useEffect(() => { tasksRef.current = tasks; }, [tasks]);
  useEffect(() => { eduItemsRef.current = eduItems; }, [eduItems]);
  // Whatever the app reschedules by itself gets a short note at the bottom of the screen,
  // with an undo when there's a day to go back to. Several passes close together share one
  // note, and each new move keeps it up a little longer.
  const [autoMoves, setAutoMoves] = useState([]);
  const noteAutoMoves = useCallback((ops) => {
    const snapshot = tasksRef.current;
    setAutoMoves((prev) => mergeMoves(prev, ops, snapshot));
  }, []);
  useEffect(() => {
    if (autoMoves.length === 0) return;
    const timer = setTimeout(() => setAutoMoves([]), 12000);
    return () => clearTimeout(timer);
  }, [autoMoves]);
  const runOverdueSessionReflow = useCallback(async () => {
    const ops = planOverdueSessionReflow(tasksRef.current, eduItemsRef.current, undefined, new Set(profile?.blockedDates || []));
    if (ops.length === 0) return;
    noteAutoMoves(ops);
    await applyOverdueSessionOps(ops, tasksRef.current, { setTaskDate, setTaskNotes, setTaskCheckedSteps, removeTask });
  }, [setTaskDate, setTaskNotes, setTaskCheckedSteps, removeTask, profile?.blockedDates, noteAutoMoves]);
  // Waits for the profile too: blocked days live there, and running before it arrives
  // would happily catch missed work up onto a day that's been blocked off. The callback is
  // read through a ref so blocking a day (which rebuilds it) doesn't tear down the
  // midnight timer.
  const runReflowRef = useRef(runOverdueSessionReflow);
  useEffect(() => { runReflowRef.current = runOverdueSessionReflow; }, [runOverdueSessionReflow]);
  const reflowReady = !tasksLoading && !eduItemsLoading && !!profile;
  const lastReflowDayRef = useRef(null);
  useEffect(() => {
    if (!reflowReady) return;
    const runOncePerDay = () => {
      const day = toISO(new Date());
      if (lastReflowDayRef.current === day) return;
      lastReflowDayRef.current = day;
      runReflowRef.current();
    };
    runOncePerDay();
    let timeoutId;
    const scheduleMidnightRun = () => {
      const now = new Date();
      // A few seconds past midnight, not exactly on it — keeps the run safely on the
      // new day's side of the boundary rather than racing it.
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
      timeoutId = setTimeout(() => {
        runOncePerDay();
        scheduleMidnightRun();
      }, next.getTime() - now.getTime());
    };
    scheduleMidnightRun();
    // A phone asleep at midnight never fires that timer, so opening the app back up the
    // next morning checks as well, after the refresh that focus triggers has had time to
    // land.
    let wakeId;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(wakeId);
      wakeId = setTimeout(runOncePerDay, 2000);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timeoutId);
      clearTimeout(wakeId);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [reflowReady]);

  // Weekly stress check-in (see StressCheckInModal) — shows once every 7 days, never
  // during first-time onboarding (nothing's even scheduled yet to lighten). Checked
  // once tasks/edu items are loaded so "overwhelmed" has real data to act on the
  // moment it's answered, rather than firing the instant the page opens.
  const [showStressCheckin, setShowStressCheckin] = useState(false);
  useEffect(() => {
    if (!profile?.onboarded || tasksLoading || eduItemsLoading) return;
    const todayISO = toISO(new Date());
    const last = profile.stressCheckinLastShown;
    if (!last || toISO(addDays(new Date(`${last}T00:00:00`), 7)) <= todayISO) setShowStressCheckin(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.onboarded, tasksLoading, eduItemsLoading]);
  const answerStressCheckin = (key) => {
    const todayISO = toISO(new Date());
    if (key === "overwhelmed") {
      const ops = planStressLighten(tasks, eduItems, todayISO, new Set(profile?.blockedDates || []));
      if (ops.length > 0) {
        noteAutoMoves(ops);
        applyStressLighten(ops, setTaskDate);
      }
      updateProfile({ stressCheckinLastShown: todayISO, stressLightenedUntil: toISO(addDays(new Date(), 7)) });
    } else if (key === "good") {
      updateProfile({ stressCheckinLastShown: todayISO, stressLightenedUntil: null });
    } else {
      updateProfile({ stressCheckinLastShown: todayISO });
    }
  };

  // Automatic overload rebalancing (see src/lib/overloadRebalance.js) — unlike the
  // reflow above, this isn't just a once-a-day check: something new can overload a day
  // at any point in a session (a new event, a new assignment's sessions landing on top
  // of what was already a busy day), so this re-plans every time tasks/events/edu items
  // actually change, not just at midnight. Capacity is the same usable-window math
  // "What now?"/Dashboard already use (profile's start/end hours minus the after-school
  // buffer), converted to minutes. It only ever
  // moves an Education work session (never a fixed-time task, a one-off with its own
  // real due date, or a plain task's own "break it down" step — see overloadRebalance.js
  // for why those stay put once scheduled), and only when a genuinely lighter day
  // actually exists to move it to, so it never just shuffles the problem around.
  const eventsRef = useRef(events);
  useEffect(() => { eventsRef.current = events; }, [events]);
  // Which task was just put on which day by the person themselves (clicking a date
  // field, "move to today" — see setTaskDateManual below), so the rebalance pass never
  // immediately bumps a deliberately-chosen day right back off just because it reruns
  // on every task change, including the one that manual edit itself just made.
  const manualTaskDatePins = useRef(new Map());
  const setTaskDateManual = useCallback((id, date) => {
    manualTaskDatePins.current.set(id, date);
    return setTaskDueDate(id, date);
  }, [setTaskDueDate]);
  const runOverloadRebalance = useCallback(async () => {
    if (!profile) return;
    const dayHours = Math.max(0, (profile.whatnowWindowEnd ?? 21) - (profile.whatnowWindowStart ?? 9));
    const capacityMinutes = Math.max(0, dayHours * 60 - (profile.afterSchoolBufferMinutes ?? 0));
    const ops = planOverloadRebalance(tasksRef.current, eventsRef.current, eduItemsRef.current, capacityMinutes, toISO(new Date()), manualTaskDatePins.current, new Set(profile.blockedDates || []));
    if (ops.length === 0) return;
    noteAutoMoves(ops);
    await applyOverloadRebalance(ops, setTaskDate);
  }, [profile, setTaskDate, noteAutoMoves]);
  // Undoing pins each step to the day it came from, so no later pass moves it again. The
  // rest of that day is left alone for this visit too: otherwise the day is over capacity
  // once more and a different step would get moved the moment this one came back.
  const undoAutoMoves = () => {
    const moves = undoableMoves(autoMoves, toISO(new Date()));
    const days = new Set(moves.map((m) => m.fromDate));
    tasks.forEach((t) => { if (days.has(t.date)) manualTaskDatePins.current.set(t.id, t.date); });
    moves.forEach((m) => {
      const t = tasks.find((x) => x.id === m.taskId);
      if (t && !t.done && t.date === m.toDate) setTaskDate(m.taskId, m.fromDate, true);
    });
    setAutoMoves([]);
  };
  useEffect(() => {
    if (tasksLoading || eduItemsLoading || eventsLoading || !profile) return;
    runOverloadRebalance();
    // tasks/events/eduItems deliberately included so this re-plans on every real change —
    // applying a move itself changes `tasks`, which re-triggers this and converges once
    // nothing's left over capacity (planOverloadRebalance returns no ops at that point).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, events, eduItems, tasksLoading, eduItemsLoading, eventsLoading, profile, runOverloadRebalance]);

  // Dashboard's "push to tomorrow" button (see planPushTaskToNextDay) — always lands on
  // the very next day no matter how full it already is, combining into an
  // already-scheduled session for the same assignment if the target day has one instead
  // of ever leaving two rows for it on the same day.
  //
  // It takes one tap on a small arrow, so it always says what it did and can be undone. The
  // short pause between pushes is for a double tap: the next row slides up into the same
  // spot, and the second tap used to push that one too.
  const pushUndo = useUndoableDelete(10);
  const lastPushRef = useRef(null); // { task, target, saved }
  const lastPushAtRef = useRef(0);
  const { requestDelete: showPushNote } = pushUndo;
  const pushTaskForward = useCallback(
    async (taskId) => {
      if (Date.now() - lastPushAtRef.current < 800) return;
      const ops = planPushTaskToNextDay(tasksRef.current, taskId);
      if (ops.length === 0) return;
      lastPushAtRef.current = Date.now();
      const op = ops[0];
      const task = tasksRef.current.find((t) => t.id === taskId);
      const target = op.type === "absorb" ? tasksRef.current.find((t) => t.id === op.targetTaskId) : null;
      showPushNote(movesLabel([{ title: task.title, fromDate: task.date, toDate: target ? target.date : op.toDate }], toISO(new Date())), () => {});
      // Pushing a step off today is the student choosing its day, so it's pinned there.
      const moveByHand = (id, date) => setTaskDate(id, date, true);
      const saved = applyOverdueSessionOps(ops, tasksRef.current, { setTaskDate: moveByHand, setTaskNotes, setTaskCheckedSteps, removeTask });
      lastPushRef.current = { task, target, saved };
      await saved;
    },
    [setTaskDate, setTaskNotes, setTaskCheckedSteps, removeTask, showPushNote]
  );
  const undoPush = async () => {
    if (!pushUndo.undo() || !lastPushRef.current) return;
    const { task, target, saved } = lastPushRef.current;
    lastPushRef.current = null;
    await saved; // the push has to finish saving first, or it could land after the undo
    if (!target) {
      setTaskDate(task.id, task.date, !!task.dateManual);
      return;
    }
    // The next day already had a session for the same thing, so the two were combined.
    restoreTasks([task]);
    setTaskNotes(target.id, target.notes);
    setTaskCheckedSteps(target.id, target.checkedSteps || []);
  };

  // "Not sure where to start" on the stale-task "What's in the way?" picker — the one
  // that actually breaks initiation paralysis: runs the SAME AI breakdown pipeline
  // TasksView's own "Break it down with AI" uses (generate-task-plan + load-aware date
  // spreading), just starting from an already-existing plain task instead of the
  // create-task form's own local state. Shows the same BreakdownPreviewModal to review/
  // edit before committing — nothing lands until confirmed. Confirming inserts the new
  // grouped steps and removes the original single task through the usual undo-safe
  // delete, so "stuck on one big thing" becomes "here's today's actual first step."
  const [breakdownForExisting, setBreakdownForExisting] = useState(null); // { taskId, title, date, category, items } | null
  const [breakingDownExisting, setBreakingDownExisting] = useState(false);
  // Which stale task's "What's in the way?" picker is open, if any.
  const [stuckTaskId, setStuckTaskId] = useState(null);
  const startBreakdownForExisting = async (taskId) => {
    const t = tasks.find((x) => x.id === taskId);
    if (!t || breakingDownExisting) return;
    setBreakingDownExisting(true);
    try {
      const planDue = t.date || toISO(addDays(new Date(), 7));
      const data = await askAI("generate-task-plan", {
        title: t.title, details: t.notes || "", dueDate: planDue, lightened: stressLightened,
        schedule: daySchedule(planDue, tasks.filter((x) => x.id !== taskId), events, profile.blockedDates),
      });
      const rawSteps = (data?.steps || []).filter((s) => s.title);
      if (rawSteps.length === 0) throw new Error("No steps came back. Try adding a bit more detail.");
      const steps = rawSteps.map((s) => sanitizeStepTitle(s.title));
      const stepMinutes = rawSteps.map((s) => (typeof s.minutes === "number" ? s.minutes : 60));
      const todayISODate = toISO(new Date());
      // A stale task with no due date of its own (or one already behind) gets a
      // reasonable week-out window to spread steps across, same fallback a fresh
      // breakdown with no date picked yet would get.
      const dueDate = t.date && t.date > todayISODate ? t.date : toISO(addDays(new Date(), 7));
      const lastWorkDay = dayBefore(dueDate);
      const endISO = lastWorkDay < todayISODate ? todayISODate : lastWorkDay;
      const dates = distributeDatesByLoad(todayISODate, endISO, steps.length, tasks, events, null, undefined, new Set(profile.blockedDates || []));
      const dateCounts = {};
      dates.forEach((d) => { dateCounts[d] = (dateCounts[d] || 0) + 1; });
      const singleIdxs = dates.map((_, i) => i).filter((i) => dateCounts[dates[i]] === 1);
      const singleMinutes = sessionMinutesByLoad(singleIdxs.map((i) => dates[i]), tasks, events, singleIdxs.map((i) => stepMinutes[i]), { min: 45, max: 90 });
      const minutesByDate = {};
      singleIdxs.forEach((i, j) => { minutesByDate[dates[i]] = singleMinutes[j]; });
      dates.forEach((d, i) => { if (dateCounts[d] > 1) minutesByDate[d] = Math.min(90, (minutesByDate[d] || 0) + stepMinutes[i]); });
      const items = groupItemsByDate(steps.map((stepTitle, i) => ({ title: stepTitle, date: dates[i] })), t.title)
        .map((it) => ({ ...it, duration: minutesByDate[it.date] }));
      setBreakdownForExisting({ taskId, title: t.title, date: dueDate, category: t.category, items });
    } catch (e) {
      reportSaveError(e.message || "Couldn't reach the planner. It may not be set up yet.");
    } finally {
      setBreakingDownExisting(false);
      // Either the preview modal is taking over (success) or an error toast just showed
      // (failure) — either way, the picker itself is done being useful.
      setStuckTaskId(null);
    }
  };
  const confirmBreakdownForExisting = () => {
    if (!breakdownForExisting || breakdownForExisting.items.length === 0) return;
    const { taskId, title, date, category, items } = breakdownForExisting;
    const groupId = items.length > 1 ? uid() : null;
    const groupTitle = groupId ? title : null;
    items.forEach((it) => addTask({ title: it.title, date: it.date, start: null, duration: it.duration ?? null, category, groupId, groupTitle, groupDueDate: groupId ? date : null, groupDueStart: null, notes: it.notes || null, dateManual: !!it.dateManual }));
    requestRemoveTask(taskId);
    setBreakdownForExisting(null);
  };

  // Cmd/Ctrl+K opens search from anywhere; "/" does too, as long as you're not already
  // typing into something. Each modal still handles its own Escape-to-close.
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowSearch(true);
      } else if (!typing && e.key === "/") {
        e.preventDefault();
        setShowSearch(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const finishTour = () => {
    // Only the very first time (tourSeen still false going in) — a replay from Settings'
    // own "Replay tour" button shouldn't bounce the user right back into Settings they're
    // already sitting in.
    const isFirstTime = !profile?.tourSeen;
    setTourOpen(false);
    updateProfile({ tourSeen: true });
    setView("dashboard");
    if (isFirstTime) {
      setShowSettings(true);
      setPostTourStep("events"); // where to land once Settings closes
    }
  };

  // The delete itself commits right away (not held for a few seconds first) — it used to
  // be deferred, optimistically hidden in the meantime, but a deferred commit only ever
  // reaches the database if the tab stays open and foregrounded for the whole undo
  // window. Backgrounding the tab or closing it right after tapping delete (an entirely
  // normal thing to do on a phone) meant the commit's setTimeout just never fired — the
  // item looked deleted, then silently reappeared once the page next loaded fresh from
  // the database, with nothing telling you it hadn't actually gone. Undo now reverses an
  // already-real delete by re-inserting the exact same row(s) (see restoreTasks/
  // restoreEduItems) — same fix, and same reasoning, as requestStepDone below already
  // applied to checking off a mini-step.
  const [pendingDeleteTask, setPendingDeleteTask] = useState(null);
  // The actual DELETE's own in-flight network round-trip — undo has to wait for it to
  // land before restoring, or a slow delete arriving at the server after a fast restore's
  // INSERT would just delete the just-restored row right back out from under it again.
  const pendingDeleteTaskPromiseRef = useRef(null);
  const taskDeleteUndo = useUndoableDelete();
  const requestRemoveTask = (id) => {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    pendingDeleteTaskPromiseRef.current = removeTask(id);
    setPendingDeleteTask(t);
    setPendingDeleteGroupTasks(null);
    taskDeleteUndo.requestDelete(`"${t.title.length > 40 ? t.title.slice(0, 40) + "…" : t.title}" deleted`, () => {
      setPendingDeleteTask((cur) => (cur && cur.id === id ? null : cur));
    });
  };
  // A "break it down" project's whole set of steps at once — same reversible-delete
  // treatment as a single task above, just every step with this groupId instead of one
  // task id. There's no groupId cascade server-side (unlike eduId's ON DELETE CASCADE),
  // so this deletes each step's row individually; restoreTasks already accepts a list,
  // so undo re-inserts every one of them the same way.
  const [pendingDeleteGroupTasks, setPendingDeleteGroupTasks] = useState(null);
  const pendingDeleteGroupPromiseRef = useRef(null);
  const requestRemoveGroup = (groupId) => {
    const groupTasks = tasks.filter((t) => t.groupId === groupId);
    if (groupTasks.length === 0) return;
    const groupTitle = groupTasks.find((t) => t.groupTitle)?.groupTitle || groupTasks[0].title;
    pendingDeleteGroupPromiseRef.current = Promise.all(groupTasks.map((t) => removeTask(t.id)));
    setPendingDeleteGroupTasks(groupTasks);
    setPendingDeleteTask(null);
    taskDeleteUndo.requestDelete(`"${groupTitle.length > 40 ? groupTitle.slice(0, 40) + "…" : groupTitle}" deleted`, () => {
      setPendingDeleteGroupTasks((cur) => (cur && cur[0]?.groupId === groupId ? null : cur));
    });
  };
  const undoTaskDelete = async () => {
    if (!taskDeleteUndo.undo()) return;
    if (pendingDeleteGroupTasks) {
      await pendingDeleteGroupPromiseRef.current;
      restoreTasks(pendingDeleteGroupTasks);
      setPendingDeleteGroupTasks(null);
    } else if (pendingDeleteTask) {
      await pendingDeleteTaskPromiseRef.current;
      restoreTasks([pendingDeleteTask]);
      setPendingDeleteTask(null);
    }
  };

  // Same real-commit-plus-reversible-undo treatment for an Education deadline — it's a
  // heavier delete than a plain task (removing "following" occurrences of a repeating
  // item wipes several at once, and deleting the edu_item itself cascades to every
  // linked work-session task server-side), so the snapshot to restore on Undo has to
  // carry the edu_item row(s) AND their linked session rows, not just one task.
  const [pendingDeleteEdu, setPendingDeleteEdu] = useState(null); // { items, sessions } | null
  // Same race the plain-task version above guards against, for every delete this one
  // kicks off (one "following" delete can be several).
  const pendingDeleteEduPromiseRef = useRef(null);
  const eduDeleteUndo = useUndoableDelete();
  const requestRemoveEduItem = (id, mode = "one") => {
    const item = eduItems.find((e) => e.id === id);
    if (!item) return;
    const ids = mode === "following"
      ? eduItems.filter((e) => e.title === item.title && e.type === item.type && e.subject === item.subject && e.dueDate >= item.dueDate).map((e) => e.id)
      : [id];
    const snapshot = { items: eduItems.filter((e) => ids.includes(e.id)), sessions: tasks.filter((t) => t.eduId && ids.includes(t.eduId)) };
    pendingDeleteEduPromiseRef.current = Promise.all(ids.map((eid) => removeEduItem(eid)));
    setPendingDeleteEdu(snapshot);
    const label = ids.length > 1 ? `"${item.title}" and ${ids.length - 1} more deleted` : `"${item.title}" deleted`;
    eduDeleteUndo.requestDelete(label, () => {
      setPendingDeleteEdu((cur) => (cur === snapshot ? null : cur));
    });
  };
  const undoEduDelete = async () => {
    if (eduDeleteUndo.undo() && pendingDeleteEdu) {
      await pendingDeleteEduPromiseRef.current;
      // Parent row(s) first — tasks.edu_id references edu_items(id), so a session can't
      // be re-inserted until the edu_item it points at exists again.
      await restoreEduItems(pendingDeleteEdu.items);
      await restoreTasks(pendingDeleteEdu.sessions);
      setPendingDeleteEdu(null);
    }
  };
  // Checking off a mini-step of a multi-step assignment/breakdown gets the same undo
  // window as a delete, everywhere that can happen (Dashboard's groupItems/otherSteps,
  // Tasks' GroupedTaskRow/TodaySection, Education's session rows and its steps editor) —
  // a mini-step is easy to tap by accident underneath its parent task, and unlike a
  // single plain task finishing, there's no "it's just sitting there done" moment to
  // notice and fix; it should be just as reversible as deleting something.
  //
  // Unlike a real delete, the done write itself happens RIGHT AWAY, not after the undo
  // window — a delete can safely wait to commit because re-creating the row from the
  // same in-memory data if the window just lapses is trivial, but waiting here meant a
  // reload (switching devices, say) inside that few-second window silently lost the
  // "done" write entirely, since nothing had actually reached the database yet — it'd
  // show done on the device that checked it off right up until reload, then quietly
  // revert everywhere. Undo instead reverses an already-real write (sets it back to not
  // done), which is just as cheap and never loses data to a mistimed reload.
  const [pendingDoneStepId, setPendingDoneStepId] = useState(null);
  // What planEarlyCompletionShift moved as a SIDE EFFECT of this particular step
  // finishing early (see below) — {taskId, fromDate, toDate} per sibling it compacted
  // forward. Undo needs these snapshotted, not recomputed, since recomputing after the
  // fact can't tell "moved by this completion" apart from "moved for some other reason
  // in between" the way just remembering where they actually were can.
  const [pendingShiftOps, setPendingShiftOps] = useState([]);
  // Longer than the default 5s (see useUndoableDelete) — this undo can also be
  // reversing a sibling step that just silently moved to a different day, which takes
  // a moment to even notice before deciding whether to undo, unlike a plain delete.
  const stepDoneUndo = useUndoableDelete(12);
  const requestStepDone = (id) => {
    const t = tasks.find((x) => x.id === id);
    if (!t) return;
    setTaskDone(id, true);
    // Finishing a step before its own scheduled day — getting ahead, not just catching
    // up — compacts the rest of this same assignment's remaining steps one slot
    // earlier (see planEarlyCompletionShift). A plain task, or a step finished on/after
    // its own day, has nothing to shift.
    // Tests are the exception: pulling every study session a slot earlier would leave
    // nothing on the night before, which always has to keep one.
    const isStudySession = eduItems.find((e) => e.id === t.eduId)?.type === "Assessment";
    const shiftOps = isStudySession ? [] : planEarlyCompletionShift(tasks, id, toISO(new Date()));
    if (shiftOps.length > 0) {
      // Same protection a manual date edit gets (see setTaskDateManual/
      // manualTaskDatePins) — without it, an Education session this just moved could
      // immediately look "movable" to the overload rebalancer (it reruns on every task
      // change, including this one) and get bumped off again before undo even has a
      // chance to put it back where it started. Lock every sibling to wherever it
      // currently sits FIRST, before any of them actually move — with a chain of 2+
      // siblings, applyEarlyCompletionShift writes them one at a time, and a sibling
      // still waiting its turn would otherwise have no pin yet (or the wrong one) for
      // however long that takes, which is exactly when a rebalance pass triggered by
      // the sibling ahead of it in line could grab it instead.
      shiftOps.forEach((op) => manualTaskDatePins.current.set(op.taskId, op.fromDate));
      const pinThenSet = (taskId, toDate) => {
        manualTaskDatePins.current.set(taskId, toDate);
        return setTaskDate(taskId, toDate);
      };
      applyEarlyCompletionShift(shiftOps, pinThenSet);
    }
    setPendingDoneStepId(id);
    setPendingShiftOps(shiftOps);
    stepDoneUndo.requestDelete(`"${t.title.length > 40 ? t.title.slice(0, 40) + "…" : t.title}" checked off`, () => {
      setPendingDoneStepId((cur) => (cur === id ? null : cur));
      setPendingShiftOps([]);
    });
  };
  const undoStepDone = () => {
    if (stepDoneUndo.undo() && pendingDoneStepId) {
      setTaskDone(pendingDoneStepId, false);
      if (pendingShiftOps.length > 0) {
        // Same lock-in-place-first reasoning as requestStepDone above, mirrored for the
        // reverse direction — each sibling is currently sitting at its toDate, so that's
        // where it gets pinned until the reversal actually reaches it.
        pendingShiftOps.forEach((op) => manualTaskDatePins.current.set(op.taskId, op.toDate));
        const pinThenSet = (taskId, toDate) => {
          manualTaskDatePins.current.set(taskId, toDate);
          return setTaskDate(taskId, toDate);
        };
        applyEarlyCompletionShift(pendingShiftOps.map((op) => ({ taskId: op.taskId, toDate: op.fromDate })), pinThenSet);
      }
      setPendingDoneStepId(null);
      setPendingShiftOps([]);
    }
  };

  // Same real-commit-plus-reversible-undo treatment, but for crossing off one of a single
  // packed task's own notes-based mini-steps (see StepNotes.jsx — "Work on: latin project"
  // with "Choose and research passage, Scan the Latin meter, ..." all in one task's notes).
  // That one used to only write to localStorage, which is why it could look checked off on
  // one device/browser and then still show up unchecked on another, or "come back" later in
  // a different browser profile — nothing had actually reached the database. This commits
  // to the real checked_steps column right away; Undo reverses that one write.
  const [pendingNoteStep, setPendingNoteStep] = useState(null); // { taskId, step } | null
  const noteStepDoneUndo = useUndoableDelete();
  const requestNoteStepDone = (taskId, step) => {
    toggleCheckedStep(taskId, step, true);
    setPendingNoteStep({ taskId, step });
    noteStepDoneUndo.requestDelete(`"${step.length > 40 ? step.slice(0, 40) + "…" : step}" checked off`, () => {
      setPendingNoteStep((cur) => (cur && cur.taskId === taskId && cur.step === step ? null : cur));
    });
  };
  const undoNoteStepDone = () => {
    if (noteStepDoneUndo.undo() && pendingNoteStep) {
      toggleCheckedStep(pendingNoteStep.taskId, pendingNoteStep.step, false);
      setPendingNoteStep(null);
    }
  };
  // One-time, per-device cleanup: carries over anything already crossed off under the old
  // localStorage-only scheme (see StepNotes.jsx's previous STORAGE_KEY) into the new synced
  // column, then retires that key for good — otherwise upgrading would look like every
  // already-crossed-off mini-step on this device suddenly came back.
  const noteStepsMigratedRef = useRef(false);
  useEffect(() => {
    if (tasksLoading || noteStepsMigratedRef.current) return;
    noteStepsMigratedRef.current = true;
    try {
      const raw = localStorage.getItem("scaffold-checked-ministeps");
      if (raw) {
        const all = JSON.parse(raw);
        Object.entries(all).forEach(([taskId, steps]) => {
          if (Array.isArray(steps)) steps.forEach((step) => toggleCheckedStep(taskId, step, true));
        });
      }
      localStorage.removeItem("scaffold-checked-ministeps");
    } catch {
      // worst case, this device's old locally-crossed-off steps just don't carry over
    }
  }, [tasksLoading, toggleCheckedStep]);

  // A task or an assignment's sessions delete from `tasks`/`eduItems` immediately now
  // (see requestRemoveTask/requestRemoveEduItem above), so there's nothing left to filter
  // out here on their account. A step just checked off (see requestStepDone) still hides
  // here for the length of its own undo window, though — same "the real write already
  // happened, hiding is cosmetic" reasoning as a delete above, just reversible by
  // flipping `done` back instead of restoring a deleted row.
  const visibleTasks = tasks.filter((t) => t.id !== pendingDoneStepId);

  // Enriched with the task's own groupId/groupTitle (if it's one step of a "break it
  // down" breakdown) so the Focus Timer can show the whole checklist alongside it. Every
  // focus session is tied to a real task now — there's no more taskless "Focus Session"
  // option. `duration` (the task's own estimate, if any) is what FocusTimerModal uses to
  // size its own 20-minute-round budget — there's no separate caller-chosen length
  // anymore, every round is the same fixed size.
  const openFocus = (id, title, resumeState) => {
    const full = tasks.find((t) => t.id === id);
    setFocusTask({ id, title, groupId: full?.groupId || null, notes: full?.notes || null, checkedSteps: full?.checkedSteps || [], category: full?.category || null, duration: full?.duration ?? null, resumeState: resumeState || null });
  };
  // Picks a still-running focus session back up after the browser itself reloaded the
  // page — mobile Safari (and Chrome under memory pressure) routinely discards a
  // backgrounded tab and reloads it fresh when you switch back, which would otherwise
  // silently drop the floating timer along with the rest of in-memory state. Runs once,
  // right after tasks have loaded; a session for a task that's been deleted or finished
  // some other way in the meantime is just discarded instead of reopened.
  const focusSessionRestoredRef = useRef(false);
  useEffect(() => {
    if (tasksLoading || focusSessionRestoredRef.current) return;
    focusSessionRestoredRef.current = true;
    const saved = loadFocusSession();
    if (!saved) return;
    const t = tasks.find((x) => x.id === saved.taskId);
    if (!t || t.done) { clearFocusSession(); return; }
    openFocus(saved.taskId, t.title, saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasksLoading, tasks]);
  const openTaskDetail = (id) => {
    const t = tasks.find((x) => x.id === id);
    if (t) setEditingTask(t);
  };
  // A goal action isn't a row in `tasks` — it lives in its own goal_actions table (see
  // useGoals) — so it can't just go through the regular openFocus above, which looks
  // the id up there. `kind: "goalAction"` plus the goal/milestone ids it needs is
  // carried on focusTask itself so completing the session (below) knows to call
  // setActionDone instead of setTaskDone.
  const openGoalActionFocus = (goalId, milestoneId, actionId, title, category) => {
    setFocusTask({ id: actionId, title, kind: "goalAction", goalId, milestoneId, groupId: null, notes: null, checkedSteps: [], category: category || null, duration: null, resumeState: null });
  };

  const days = useMemo(
    () => (dayView ? [new Date(dayView + "T00:00:00")] : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))),
    [weekStart, dayView]
  );
  const setDayView = (iso) => { setMonthView(null); setDayViewRaw(iso); };
  const enterMonth = () => { setDayViewRaw(null); setMonthView(monthView || new Date()); };
  const exitMonth = () => setMonthView(null);

  // Long-press a day on Calendar (week/day header, or a Month cell) to mark it fully
  // off-limits to scheduling — a vacation, a day she knows she just can't work. Every
  // scheduler in the app (distributeDatesByLoad, assessmentStudyDates, the overload
  // rebalancer, the overdue reflow, Homework's own daily reminders) treats this the same
  // way it already treats a day that's simply full.
  const clearedByBlockRef = useRef(new Map());
  const toggleBlockedDay = (iso) => {
    const current = profile.blockedDates || [];
    const blocking = !current.includes(iso);
    const next = blocking ? [...current, iso].sort() : current.filter((d) => d !== iso);
    updateProfile({ blockedDates: next });
    if (blocking) {
      const ops = planClearBlockedDay(tasks, events, eduItems, iso, toISO(new Date()), new Set(next));
      clearedByBlockRef.current.set(iso, ops);
      noteAutoMoves(ops);
      ops.forEach((op) => setTaskDate(op.taskId, op.toDate));
    } else {
      // Unblocking puts back whatever blocking moved, as long as nothing has touched it
      // since, so an accidental tap costs nothing.
      (clearedByBlockRef.current.get(iso) || []).forEach((op) => {
        const t = tasks.find((x) => x.id === op.taskId);
        if (t && !t.done && !t.dateManual && t.date === op.toDate) setTaskDate(op.taskId, op.fromDate);
      });
      clearedByBlockRef.current.delete(iso);
    }
  };

  const dueChips = useMemo(() => {
    const chips = [];
    goals.forEach((g) => {
      const allActions = g.milestones.flatMap((m) => m.actions);
      const allActionsDone = allActions.length > 0 && allActions.every((a) => a.done);
      if (g.deadline) chips.push({ id: g.id, kind: "goal-deadline", title: g.title, date: g.deadline, start: g.deadlineStart, done: allActionsDone, category: g.category, goalId: g.id });
      g.milestones.forEach((m) => {
        if (m.dueDate) {
          const total = m.actions.length;
          const doneCount = m.actions.filter((a) => a.done).length;
          chips.push({ id: m.id, kind: "goal-milestone", title: m.title, date: m.dueDate, start: m.dueStart, done: total > 0 && doneCount === total, category: g.category, goalId: g.id, milestoneId: m.id, dashboardOrderIndex: m.dashboardOrderIndex, dashboardOrderSetDate: m.dashboardOrderSetDate });
        }
      });
    });
    eduItems.forEach((e) => {
      if (e.dueDate) chips.push({ id: e.id, kind: "edu", title: e.title, date: e.dueDate, start: e.dueStart, done: e.done, type: e.type, subject: e.subject });
    });
    // A standalone task's own date IS its due date — there's no separate deadline chip
    // for it elsewhere. A task that's one session of an Education assignment or one step
    // of a "break it down" group is the opposite: its date is a work day on the way to a
    // real deadline that already gets its own chip (the "edu" chip above, or
    // "task-group-due" below) — including it here too would show the SAME thing as a due
    // date on every single day it has a session/step scheduled, not just the day it's
    // actually due.
    visibleTasks.forEach((t) => {
      if (t.date && t.start == null && !t.eduId && !t.groupId) chips.push({ id: t.id, kind: "task", title: t.title, date: t.dueDate ?? t.date, done: t.done, category: t.category });
    });
    // One synthetic chip per "break it down" group, on its own overall due date — the
    // group's steps (above) are work days, not the deadline itself, so this is what
    // actually belongs in the calendar's "Due" row alongside everything else that's due.
    const tasksByGroup = new Map();
    visibleTasks.forEach((t) => {
      if (!t.groupId) return;
      if (!tasksByGroup.has(t.groupId)) tasksByGroup.set(t.groupId, []);
      tasksByGroup.get(t.groupId).push(t);
    });
    const seenGroups = new Set();
    visibleTasks.forEach((t) => {
      if (!t.groupId || !t.groupDueDate || seenGroups.has(t.groupId)) return;
      seenGroups.add(t.groupId);
      const groupTasks = tasksByGroup.get(t.groupId) || [];
      const groupDone = groupTasks.length > 0 && groupTasks.every((x) => x.done);
      chips.push({ id: t.groupId, kind: "task-group-due", title: t.groupTitle || t.title, date: t.groupDueDate, start: t.groupDueStart, done: groupDone, category: t.category });
    });

    // A multi-day action (goal_actions.days_needed > 1) shouldn't just silently appear
    // the single day it's due — a 3-day action deserves to show up as something to work
    // on for those 3 days, not land as a surprise on the last one. This reuses the SAME
    // "shows once due, then rolls forward every day until done" behavior every other chip
    // already gets (see TodaySection/DashboardView's `<= todayISO` filters) — the only
    // change is WHICH day counts as "due" for a multi-day action: not the deadline
    // itself, but the day its work window should actually open. Still exactly one chip
    // per action, so none of that existing rollover/collapsing logic has to change.
    //
    // That work-window-open day isn't picked blindly, though: a day that's already
    // carrying real load (DAY_LOAD_LIMIT+ other due items/events), or that sits right
    // before something genuinely big (a goal deadline, a milestone, an assessment), gets
    // skipped in favor of the next day closer to the real due date — which always shows
    // regardless of how loaded it is, since it's a real deadline, not a suggestion.
    const DAY_LOAD_LIMIT = 5;
    const isBig = (c) => c.kind === "goal-deadline" || c.kind === "goal-milestone" || c.kind === "task-group-due" || (c.kind === "edu" && c.type === "Assessment");
    const dayLoad = new Map();
    const bigDays = new Set();
    const bump = (date) => dayLoad.set(date, (dayLoad.get(date) || 0) + 1);
    chips.forEach((c) => { bump(c.date); if (isBig(c)) bigDays.add(c.date); });
    events.forEach((e) => { if (e.date) bump(e.date); });

    goals.forEach((g) => {
      g.milestones.forEach((m) => {
        m.actions.forEach((a) => {
          if (!a.dueDate) return;
          const daysNeeded = Math.max(1, a.daysNeeded || 1);
          let effectiveDate = a.dueDate;
          // Walk backward from the due date, opening the work window earlier day by day —
          // stops at the first day (nearest the due date) that isn't viable, so the
          // window is always one contiguous stretch ending on the due date, never a gap
          // followed by an earlier reappearance.
          for (let back = 1; back < daysNeeded; back++) {
            const candidate = toISO(addDays(new Date(a.dueDate + "T00:00:00"), -back));
            const nextDay = toISO(addDays(new Date(candidate + "T00:00:00"), 1));
            if ((dayLoad.get(candidate) || 0) >= DAY_LOAD_LIMIT || bigDays.has(nextDay)) break;
            effectiveDate = candidate;
          }
          // Counts this action's own chosen day immediately, so the next goal action
          // processed in this same pass sees it too — otherwise two goal actions could
          // both land on the same day without ever counting against each other or
          // against DAY_LOAD_LIMIT, since goal actions weren't included in the load map
          // built above.
          bump(effectiveDate);
          // `date` controls WHEN this chip shows up (the work-window-open day, which
          // can be earlier than the real deadline for a multi-day action) — `dueDate`
          // is the action's actual due date, kept separate so anything displaying an
          // urgency label ("Due Mon"/"Carried over") shows the real deadline instead of
          // the work-window day, which would otherwise read as carried over/overdue
          // days before the action is actually late.
          chips.push({ id: a.id, kind: "goal", title: a.title, date: effectiveDate, dueDate: a.dueDate, done: a.done, category: g.category, goalId: g.id, milestoneId: m.id, dashboardOrderIndex: a.dashboardOrderIndex, dashboardOrderSetDate: a.dashboardOrderSetDate });
        });
      });
    });

    return chips;
  }, [goals, eduItems, visibleTasks, events]);

  // Only individual goal actions have an independently-settable "done" — a goal deadline
  // or milestone's done state is derived from whether all its actions are done, so those
  // stay Calendar-only for the goal/deadline itself — but a milestone's own due date IS
  // a real deadline (unlike an action, which is a day-to-day step), so it belongs on the
  // Tasks page's main list alongside plain tasks and Education deadlines. Actions surface
  // in Today only, once actually due — same "small stuff only shows up when it matters"
  // rule everything else there follows.
  const goalActionChips = useMemo(() => dueChips.filter((c) => c.kind === "goal"), [dueChips]);
  const goalMilestoneChips = useMemo(() => dueChips.filter((c) => c.kind === "goal-milestone"), [dueChips]);

  // Dashboard's own free-form drag reorder for its Goals section (see
  // dashboardOrderIndex in useGoals) — routes to whichever table the dragged chip
  // actually lives in. Mirrors setTaskOrder's pin-is-only-good-for-today convention.
  const onReorderGoalChip = useCallback((chip, newRank) => {
    const orderSetDate = toISO(new Date());
    if (chip.kind === "goal-milestone") setMilestoneDashboardOrder(chip.goalId, chip.milestoneId, newRank, orderSetDate);
    else if (chip.kind === "goal") setActionDashboardOrder(chip.goalId, chip.milestoneId, chip.id, newRank, orderSetDate);
  }, [setMilestoneDashboardOrder, setActionDashboardOrder]);

  const onChipClick = (chip) => {
    if (chip.kind === "goal") {
      const goingDone = !chip.done;
      // Same "whole thing just finished" celebration an assignment gets (see setEduDone
      // above) — a milestone is a goal's version of that: fires once every other action
      // in it is already done, so finishing the LAST step of a milestone gets confetti,
      // not every single step along the way.
      if (goingDone) {
        const milestone = goals.find((g) => g.id === chip.goalId)?.milestones.find((m) => m.id === chip.milestoneId);
        const otherActions = milestone?.actions.filter((a) => a.id !== chip.id) || [];
        if (milestone && otherActions.every((a) => a.done)) reportCompletion(milestone.title);
      }
      setActionDone(chip.goalId, chip.milestoneId, chip.id, goingDone);
    }
    // Used to toggle done the instant you tapped it, with no undo and no look at what's
    // actually left — this opens the same step-editor popup Education's own rows use
    // instead: see every sub-task/session still open, edit the due date, or mark the
    // whole thing done from in there.
    else if (chip.kind === "edu") setEditingEduId(chip.id);
    else if (chip.kind === "task") openTaskDetail(chip.id);
    // A group's due chip represents several rows at once — no single task to open the
    // same way a plain task chip does, so this opens its own popup instead (see
    // GroupDetailModal below): every step, right there, with an explicit "View in
    // Tasks" button for anyone who wants the full page — never an automatic jump.
    else if (chip.kind === "task-group-due") setOpenChip(chip);
    // Same idea for a goal's own deadline or a milestone's due date — no single task to
    // toggle done inline the way an edu/task chip can, but still its own popup (see
    // GoalChipModal below) rather than jumping straight to the Goals page.
    else if (chip.kind === "goal-deadline" || chip.kind === "goal-milestone") setOpenChip(chip);
  };

  const completeOnboarding = async (answers) => {
    await updateProfile({
      name: answers.name, categoryKeys: answers.categoryKeys, workStyle: answers.workStyle, educationCategory: answers.educationCategory,
      bestFocusTime: answers.bestFocusTime, biggestStruggle: answers.biggestStruggle, bedtimeHour: answers.bedtimeHour,
      onboarded: true,
    });
    if (answers.habitPicks.length > 0) await addHabitsBulk(answers.habitPicks);
    // The tour effect (watching profile.onboarded && !tourSeen) picks up from here on its
    // own — it opens as soon as profile updates above, and drives view/Settings/events/
    // schoolwork itself (see postTourStep). Nothing else to kick off here.
  };

  // "following" (repeating edu items with no stored series id) is already expanded into
  // individual ids by requestRemoveEduItem, which calls this once per id in parallel —
  // this only ever handles one id at a time.
  const removeEduItem = async (id) => {
    await removeTasksByEduId(id);
    await removeEduItemRaw(id);
  };

  // workDays: for Assignments, either a number of days (spreads that many "Work on: <title>"
  // tasks evenly up to the due date), "everyday" (one every day until due), or
  // {steps: [...]} — AI-generated step titles (from "Break it down for me"), spread the
  // same way. Every session task shares the same "Work on: <title>"/"Study: <title>"
  // title regardless of source, though — a specific AI-generated step description (or a
  // preview edit) goes in `notes` instead, not the title. Two reasons: (1) so an overdue
  // session and today's session for the same assignment visibly read as "the same thing,
  // one of them just slipped" rather than as two unrelated-looking tasks, and (2) so the
  // Dashboard/Tasks "collapse to the latest still-undone session" logic (which already
  // keyed off eduId) can now also collapse in views that group/dedupe by title.
  const addEduItem = async (title, type, subject, dueDate, dueStart, repeat, workDays, flexible = false) => {
    const rows = await addEduItems({ title, type, subject, occurrences: repeatDates(dueDate, repeat), dueStart, flexible });
    if (!rows || rows.length === 0) return;
    // A session's BASE estimate scales with the student's own pace setting (see
    // Settings' "Pace & capacity") — extended time/slower-than-average shows up as a
    // bigger, more honest number. sessionMinutesByLoad then spreads that base around per
    // day based on how loaded each day already is — a quiet night gets more than a
    // packed one instead of every session getting the exact same flat length regardless
    // of what else is going on that day. Homework is genuinely a lighter lift than a real
    // Assignment/Assessment sitting (~half an hour vs. ~an hour), so it keeps its own
    // pace-based baseline and a tighter floor/ceiling instead of sharing one number with
    // everything else on this page.
    const sessionMinutes = Math.round(30 * (profile.paceMultiplier || 1));
    const homeworkMinutesOpts = { min: 20, max: 45 };
    // Days marked fully off-limits (see Calendar's long-press) — excluded outright
    // everywhere a session could land below, never just deprioritized, with the same
    // "don't end up with nowhere to schedule at all" fallback every scheduler here
    // already gives its own candidate pool.
    const blockedSet = new Set(profile.blockedDates || []);

    if (type === "Homework") {
      // Shows up every day from today through the night before it's due, not just one
      // reminder the night before — a single faraway ping is easy to let slide, and
      // it's always one tap to push a day you're not getting to it forward. A day only
      // gets skipped once it's already carrying 5 other assignments' worth of sessions.
      // The night before is never skipped, so there's always at least that one backstop
      // reminder no matter how crowded everything else got.
      const todayISO = toISO(new Date());
      const CROWDED_DAY_THRESHOLD = 5;
      for (const row of rows) {
        const lastWorkDay = dayBefore(row.dueDate);
        const candidateDaysAll = dateRangeISO(todayISO, lastWorkDay);
        const openDays = candidateDaysAll.filter((d) => !blockedSet.has(d));
        const workDates = (openDays.length > 0 ? openDays : candidateDaysAll).filter((d) => {
          if (d === lastWorkDay) return true;
          const sessionsThatDay = tasks.filter((t) => t.date === d && t.eduId).length;
          return sessionsThatDay < CROWDED_DAY_THRESHOLD;
        });
        const workMinutesPerDay = sessionMinutesByLoad(workDates, tasks, events, sessionMinutes, homeworkMinutesOpts);
        workDates.forEach((workDate, i) => {
          addTask({ title: `Finish: ${title}`, date: workDate, start: null, duration: workMinutesPerDay[i], eduId: row.id, category: profile.educationCategory });
        });
      }
    } else if ((type === "Assignment" || type === "Assessment") && workDays) {
      const workVerb = type === "Assessment" ? "Study" : "Work on";
      const todayISO = toISO(new Date());
      // The Education page previews an Assignment/Assessment's schedule in a modal before
      // adding anything — previewItems carries whatever the user edited/removed there,
      // used exactly as-is for the first occurrence.
      const hasPreview = typeof workDays === "object" && "previewItems" in workDays;
      const previewItems = hasPreview ? workDays.previewItems : null;
      const effectiveSchedule = hasPreview ? workDays.schedule : workDays;
      const isAiSteps = typeof effectiveSchedule === "object" && Array.isArray(effectiveSchedule.steps) && effectiveSchedule.steps.length > 0;
      // A real Assignment/Assessment sitting — drafting/building, or actually studying —
      // runs around an hour, not the lighter Homework baseline above. An AI-generated step
      // also carries its own per-step minutes estimate (see generate-assignment-plan); that
      // becomes the base for THAT date instead of the flat 60 when it's available.
      const stepMinutesOpts = { min: 45, max: 90 };
      rows.forEach((row, rowIdx) => {
        if (rowIdx === 0 && previewItems) {
          // previewItems already carries a resolved `duration` for every item (see
          // EducationView's previewSchedule) — reused exactly as-is here, not
          // recalculated, so there's no second calculation that could land on a
          // different date-to-duration pairing than what the preview actually showed.
          previewItems.forEach((it) => {
            addTask({ title: `${workVerb}: ${title}`, date: it.date, start: null, duration: it.duration, eduId: row.id, category: profile.educationCategory, notes: it.notes || null, dateManual: !!it.dateManual });
          });
          return;
        }
        const startISO = row.dueDate > todayISO ? todayISO : row.dueDate;
        // Work leads up to the due date but never lands on it — you shouldn't still be
        // working the day it's due.
        const lastWorkDay = dayBefore(row.dueDate);
        const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
        if (isAiSteps) {
          const dates = distributeDatesByLoad(startISO, endISO, effectiveSchedule.steps.length, tasks, events, null, undefined, blockedSet);
          const stepBase = effectiveSchedule.steps.map((s) => (typeof s.minutes === "number" ? s.minutes : 60));
          const minutes = sessionMinutesByLoad(dates, tasks, events, stepBase, stepMinutesOpts);
          effectiveSchedule.steps.forEach((s, i) => {
            addTask({ title: `${workVerb}: ${title}`, date: dates[i], start: null, duration: minutes[i], eduId: row.id, category: profile.educationCategory, notes: s.title });
          });
        } else if (type === "Assessment") {
          // An assessment crams into the days right before it, not spread thin across
          // however far off it is — and each session's own length ramps up with it: light
          // and short right after you start studying, up to a full 90-minute session the
          // night before (see studyRampMinutes). The usual load adjustment still applies
          // on top of that ramped base, just with the wider 30-90 range this calls for
          // instead of a single sitting's 45-90.
          const dates = assessmentStudyDates(row.dueDate, effectiveSchedule, tasks, events, blockedSet);
          const rampBase = dates.map((_, i) => studyRampMinutes(i, dates.length));
          const minutes = sessionMinutesByLoad(dates, tasks, events, rampBase, { min: 30, max: 90 });
          dates.forEach((d, i) => {
            addTask({ title: `${workVerb}: ${title}`, date: d, start: null, duration: minutes[i], eduId: row.id, category: profile.educationCategory });
          });
        } else {
          const everydayDates = dateRangeISO(startISO, endISO);
          const everydayOpen = everydayDates.filter((d) => !blockedSet.has(d));
          const dates = effectiveSchedule === "everyday"
            ? (everydayOpen.length > 0 ? everydayOpen : everydayDates)
            : distributeDatesByLoad(startISO, endISO, effectiveSchedule, tasks, events, null, undefined, blockedSet);
          const minutes = sessionMinutesByLoad(dates, tasks, events, 60, stepMinutesOpts);
          dates.forEach((d, i) => {
            addTask({ title: `${workVerb}: ${title}`, date: d, start: null, duration: minutes[i], eduId: row.id, category: profile.educationCategory });
          });
        }
      });
    }
    return rows;
  };

  // Changing an Education deadline after it's already been created — the date/time
  // itself always saves right away, and if the date actually moved, every not-yet-done
  // work session tied to it (via eduId) gets re-dated to spread across the new window,
  // same load-balancing this item's sessions were originally scheduled with. A done
  // session stays put — it already happened on the day it happened.
  // Re-lays out an Education item's own not-done work/study sessions using whichever
  // scheduling rule its type gets RIGHT NOW — the same cram-before-the-test,
  // never-more-than-a-week, night-before-is-non-negotiable rule a brand new Assessment
  // gets (see assessmentStudyDates), or the usual load-aware spread for an Assignment.
  // Shared by updateEduDeadline below (whenever the due date itself actually moves) and
  // resetEduSchedule (an explicit "fix this up" ask, same due date, for sessions that
  // only look wrong because they were laid out under an older, since-fixed version of
  // one of these rules — a week-before cap that didn't used to exist, say).
  // A session she placed by hand stays on her day as long as that day still comes before
  // the due date. `resetAll` (the explicit reset button) is the one thing that overrides
  // that, and hands those sessions back to automatic scheduling.
  const reflowEduSessions = (item, resetAll = false) => {
    const open = tasks.filter((t) => t.eduId === item.id && !t.done);
    const kept = resetAll ? [] : open.filter((t) => isPinned(t, toISO(new Date())) && t.date < item.dueDate);
    const linked = open.filter((t) => !kept.includes(t)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    if (linked.length === 0) return;
    const blockedSet = new Set([...(profile.blockedDates || []), ...kept.map((t) => t.date)]);
    let dates;
    if (item.type === "Assessment") {
      dates = assessmentStudyDates(item.dueDate, linked.length, tasks, events, blockedSet);
    } else {
      const todayISO = toISO(new Date());
      const startISO = item.dueDate > todayISO ? todayISO : item.dueDate;
      const lastWorkDay = dayBefore(item.dueDate);
      const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
      dates = distributeDatesByLoad(startISO, endISO, linked.length, tasks, events, null, undefined, blockedSet);
    }
    linked.forEach((t, i) => setTaskDate(t.id, dates[Math.min(i, dates.length - 1)], resetAll ? false : undefined));
  };

  const updateEduDeadline = async (id, dueDate, dueStart) => {
    const item = eduItems.find((e) => e.id === id);
    if (!item || !dueDate) return;
    const dateChanged = dueDate !== item.dueDate;
    await setEduDeadlineRaw(id, dueDate, dueStart);
    if (!dateChanged) return;
    reflowEduSessions({ ...item, dueDate });
  };

  // "Reset to automatic schedule" in the Education step editor — for a test/assignment
  // whose sessions were laid out before a scheduling fix existed (the week-before cap on
  // Assessments, say) and never got touched since, so nothing ever re-triggered a reflow
  // for it. Same reflow as above, just without requiring the due date to actually change
  // first.
  const resetEduSchedule = (id) => {
    const item = eduItems.find((e) => e.id === id);
    if (!item) return;
    reflowEduSessions(item, true);
  };

  // Pulls in Canvas assignments/quizzes with due dates (see Settings' Canvas section,
  // the sync-canvas edge function) — a manual, tap-whenever sync, never automatic.
  // An already-imported item (matched by canvasAssignmentId) just gets its due date
  // refreshed, silently, if Canvas's own changed — nothing to decide there. Anything
  // NEW stops at a review step instead (see CanvasImportModal) rather than committing
  // on its own: Canvas's own "assignment" label covers plenty of announcements/reading
  // reminders with nothing to actually submit, course names don't always match whatever
  // a class is already called here, and there's no one universal "how often to work on
  // this" that fits every item — all three are real decisions, not something to guess
  // silently on her behalf.
  const [canvasSyncing, setCanvasSyncing] = useState(false);
  const [canvasSyncResult, setCanvasSyncResult] = useState(null); // { added, updated } | { error } | null
  const [canvasPendingItems, setCanvasPendingItems] = useState(null); // review-modal items, or null when none pending
  const [canvasUpdatedCount, setCanvasUpdatedCount] = useState(0);
  const [canvasImporting, setCanvasImporting] = useState(false);
  const syncCanvas = async () => {
    if (canvasSyncing) return;
    if (!profile?.canvasDomain || !profile?.canvasToken) {
      setCanvasSyncResult({ error: "Add your Canvas domain and access token above first." });
      return;
    }
    setCanvasSyncing(true);
    setCanvasSyncResult(null);
    try {
      const { data, error } = await supabase.functions.invoke("sync-canvas", {
        body: { domain: profile.canvasDomain, token: profile.canvasToken },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const items = data?.items || [];
      const toReview = [];
      let updated = 0;
      for (const item of items) {
        const dueDate = toISO(new Date(item.dueAt));
        const existing = eduItems.find((e) => e.canvasAssignmentId === item.externalId);
        if (existing) {
          if (existing.dueDate !== dueDate) {
            await updateEduDeadline(existing.id, dueDate, null);
            updated++;
          }
        } else {
          toReview.push({ ...item, dueDate, selected: true });
        }
      }
      setCanvasUpdatedCount(updated);
      if (toReview.length > 0) setCanvasPendingItems(toReview);
      else setCanvasSyncResult({ added: 0, updated });
    } catch (e) {
      setCanvasSyncResult({ error: e.message || "Couldn't reach Canvas." });
    } finally {
      setCanvasSyncing(false);
    }
  };

  // The review modal's confirm — `reviewed` is its own edited copy of canvasPendingItems
  // (title/subject/type/selected, per item, plus the one shared work-schedule choice for
  // Assignments and one for Assessments — see CanvasImportModal). Only ever reached for
  // items that aren't already imported, so this is always a fresh addEduItem per item,
  // same path (and same auto-scheduled sessions) a manual add already goes through.
  const confirmCanvasImport = async (reviewed, assignmentWorkDays, assessmentWorkDays) => {
    setCanvasImporting(true);
    let added = 0;
    for (const item of reviewed) {
      if (!item.selected) continue;
      // Flagged for its own plan rather than the shared default schedule (see
      // CanvasImportModal's per-item "Break down with AI") — same generate-assignment-
      // plan call a manual add's own AI breakdown makes, just keyed off whatever she
      // pasted into that one item's details box instead of one schedule applied to
      // everything. Passing `{ steps }` as `workDays` routes addEduItem into its own
      // isAiSteps branch, which spreads these across real dates itself — no separate
      // preview step needed the way Education's own add form builds one, since there's
      // nothing to show a preview of yet until this call actually returns.
      let workDays = item.type === "Assessment" ? assessmentWorkDays : assignmentWorkDays;
      if (item.type === "Assignment" && item.useAI && (item.details?.trim() || item.photos?.length > 0)) {
        try {
          const data = await askAI("generate-assignment-plan", {
            title: item.title, type: item.type, details: (item.details || "").trim(), dueDate: item.dueDate, lightened: stressLightened,
            images: photosForAI(item.photos), schedule: daySchedule(item.dueDate, tasks, events, profile.blockedDates),
          });
          const steps = (data?.steps || []).filter((s) => s.title).map((s) => ({ ...s, title: sanitizeStepTitle(s.title) }));
          if (steps.length === 0) throw new Error(data?.problem || "No steps came back.");
          workDays = { steps };
        } catch (e) {
          // A planner hiccup on one item shouldn't stop the rest of the import or lose
          // this one: it lands with the default schedule instead, and says so.
          reportSaveError(`"${item.title}" got the default schedule because the AI plan didn't work. ${e.message}`);
        }
      }
      const rows = await addEduItem(item.title, item.type, item.subject || "", item.dueDate, null, "None", workDays, false);
      if (rows && rows[0]) {
        await setCanvasId(rows[0].id, item.externalId);
        added++;
      }
    }
    setCanvasImporting(false);
    setCanvasPendingItems(null);
    setCanvasSyncResult({ added, updated: canvasUpdatedCount });
    setCanvasUpdatedCount(0);
  };
  const cancelCanvasImport = () => {
    setCanvasPendingItems(null);
    setCanvasSyncResult(canvasUpdatedCount > 0 ? { added: 0, updated: canvasUpdatedCount } : null);
    setCanvasUpdatedCount(0);
  };

  // Same idea as updateEduDeadline above, for a "break it down" group's own overall due
  // date — shared by TasksView (expand the group, click its due badge) and Dashboard's
  // Coming Up (click the badge there directly), so both save and reflow identically.
  const updateGroupDueDate = async (groupId, date, start) => {
    const groupTasks = tasks.filter((t) => t.groupId === groupId);
    const current = groupTasks[0];
    if (!current || !date) return;
    const dateChanged = date !== current.groupDueDate;
    await setGroupDueDate(groupId, date, start);
    if (!dateChanged) return;
    const todayISO = toISO(new Date());
    const kept = groupTasks.filter((t) => isPinned(t, todayISO) && t.date < date);
    const undone = groupTasks.filter((t) => !t.done && !kept.includes(t)).sort((a, b) => (a.date || "").localeCompare(b.date || ""));
    if (undone.length === 0) return;
    const startISO = date > todayISO ? todayISO : date;
    const lastWorkDay = dayBefore(date);
    const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
    const dates = distributeDatesByLoad(startISO, endISO, undone.length, tasks, events, null, undefined, new Set([...(profile.blockedDates || []), ...kept.map((t) => t.date)]));
    undone.forEach((t, i) => setTaskDate(t.id, dates[i]));
  };

  // A grade you already have in hand — a paper handed back in class, a test score from a
  // portal — shouldn't require pretending it was ever scheduled on the calendar just to
  // get it into Grades. This skips addEduItem entirely (no work-session tasks, no due
  // date that means anything) and goes straight to a done, already-scored edu_item.
  // dueDate is set to today purely as a technical placeholder the schema expects; being
  // `done` from the moment it's created keeps it out of every "due"/upcoming view.
  const addManualGradeItem = async (subject, title, scoreEarned, scorePossible) => {
    const rows = await addEduItems({ title, type: "Assignment", subject, occurrences: [toISO(new Date())] });
    if (!rows || rows.length === 0) return;
    const { id } = rows[0];
    await setEduDone(id, true);
    await setEduScore(id, scoreEarned, scorePossible);
  };

  const addEduSession = (eduId, sessionTitle, date, time, duration, isAllDay, dateManual = false) => {
    addTask({ title: sessionTitle, date, start: isAllDay ? null : timeToDecimal(time), duration: isAllDay ? null : duration, eduId, category: profile.educationCategory, dateManual });
  };

  // Which edu item's step-editor popup (EduSessionsModal) is open — one instance for
  // the whole app, not just Education's own rows, since clicking a due-date chip on
  // Calendar needs to open the exact same thing instead of instantly toggling done with
  // no way back (see onChipClick below).
  const [editingEduId, setEditingEduId] = useState(null);
  const [eduSessionBreakingDown, setEduSessionBreakingDown] = useState(false);
  const [eduSessionBreakdownError, setEduSessionBreakdownError] = useState(null);

  // Every class touched from either side of the app — same list EducationView's own
  // add form already computes, just needed here too for the lifted step-editor modal's
  // subject dropdown.
  const knownEduSubjects = useMemo(
    () => Array.from(new Set([...eduItems.map((e) => e.subject), ...(gradeClasses || []).map((c) => c.subject)].filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [eduItems, gradeClasses]
  );

  // One-click quick add from the step-editor's own day picker (a specific date the
  // student chose there) — every quick-added session is all-day, regardless of type.
  // Distinct from quickAddEduSession below, which auto-picks the date for Tasks' own
  // "+ Add session" affordance instead of taking one.
  const quickAddEduSessionOnDate = (eduId, date) => {
    const item = eduItems.find((e) => e.id === eduId);
    if (!item || !date) return;
    const sessionTitle = item.type === "Assessment" ? `Study: ${item.title}` : item.type === "Homework" ? `Finish: ${item.title}` : `Work on: ${item.title}`;
    addEduSession(eduId, sessionTitle, date, "17:00", 60, true, true);
  };

  // Replaces every existing session/sub-task for this item with a fresh AI-generated
  // plan — same planner the "Break it down with AI" flow at creation uses. Assignment-only
  // (see EduSessionsModal, which only offers this button for that type).
  const breakDownExistingEduItem = async (item, details, photos = []) => {
    if ((!details.trim() && photos.length === 0) || eduSessionBreakingDown) return;
    setEduSessionBreakingDown(true);
    setEduSessionBreakdownError(null);
    try {
      const todayISOForHint = toISO(new Date());
      const lastWorkDayForHint = dayBefore(item.dueDate);
      const startISOForHint = item.dueDate > todayISOForHint ? todayISOForHint : item.dueDate;
      const endISOForHint = lastWorkDayForHint < startISOForHint ? startISOForHint : lastWorkDayForHint;
      const daysForHint = dateRangeISO(startISOForHint, endISOForHint);
      const stepHint = daysForHint.filter((d) => !(profile.blockedDates || []).includes(d)).length || daysForHint.length;
      const data = await askAI("generate-assignment-plan", {
        title: item.title, type: item.type, details: details.trim(), dueDate: item.dueDate, stepHint, lightened: stressLightened,
        images: photosForAI(photos), schedule: daySchedule(item.dueDate, tasks.filter((t) => t.eduId !== item.id), events, profile.blockedDates),
      });
      const steps = (data?.steps || []).filter((s) => s.title).map((s) => ({ ...s, title: sanitizeStepTitle(s.title) }));
      if (steps.length === 0) throw new Error(data?.problem || "No steps came back. Try adding more detail.");
      const todayISOForPlan = toISO(new Date());
      const startISO = item.dueDate > todayISOForPlan ? todayISOForPlan : item.dueDate;
      const lastWorkDay = dayBefore(item.dueDate);
      const endISO = lastWorkDay < startISO ? startISO : lastWorkDay;
      const dates = distributeDatesByLoad(startISO, endISO, steps.length, tasks, events, null, undefined, new Set(profile.blockedDates || []));
      // The real delete (removeTask), not the undo-toast-wrapped requestRemoveTask —
      // this replaces a whole batch of sessions at once, and awaited so every old one
      // is actually gone before any new one goes in, instead of racing a delete that's
      // still in flight against an add landing right after it (which is what used to
      // leave old sessions still sitting there alongside the new plan).
      await Promise.all(tasks.filter((t) => t.eduId === item.id).map((t) => removeTask(t.id)));
      // Every session of the same assignment shares one uniform title (see addEduItem's
      // own isAiSteps branch) — what actually makes one step's own content show up (the
      // EduSessionsModal row, the StepNotes "Next: X" line) is its NOTES, not its title.
      // This used to put the step's own description straight into the title instead,
      // which is why it never showed up anywhere a session's title isn't displayed.
      const workVerb = item.type === "Assessment" ? "Study" : "Work on";
      steps.forEach((s, i) => {
        const minutes = Math.round(Math.min(90, Math.max(45, s.minutes ?? 60)) / 5) * 5;
        addTask({ title: `${workVerb}: ${item.title}`, date: dates[i], start: null, duration: minutes, eduId: item.id, category: profile.educationCategory, notes: s.title });
      });
    } catch (e) {
      setEduSessionBreakdownError(e.message || "Couldn't reach the planner. It may not be set up yet.");
    } finally {
      setEduSessionBreakingDown(false);
    }
  };

  // The Tasks page's one-click "+ Add session" on an expanded edu deadline — same
  // auto-placed-day logic as TasksView's addGroupStep, so the two feel like the same
  // feature: lands on the lightest-loaded day from the day after the last existing
  // session through the day before the due date, instead of mechanically taking the
  // very next day regardless of how busy it already is.
  const quickAddEduSession = (eduId) => {
    const item = eduItems.find((e) => e.id === eduId);
    if (!item) return;
    const todayISO = toISO(new Date());
    const existingDates = tasks.filter((t) => t.eduId === eduId).map((t) => t.date).filter(Boolean).sort();
    const lastDate = existingDates[existingDates.length - 1];
    const dayAfterLast = lastDate ? toISO(addDays(new Date(lastDate + "T00:00:00"), 1)) : todayISO;
    const floor = dayAfterLast < todayISO ? todayISO : dayAfterLast;
    const cap = dayBefore(item.dueDate);
    const date = floor > cap ? cap : lightestDateInRange(floor, cap, tasks, events, new Set(profile.blockedDates || []));
    const sessionTitle = item.type === "Assessment" ? `Study: ${item.title}` : `Work on: ${item.title}`;
    addEduSession(eduId, sessionTitle, date, "17:00", 60, true);
  };

  // Only the genuine first load shows this — profile also quietly re-fetches every time
  // the tab regains focus (see useRealtimeSync), and without this guard that flipped
  // profileLoading back to true on every single tab switch, replacing the ENTIRE app
  // (whatever page you were on) with this full-screen message instead of just updating
  // profile in place once the fresh copy lands. Same fix as DashboardView's own skeleton
  // guard, for the same reason.
  if (!profileLoading) profileEverLoadedRef.current = true;
  if ((profileLoading && !profileEverLoadedRef.current) || !profile) return <FullScreenMessage text="Loading your data..." />;
  if (!profile.onboarded) return <OnboardingQuiz onComplete={completeOnboarding} />;

  const theme = resolveTheme(profile.themeColor);

  const categoryKeys = profile.categoryKeys;
  const resolvedCategoryColors = {};
  categoryKeys.forEach((cat, i) => {
    // Explicit choice > one of the original 4's default > a rotating fallback for a
    // custom category that's never been recolored, so several new ones don't all end up
    // looking identical.
    const key = profile.categoryColors[cat] || DEFAULT_CATEGORY_COLOR_KEYS[cat] || FALLBACK_CATEGORY_COLOR_ROTATION[i % FALLBACK_CATEGORY_COLOR_ROTATION.length];
    // `accent` is the swatch's own raw, undarkened hex — the same one shown in the
    // accent-color picker. `text` is deliberately darkened for legible body copy on a
    // pale bg, but that same darkening makes a warm color like Pink read as maroon when
    // used as a short bold label instead — `accent` is what a caller should reach for there.
    resolvedCategoryColors[cat] = resolveCategoryColor(key);
  });
  // A handful of places across the app fall back to CATEGORY_COLORS.Personal when a
  // task/event's own category isn't recognized — safe when "Personal" is one of the
  // defaults, but a user can rename or remove it entirely now. Keep it defined as a
  // quiet safety net regardless, so nothing crashes; it just won't be offered as an
  // actual pickable category unless it's genuinely still in categoryKeys.
  if (!resolvedCategoryColors.Personal) {
    resolvedCategoryColors.Personal = resolveCategoryColor(DEFAULT_CATEGORY_COLOR_KEYS.Personal);
  }

  const setCategoryColor = (category, swatchKey) => {
    updateProfile({ categoryColors: { ...profile.categoryColors, [category]: swatchKey } });
  };

  // One tap sets the accent, every one of her own categories' colors (cycling the
  // bundle's list if she has more categories than it names — a custom 6th+ category
  // just picks back up at the start of the list), and light/dark together — see
  // BUNDLED_THEMES. Still just the same three fields the picker below already edits one
  // at a time, so nothing stops nudging a single piece of it afterward.
  const applyBundledTheme = (bundleKey) => {
    const bundle = BUNDLED_THEMES[bundleKey];
    if (!bundle) return;
    const categoryColors = {};
    categoryKeys.forEach((cat, i) => { categoryColors[cat] = bundle.categories[i % bundle.categories.length]; });
    updateProfile({ themeColor: bundle.accent, categoryColors });
    onSetDarkMode(bundle.dark);
  };

  // Rename in place (keeps its color/order) AND carries every task/event/goal item
  // already tagged with the old name over to the new one, so nothing silently falls
  // back to a default color or drops out of a filter dropdown. If this was the
  // category currently playing the "School"/Education role, that tracking moves with
  // it too — see profile.educationCategory.
  const renameCategory = (oldKey, newKey) => {
    const trimmed = newKey.trim();
    if (!trimmed || trimmed === oldKey || categoryKeys.includes(trimmed)) return;
    const nextKeys = categoryKeys.map((k) => (k === oldKey ? trimmed : k));
    const nextColors = { ...profile.categoryColors };
    if (nextColors[oldKey]) { nextColors[trimmed] = nextColors[oldKey]; delete nextColors[oldKey]; }
    const patch = { categoryKeys: nextKeys, categoryColors: nextColors };
    if (oldKey === profile.educationCategory) patch.educationCategory = trimmed;
    updateProfile(patch);
    renameCategoryInTasks(oldKey, trimmed);
    renameCategoryInEvents(oldKey, trimmed);
    renameCategoryInGoals(oldKey, trimmed);
  };
  const addCategory = (name) => {
    const trimmed = name.trim();
    if (!trimmed || categoryKeys.includes(trimmed)) return;
    updateProfile({ categoryKeys: [...categoryKeys, trimmed] });
  };
  const removeCategory = (key) => {
    if (categoryKeys.length <= 1) return; // always keep at least one category to assign things to
    if (key === profile.educationCategory) return; // permanent — Education/Grades tasks always need somewhere to land
    updateProfile({ categoryKeys: categoryKeys.filter((k) => k !== key) });
  };

  // Every table's user_id column is "references auth.users(id) on delete cascade" (see
  // schema.sql), so deleting the auth user is enough — Postgres wipes everything else
  // (profile, tasks, events, goals, habits, journal, all of it) on its own. The edge
  // function verifies the caller's own JWT server-side before doing anything; it never
  // trusts a client-supplied id for something this destructive.
  const deleteAccount = async () => {
    const { data, error } = await supabase.functions.invoke("delete-account", {});
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    await onSignOut();
  };

  return (
    <CategoryColorsProvider value={resolvedCategoryColors} keys={categoryKeys}>
    <PullToRefresh>
    <div
      className="app-shell"
      style={{
        "--primary": theme.primary,
        "--primary-dark": theme.primaryDark,
        "--primary-tint": theme.primaryTint,
        "--primary-text-on-tint": ensureReadable(theme.primaryDark),
        "--primary-on-fill": textColorForFill(theme.primaryDark),
        fontFamily: "'DM Sans', -apple-system, sans-serif", background: PAPER_BG, height: "100dvh", color: INK,
        display: "flex", overflow: "hidden",
        // Keeps content clear of a notch/Dynamic Island and the home-indicator bar on
        // iPhone (both in the installed PWA and the native app) — a no-op everywhere else.
        paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)", paddingRight: "env(safe-area-inset-right)",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,700&display=swap');
        * { box-sizing: border-box; }
        /* Apple's own buttons depress instantly, almost linearly (no perceptible lag
           between touch-down and the visual response — apple-design §1), then settle
           back smoothly with no overshoot — a plain tap isn't a momentum gesture, so
           it stays critically damped rather than bouncy (apple-design §4: bounce is
           reserved for a flick/drag release, never a static press). The :active rule
           below overrides just the transform timing for the quick depress; this base
           rule's slower exponential ease-out is what plays on release. */
        button { font-family: inherit; cursor: pointer; transition: transform .25s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .15s ease, background-color .15s ease, border-color .15s ease, opacity .15s ease; }
        button:active:not(:disabled) { transform: scale(0.96); transition: transform .08s cubic-bezier(0.4, 0, 0.2, 1); }
        button:disabled { cursor: default; }
        /* A click still leaves a button focused, which some browsers/webviews then draw
           a persistent outline around — only actually useful for keyboard navigation, so
           it stays for that (:focus-visible) and gets dropped for a mouse click. */
        button:focus:not(:focus-visible) { outline: none; }
        /* Expand/collapse toggles (a "break it down" group or Education deadline row on
           Tasks) get tapped repeatedly in quick succession — the global press-shrink felt
           like a bounce there specifically, so they skip it and rely on the row's own
           hover shadow for feedback instead. */
        .expand-toggle:active:not(:disabled) { transform: none !important; }
        input, select, textarea { font-family: inherit; transition: border-color .15s ease, box-shadow .15s ease; }
        input:focus, select:focus, textarea:focus { outline: none; border-color: ${PRIMARY} !important; box-shadow: 0 0 0 3px rgba(110,147,183,0.16); }
        ::-webkit-scrollbar { width: 8px; height: 8px; }
        ::-webkit-scrollbar-thumb { background: #D9D9D9; border-radius: 4px; }
        .btn-primary:hover:not(:disabled) { box-shadow: 0 3px 10px rgba(110,147,183,0.35); transform: translateY(-1px); }
        .btn-ghost:hover:not(:disabled) { background: var(--track, #F5F5F5) !important; border-color: #D1D5DB !important; }
        .btn-delete { border-radius: 999px !important; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; }
        .btn-delete:hover:not(:disabled) { background: var(--blocked-bg, #FBEAEA) !important; color: #B03A3A !important; }
        /* A full-strength × on every single row makes an accidental delete easy — dimmed
           at rest, full opacity once you're actually looking at that row (hover, or
           keyboard focus so it's still reachable without a mouse). Left at 0.35 rather
           than fully hidden so it stays visible/tappable on touch, which has no hover
           state to reveal it with. */
        .hoverable .btn-delete { opacity: 0.35; transition: opacity .15s ease; }
        .hoverable:hover .btn-delete, .hoverable:focus-within .btn-delete { opacity: 1; }
        /* The tick drawing itself on (see shared/Checkbox.jsx), not an instant icon swap. */
        @keyframes checkboxTickDraw { from { stroke-dashoffset: 24; } to { stroke-dashoffset: 0; } }
        /* The coral line drawing itself through a just-finished title (see shared/StrikeThrough.jsx). */
        @keyframes strikeDraw { from { transform: scaleX(0); } to { transform: scaleX(1); } }
        /* The small ring of brand-colored dots a checkbox bursts outward on tick — rotate
           to this dot's own angle, then travel outward along that rotated axis, so every
           dot's direction is set by --burst-angle alone with no per-dot math needed. */
        @keyframes checkboxBurst {
          0% { transform: translate(-50%, -50%) rotate(var(--burst-angle)) translateX(0) scale(1); opacity: 1; }
          100% { transform: translate(-50%, -50%) rotate(var(--burst-angle)) translateX(var(--burst-dist)) scale(0.4); opacity: 0; }
        }
        /* The backdrop itself (.sheet-overlay) now appears at full strength instantly,
           with no fade of its own — only the card (.sheet-surface, below) animates in.
           It used to be the other way around: this WRAPPER faded in as one unit,
           backdrop and card together, which means for that whole ~140ms the backdrop
           was partially transparent too, letting whatever's behind it (bright, busy
           calendar content especially) show through more than intended — easy to catch
           mid-fade in a screenshot and read as "this is rendering on top of the modal,"
           even though it resolves correctly a frame later. A backdrop that blocks the
           view is a functional requirement, not a cosmetic one, so it shouldn't be the
           thing fading. */
        .modal-portal-enter { }
        /* Below the same ~860px breakpoint Sidebar switches to its mobile layout at, every
           modal that opts in (.sheet-overlay on the backdrop, .sheet-surface on the dialog
           box itself — see lib/styles.js's overlayStyle/modalStyle consumers) becomes a
           real bottom sheet instead of a centered dialog: a floating card anchored near
           the bottom edge (not flush against it or the sides — a small gutter all around
           reads as a deliberate floating surface, not a layout that just ran out of room),
           rounded on every corner, and it slides up into place rather than just fading —
           the single biggest "this feels like a native app, not a website" cue on a phone.
           .sheet-surface is pinned with its own left/right/bottom instead of a flex-
           centered percentage width — width:100% of a flex item that's centered in a row
           whose own width can be thrown off by backdrop-filter's containing-block effects
           (a real iOS Safari issue, not reproducible in every browser) risks the box
           ending up wider than the screen and clipped symmetrically on both edges. Pinned
           insets can't produce that: the browser always solves width as exactly
           "container − left − right", never more. .sheet-surface's own transform lives
           entirely on a descendant of the fixed overlay, never on an ancestor of it, so it
           can't disturb the overlay's own fixed-position containing block (see
           modalPortalIn's note above). Desktop widths are untouched — same centered
           dialog as before. */
        @keyframes sheetSlideUp { from { transform: translateY(28px); opacity: 0.4; } to { transform: translateY(0); opacity: 1; } }
        /* Desktop's own, subtler entrance for the same card — a small settle rather than
           the mobile sheet's full slide-up. Applies everywhere by default; the mobile
           media query below overrides it with sheetSlideUp via !important. */
        @keyframes modalCardIn { from { transform: translateY(8px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        .sheet-surface, .modal-card-fade { animation: modalCardIn 160ms cubic-bezier(0.22, 1, 0.36, 1) both; }
        @media (max-width: 860px) {
          .sheet-overlay { display: block !important; padding: 0 !important; }
          .sheet-surface {
            position: fixed !important;
            left: 10px !important; right: 10px !important; top: auto !important;
            bottom: calc(10px + env(safe-area-inset-bottom)) !important;
            width: auto !important; max-width: none !important; margin: 0 !important;
            border-radius: 20px !important;
            max-height: 80dvh !important; overflow-y: auto !important;
            animation: sheetSlideUp 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
          }
        }
        @media (prefers-reduced-transparency: reduce) {
          .sheet-overlay { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; background: rgba(26,26,46,0.6) !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sheet-surface, .modal-card-fade { animation: none !important; }
        }
        /* Shared by every bottom-center toast (Undo, save-error, homework follow-up) —
           slide+fade instead of popping into existence. Safe to put the transform right
           on these toasts themselves (each is its own position:fixed element, not an
           ancestor of one), unlike ModalPortal's wrapper above. */
        @keyframes toastSlideIn { from { opacity: 0; transform: translateX(-50%) translateY(10px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }
        @keyframes toastSlideOut { from { opacity: 1; transform: translateX(-50%) translateY(0); } to { opacity: 0; transform: translateX(-50%) translateY(10px); } }
        /* Shared by every loading skeleton (see shared/Skeleton.jsx) — a gentle pulse,
           not a sweeping shimmer, so it reads as "still settling" rather than demanding
           attention. Backs off to a static tone under the catch-all reduced-motion rule
           below, same as every other animation in this file. */
        .skeleton-block { background: var(--border, #D9D3E6); opacity: 0.5; animation: skeletonPulse 1.3s ease-in-out infinite; }
        @keyframes skeletonPulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 0.75; } }
        /* Sidebar nav is a column (mobile top bar, then page content) below 861px, and a
           row (fixed-width rail beside content) at desktop widths — see Sidebar.jsx. */
        .app-shell { flex-direction: column; }
        @media (min-width: 861px) {
          .app-shell { flex-direction: row; }
        }
        /* Dashboard fits one screen once there's room for its 2-column grid — each
           column scrolls internally on its own (see DashboardView's .dv-col) instead of
           the whole page scrolling. Below that the grid stacks to one column and needs
           normal page scroll instead, like every other mobile view. */
        @media (min-width: 901px) {
          .dashboard-wrap { overflow-y: hidden !important; }
        }
        @media (max-width: 640px) {
          input, select, textarea { font-size: 16px !important; } /* prevents iOS auto-zoom-on-focus */
          /* The 44px/32px side padding on .dashboard-wrap is there to clear the desktop
             sidebar and line Today's steps up with the page title — on a phone the sidebar
             is a bottom tab bar instead, so that much padding just eats into a screen
             that's already narrow. Pulled back down to a normal, symmetric margin here. */
          .dashboard-wrap { padding: 16px !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
          button:active:not(:disabled), .btn-primary:hover:not(:disabled), .hoverable:hover { transform: none !important; }
        }
      `}</style>

      <Sidebar
        view={view}
        setView={setView}
        onOpenWeeklyReview={() => setShowWeeklyReview(true)}
        onOpenSettings={() => setShowSettings(true)}
        onOpenSearch={() => setShowSearch(true)}
        onOpenFeedback={() => setShowFeedback(true)}
        onSignOut={onSignOut}
        highlightTarget={tourSpotlight}
      />

      <div
        className={view === "dashboard" ? "dashboard-wrap" : undefined}
        style={{
          maxWidth: view === "calendar" ? "none" : view === "dashboard" ? 1220 : 1100, margin: "0 auto", width: "100%",
          padding: view === "calendar" ? "16px 24px 12px" : view === "dashboard" ? "16px 32px 16px 44px" : "20px 16px 60px",
          flex: 1, minHeight: 0, display: "flex", flexDirection: "column",
          overflowY: view === "calendar" ? "hidden" : "auto",
        }}
      >
        <Suspense fallback={<div style={{ fontSize: 13, color: "#B4BCC5", padding: "40px 0", textAlign: "center" }}>Loading...</div>}>
        {view === "dashboard" && (
          <DashboardView
            profile={profile}
            events={events}
            tasks={visibleTasks}
            habits={habits}
            eduItems={eduItems}
            goals={goals}
            loading={tasksLoading || eventsLoading || eduItemsLoading || habitsLoading || goalsLoading}
            onSetHabitDone={setHabitDone}
            onToggleDone={setTaskDone}
            setView={setView}
            onSelectDay={setDayView}
            onStartFocus={openFocus}
            onAddTask={addTask}
            onPushTomorrow={pushTaskForward}
            onReorderTasks={setTaskOrder}
            onCheckOffStep={requestStepDone}
            onCheckOffNoteStep={requestNoteStepDone}
            autoOpenBrainDump={autoOpenBrainDump}
            onAutoOpenBrainDumpHandled={() => setAutoOpenBrainDump(false)}
            hasActiveFocusSession={!!focusTask}
            focusSlotRef={setDashboardFocusSlot}
            goalActionChips={goalActionChips}
            goalMilestoneChips={goalMilestoneChips}
            onToggleGoalChip={onChipClick}
            onReorderGoalChip={onReorderGoalChip}
            onOpenWhatsInTheWay={setStuckTaskId}
          />
        )}
        {view === "calendar" && postTourStep === "events" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: SURFACE, borderRadius: 14, padding: "14px 18px", marginBottom: 16 }}>
            <div style={{ fontSize: 13.5, color: INK }}>Add any upcoming events — tap a day to add one.</div>
            <button onClick={() => { setPostTourStep("schoolwork"); setView("education"); }} style={primaryBtn}>Done</button>
          </div>
        )}
        {view === "calendar" && monthView && (
          <MonthView
            monthDate={monthView}
            setMonthDate={setMonthView}
            events={events}
            dueChips={dueChips}
            onSelectDay={setDayView}
            onExitMonth={exitMonth}
            educationCategory={profile.educationCategory}
            blockedDates={profile.blockedDates}
            onToggleBlockedDay={toggleBlockedDay}
          />
        )}
        {view === "calendar" && !monthView && (
          <CalendarView
            days={days}
            weekStart={weekStart}
            setWeekStart={setWeekStart}
            dayView={dayView}
            onSetDayView={setDayView}
            onEnterMonth={enterMonth}
            events={events}
            dueChips={dueChips}
            tasks={visibleTasks}
            onCellClick={(date, hour) => setModal({ date, hour })}
            onChipClick={onChipClick}
            onRescheduleTask={rescheduleTask}
            onRescheduleEvent={(id, date, hour) => updateEvent(id, hour != null ? { date, start: hour } : { date })}
            onResizeEvent={(id, minutes) => updateEvent(id, { duration: minutes })}
            onEditEvent={setEditingEvent}
            onOpenTaskDetail={openTaskDetail}
            onSetTaskDone={setTaskDone}
            educationCategory={profile.educationCategory}
            blockedDates={profile.blockedDates}
            onToggleBlockedDay={toggleBlockedDay}
          />
        )}
        {view === "tasks" && (
          <TasksView
            tasks={visibleTasks}
            events={events}
            onAddTask={addTask}
            onToggleDone={setTaskDone}
            onCheckOffStep={requestStepDone}
            onCheckOffNoteStep={requestNoteStepDone}
            onSetCategory={setTaskCategory}
            onRemove={requestRemoveTask}
            onRemoveGroup={requestRemoveGroup}
            onOpenTaskDetail={openTaskDetail}
            onSetDate={setTaskDateManual}
            onRescheduleTask={rescheduleTask}
            onSetStart={setTaskStart}
            onUpdateGroupDueDate={updateGroupDueDate}
            onOpenFocus={openFocus}
            eduItems={eduItems}
            onSetEduDone={setEduDone}
            onUpdateEduDeadline={updateEduDeadline}
            onAddEduSession={quickAddEduSession}
            onRemoveEduItem={requestRemoveEduItem}
            onGoToEducation={() => setView("education")}
            goalActionChips={goalActionChips}
            goalMilestoneChips={goalMilestoneChips}
            onToggleGoalChip={onChipClick}
            onGoToGoals={() => setView("goals")}
            educationCategory={profile.educationCategory}
            onOpenWhatsInTheWay={setStuckTaskId}
            stressLightened={stressLightened}
            blockedDates={profile.blockedDates}
          />
        )}
        {view === "goals" && (
          <GoalsView
            goals={goals}
            defaultCategory={categoryKeys.includes("Personal") ? "Personal" : categoryKeys[0]}
            onAddGoal={addGoal}
            onRemoveGoal={removeGoal}
            onRenameGoal={renameGoal}
            onSetGoalCategory={setGoalCategory}
            onSetGoalDeadline={setGoalDeadline}
            onAddMilestone={addMilestone}
            onRemoveMilestone={removeMilestone}
            onRenameMilestone={renameMilestone}
            onSetMilestoneDueDate={setMilestoneDueDate}
            onAddAction={addAction}
            onMoveAction={moveAction}
            onSetActionDone={setActionDone}
            onRemoveAction={removeAction}
            onRenameAction={renameAction}
            onSetActionDueDate={setActionDueDate}
            onRegenerateMilestone={regenerateMilestoneWithAI}
            onOpenFocus={openGoalActionFocus}
            stressLightened={stressLightened}
          />
        )}
        {view === "habits" && (
          <HabitsView habits={habits} onAddHabit={addHabit} onRemoveHabit={removeHabit} onSetDone={setHabitDone} />
        )}
        {view === "lists" && (
          <ListsView
            lists={lists}
            onAddList={addList}
            onRemoveList={removeList}
            onRenameList={renameList}
            onAddItem={addListItem}
            onSetItemDone={setListItemDone}
            onRemoveItem={removeListItem}
            onRenameItem={renameListItem}
          />
        )}
        {view === "education" && postTourStep === "schoolwork" && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: SURFACE, borderRadius: 14, padding: "14px 18px", marginBottom: 16 }}>
            <div style={{ fontSize: 13.5, color: INK }}>Add any upcoming schoolwork — assignments, tests, anything due soon.</div>
            <button onClick={() => { setPostTourStep(null); setView("dashboard"); setAutoOpenBrainDump(true); }} style={primaryBtn}>Done</button>
          </div>
        )}
        {view === "education" && (
          <EducationView
            eduItems={eduItems}
            tasks={visibleTasks}
            events={events}
            onAddEduItem={addEduItem}
            onSetEduDone={setEduDone}
            onRemoveEduItem={requestRemoveEduItem}
            onRemoveSession={requestRemoveTask}
            onSetSessionDone={setTaskDone}
            onCheckOffStep={requestStepDone}
            onCheckOffNoteStep={requestNoteStepDone}
            onOpenFocus={openFocus}
            educationCategory={profile.educationCategory}
            gradeClasses={gradeClasses}
            setEditingEduId={setEditingEduId}
            stressLightened={stressLightened}
            blockedDates={profile.blockedDates}
          />
        )}
        {view === "grades" && (
          <GradesView
            eduItems={eduItems}
            classes={gradeClasses}
            educationCategory={profile.educationCategory}
            onAddManualGrade={addManualGradeItem}
            onEndTerm={endGradeTerm}
            onAddCategory={addGradeCategory}
            onRenameCategory={renameGradeCategory}
            onSetCategoryWeight={setGradeCategoryWeight}
            onSetCategoryScoreMode={setGradeCategoryScoreMode}
            onRemoveCategory={removeGradeCategory}
            onRemoveClass={removeGradeClass}
            onSetScore={setEduScore}
            onSetItemCategory={setEduGradeCategory}
            onSetItemWeight={setEduItemWeight}
            onRemoveItem={removeEduItem}
            onEnsureClass={ensureGradeClass}
          />
        )}
        </Suspense>
      </div>

      {showSettings && (
        <SettingsModal
          themeColor={profile.themeColor}
          onSetTheme={(key) => updateProfile({ themeColor: key })}
          onApplyBundledTheme={applyBundledTheme}
          categoryColors={profile.categoryColors}
          onSetCategoryColor={setCategoryColor}
          categoryKeys={categoryKeys}
          onRenameCategory={renameCategory}
          onAddCategory={addCategory}
          onRemoveCategory={removeCategory}
          protectedCategory={profile.educationCategory}
          onReplayTour={() => { setShowSettings(false); setPostTourStep(null); setView("dashboard"); setTourOpen(true); }}
          darkMode={darkMode}
          onToggleDarkMode={onToggleDarkMode}
          userId={userId}
          push={push}
          whatnowNotifications={profile.whatnowNotifications}
          whatnowIntervalMinutes={profile.whatnowIntervalMinutes}
          whatnowWindowStart={profile.whatnowWindowStart}
          whatnowWindowEnd={profile.whatnowWindowEnd}
          startReminders={profile.startReminders}
          morningPush={profile.morningPush}
          morningPushHour={profile.morningPushHour}
          paceMultiplier={profile.paceMultiplier}
          afterSchoolBufferMinutes={profile.afterSchoolBufferMinutes}
          transitionBufferMinutes={profile.transitionBufferMinutes}
          canvasDomain={profile.canvasDomain}
          canvasToken={profile.canvasToken}
          onSyncCanvas={syncCanvas}
          canvasSyncing={canvasSyncing}
          canvasSyncResult={canvasSyncResult}
          onUpdateProfile={updateProfile}
          onSignOut={onSignOut}
          onDeleteAccount={deleteAccount}
          onClose={() => { setShowSettings(false); if (postTourStep === "events") setView("calendar"); }}
        />
      )}

      {canvasPendingItems && (
        <CanvasImportModal
          items={canvasPendingItems}
          knownSubjects={knownEduSubjects}
          onConfirm={confirmCanvasImport}
          onCancel={cancelCanvasImport}
          importing={canvasImporting}
        />
      )}

      {modal && (
        <QuickAddModal
          initial={modal}
          onClose={() => setModal(null)}
          onSave={(item) => {
            const occurrences = repeatDates(item.date, item.repeat, item.customDays);
            addEvents(occurrences.map((d) => ({ title: item.title, date: d, start: item.start, duration: item.duration, category: item.category || "Personal" })));
            setModal(null);
          }}
          blockedDates={profile?.blockedDates}
          onToggleBlockedDay={toggleBlockedDay}
        />
      )}

      {editingEvent && (
        <QuickAddModal
          event={editingEvent}
          hasFollowing={events.some((e) =>
            e.id !== editingEvent.id && e.title === editingEvent.title && e.category === editingEvent.category &&
            e.start === editingEvent.start && e.duration === editingEvent.duration && e.date >= editingEvent.date
          )}
          onClose={() => setEditingEvent(null)}
          onUpdate={({ id, repeat, customDays, ...patch }) => {
            updateEvent(id, patch);
            if (repeat && repeat !== "None") {
              const occurrences = repeatDates(patch.date, repeat, customDays).slice(1); // first date is this event itself
              if (occurrences.length > 0) {
                addEvents(occurrences.map((d) => ({ title: patch.title, date: d, start: patch.start, duration: patch.duration, category: patch.category })));
              }
            }
            setEditingEvent(null);
          }}
          onDelete={async (id, mode) => {
            if (mode === "following") {
              const ids = events
                .filter((e) => e.title === editingEvent.title && e.category === editingEvent.category &&
                  e.start === editingEvent.start && e.duration === editingEvent.duration && e.date >= editingEvent.date)
                .map((e) => e.id);
              for (const eid of ids) await removeEvent(eid);
            } else {
              await removeEvent(id);
            }
            setEditingEvent(null);
          }}
          blockedDates={profile?.blockedDates}
          onToggleBlockedDay={toggleBlockedDay}
        />
      )}

      {focusTask && (
        <FocusTimerModal
          // Keyed by task id — switching which task this modal is timing (via
          // onSwitchTask, or starting a new one from elsewhere) should reset the ring/
          // clock to a fresh state, not keep counting down whatever the previous task
          // had left. portalTarget changing on its own (Dashboard <-> elsewhere) must
          // NOT remount it, which is exactly what keying only on task.id gives us.
          key={focusTask.id}
          task={focusTask}
          tasks={tasks}
          eduItems={eduItems}
          profile={profile}
          setView={setView}
          onToggleStepDone={setTaskDone}
          onCheckOffNoteStep={requestNoteStepDone}
          resumeState={focusTask.resumeState}
          onClose={() => { clearFocusSession(); setFocusTask(null); }}
          onComplete={(investedMin) => {
            if (focusTask.kind === "goalAction") setActionDone(focusTask.goalId, focusTask.milestoneId, focusTask.id, true);
            else if (focusTask.id) setTaskDone(focusTask.id, true, investedMin);
          }}
          onOpenDetail={focusTask.kind === "goalAction" ? undefined : openTaskDetail}
          onSwitchTask={openFocus}
          onUpdateEstimate={focusTask.kind === "goalAction" ? undefined : setTaskDuration}
          portalTarget={view === "dashboard" ? dashboardFocusSlot : null}
        />
      )}

      {breakdownForExisting && (
        <BreakdownPreviewModal
          heading={breakdownForExisting.title}
          items={breakdownForExisting.items}
          onChangeItems={(items) => setBreakdownForExisting((b) => ({ ...b, items }))}
          onConfirm={confirmBreakdownForExisting}
          onCancel={() => setBreakdownForExisting(null)}
        />
      )}

      {showStressCheckin && (
        <StressCheckInModal onClose={() => setShowStressCheckin(false)} onAnswer={answerStressCheckin} />
      )}

      {stuckTaskId && (
        <WhatsInTheWayModal
          taskTitle={tasks.find((t) => t.id === stuckTaskId)?.title || ""}
          isBreakdownStep={!!tasks.find((t) => t.id === stuckTaskId)?.groupId || !!tasks.find((t) => t.id === stuckTaskId)?.eduId}
          breakingDown={breakingDownExisting}
          onClose={() => setStuckTaskId(null)}
          onSnooze={() => pushTaskForward(stuckTaskId)}
          onBreakDown={() => startBreakdownForExisting(stuckTaskId)}
          onQuickStart={() => { const t = tasks.find((x) => x.id === stuckTaskId); if (t) openFocus(t.id, t.title); }}
        />
      )}

      {editingEduId && (() => {
        const editingEduItem = eduItems.find((e) => e.id === editingEduId);
        if (!editingEduItem) return null;
        const eduCol = resolvedCategoryColors[profile.educationCategory] || resolvedCategoryColors.School || resolvedCategoryColors.Personal;
        return (
          <EduSessionsModal
            key={editingEduItem.id}
            item={editingEduItem}
            col={eduCol}
            sessions={tasks.filter((t) => t.eduId === editingEduId)}
            onClose={() => { setEditingEduId(null); setEduSessionBreakdownError(null); }}
            onMarkDone={(done) => { setEduDone(editingEduItem.id, done); setEditingEduId(null); }}
            onToggleSession={(id, done) => (done && requestStepDone ? requestStepDone(id) : setTaskDone(id, done))}
            onSetSessionNotes={setTaskNotes}
            onSetSessionDate={setTaskDateManual}
            onRemoveSession={requestRemoveTask}
            onAddSession={quickAddEduSessionOnDate}
            onUpdateDeadline={updateEduDeadline}
            onSetFlexible={setEduFlexible}
            onSetSubject={setEduSubject}
            knownSubjects={knownEduSubjects}
            onBreakDown={(details, photos) => breakDownExistingEduItem(editingEduItem, details, photos)}
            breakingDown={eduSessionBreakingDown}
            breakdownError={eduSessionBreakdownError}
            onResetSchedule={() => resetEduSchedule(editingEduItem.id)}
            blockedDates={profile.blockedDates}
          />
        );
      })()}

      {editingTask && (
        <TaskDetailModal
          key={editingTask.id}
          task={tasks.find((t) => t.id === editingTask.id) || editingTask}
          onClose={() => setEditingTask(null)}
          onRename={renameTask}
          onToggleDone={setTaskDone}
          onRemove={requestRemoveTask}
          onOpenFocus={openFocus}
          onSetDate={setTaskDateManual}
          onSetStart={setTaskStart}
          onSetDuration={setTaskDuration}
          onSetNotes={setTaskNotes}
        />
      )}

      {openChip?.kind === "task-group-due" && (() => {
        const steps = tasks.filter((t) => t.groupId === openChip.id);
        if (steps.length === 0) return null; // the group finished/emptied while this was open
        const withDue = steps.find((t) => t.groupDueDate) || steps[0];
        return (
          <GroupDetailModal
            key={openChip.id}
            groupTitle={withDue.groupTitle || withDue.title}
            groupDueDate={withDue.groupDueDate}
            groupDueStart={withDue.groupDueStart}
            steps={steps}
            onSetGroupDeadline={(date, start) => (date ? updateGroupDueDate(openChip.id, date, start) : setGroupDueDate(openChip.id, date, start))}
            onToggleStepDone={(id, done) => (done ? requestStepDone(id) : setTaskDone(id, false))}
            onOpenStep={(id) => { setOpenChip(null); openTaskDetail(id); }}
            onClose={() => setOpenChip(null)}
            onViewInTasks={() => { setOpenChip(null); setView("tasks"); }}
          />
        );
      })()}

      {openChip?.kind === "goal-deadline" && (() => {
        const goal = goals.find((g) => g.id === openChip.goalId);
        if (!goal) return null;
        return (
          <GoalChipModal
            key={goal.id}
            kind="goal-deadline"
            title={goal.title}
            dueDate={goal.deadline}
            dueStart={goal.deadlineStart}
            onSetDate={(date, start) => setGoalDeadline(goal.id, date, start)}
            onClose={() => setOpenChip(null)}
            onViewInGoals={() => { setOpenChip(null); setView("goals"); }}
          />
        );
      })()}

      {openChip?.kind === "goal-milestone" && (() => {
        const goal = goals.find((g) => g.id === openChip.goalId);
        const milestone = goal?.milestones.find((m) => m.id === openChip.milestoneId);
        if (!milestone) return null;
        return (
          <GoalChipModal
            key={milestone.id}
            kind="goal-milestone"
            title={milestone.title}
            dueDate={milestone.dueDate}
            dueStart={milestone.dueStart}
            onSetDate={(date, start) => setMilestoneDueDate(goal.id, milestone.id, date, start)}
            onClose={() => setOpenChip(null)}
            onViewInGoals={() => { setOpenChip(null); setView("goals"); }}
          />
        );
      })()}

      {showWeeklyReview && (
        <WeeklyReviewModal
          tasks={tasks}
          goals={goals}
          habits={habits}
          onClose={() => setShowWeeklyReview(false)}
        />
      )}

      {taskDeleteUndo.pending && <UndoToast label={taskDeleteUndo.pending.label} onUndo={undoTaskDelete} />}
      {eduDeleteUndo.pending && <UndoToast label={eduDeleteUndo.pending.label} onUndo={undoEduDelete} />}
      {stepDoneUndo.pending && <UndoToast label={stepDoneUndo.pending.label} onUndo={undoStepDone} />}
      {noteStepDoneUndo.pending && <UndoToast label={noteStepDoneUndo.pending.label} onUndo={undoNoteStepDone} />}
      {pushUndo.pending && !taskDeleteUndo.pending && !eduDeleteUndo.pending && !stepDoneUndo.pending && !noteStepDoneUndo.pending && (
        <UndoToast label={pushUndo.pending.label} onUndo={undoPush} />
      )}
      {autoMoves.length > 0 && !pushUndo.pending && !taskDeleteUndo.pending && !eduDeleteUndo.pending && !stepDoneUndo.pending && !noteStepDoneUndo.pending && (
        <UndoToast
          label={movesLabel(autoMoves, toISO(new Date()))}
          // No undo onto a blocked day: unblocking it is what puts those back.
          onUndo={undoableMoves(autoMoves, toISO(new Date())).length > 0 && !autoMoves.some((m) => (profile?.blockedDates || []).includes(m.fromDate)) ? undoAutoMoves : null}
        />
      )}
      {hwFollowUp && (
        <HomeworkFollowUpToast
          title={hwFollowUp.title}
          onWholeThing={() => resolveHwFollowUp(true)}
          onJustToday={() => resolveHwFollowUp(false)}
        />
      )}
      <SaveErrorToast />
      <CompletionToast />

      {showSearch && (
        <SearchModal
          tasks={visibleTasks}
          eduItems={eduItems}
          goals={goals}
          habits={habits}
          events={events}
          onClose={() => setShowSearch(false)}
          onGoTo={setView}
          onOpenTask={openFocus}
        />
      )}

      {tourOpen && (
        <TourOverlay
          setView={setView}
          onCloseModals={() => { setShowSettings(false); setShowWeeklyReview(false); setShowFeedback(false); }}
          onFinish={finishTour}
          onSpotlightChange={setTourSpotlight}
        />
      )}

      {showFeedback && <FeedbackModal onSubmit={addFeedback} onClose={() => setShowFeedback(false)} />}
    </div>
    </PullToRefresh>
    </CategoryColorsProvider>
  );
}
