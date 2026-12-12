import { addDays, toISO } from "./dateHelpers";

// Working on an assignment (a breakdown/project step, or an Education "Work on"
// session) first, then studying (an Education "Study" session), then homework last —
// only ever used by compareTaskPriority below to break a tie between two things due the
// exact same day (e.g. an assignment and a test both due tomorrow); due date itself
// always takes priority over this. Reads whatever signal the caller's own item
// shape happens to carry: the resolved Education type directly
// ("Homework"/"Assignment"/"Assessment", for a deadline row that has one but no session
// title of its own), a groupId (a breakdown project step reads the same as "working on
// an assignment" even with no title prefix), or the title itself (the
// "Finish:"/"Work on:"/"Study:" prefixes addEduItem already gives every work session).
// Anything matching none of those — a plain task, a goal milestone — sorts after all
// three.
export function taskKindRank({ eduType, groupId, title } = {}) {
  if (eduType === "Assignment" || groupId) return 0;
  if (eduType === "Assessment") return 1;
  if (eduType === "Homework") return 2;
  const t = title || "";
  if (t.startsWith("Work on: ")) return 0;
  if (t.startsWith("Study: ")) return 1;
  if (t.startsWith("Finish: ")) return 2;
  return 3;
}

// Overdue, due today, or due tomorrow — "a test/assignment is due the next day" — jumps
// ahead of the kind-based order below; nothing about "homework first" should bury
// something that's actually about to be late.
export function isUrgentSoon(dateISO, todayISO) {
  if (!dateISO) return false;
  return dateISO <= toISO(addDays(new Date(todayISO + "T00:00:00"), 1));
}

// Packs the automatic sort order (goal-vs-task tier, then urgent-tier, then due date,
// then kind, then duration) into ONE integer, so a manually-dragged item's pinned
// position (see pinnedRankBetween below) lives on the exact same number line as
// everything that's still auto-sorted — that's what lets a brand-new item (never
// dragged) slot in correctly relative to old pinned ones, and what lets a drag
// interleave with auto-sorted items instead of only ever floating above or below ALL of
// them as a block. Goal actions/milestones always trail every real task (same as before
// — they're real work, but less urgent than today's actual to-do list by nature,
// regardless of how soon they're due), encoded as the OUTERMOST, most dominant tier so
// nothing below it (urgency, date, kind) can ever let a goal item outrank a real task.
const GOAL_MULT = 1000000000;
const URGENT_MULT = 500000000;
const DAY_MULT = 20000;
const KIND_MULT = 2500;
const DAY_OFFSET = 4000; // keeps the (today-relative, possibly negative) day count non-negative before multiplying
const NO_DATE_DAYS = 9999; // sentinel: sorts after any realistic real date

function daysFromToday(dateISO, todayISO) {
  if (!dateISO) return NO_DATE_DAYS;
  return Math.round((new Date(`${dateISO}T00:00:00`) - new Date(`${todayISO}T00:00:00`)) / 86400000);
}

export function autoRank(item, todayISO) {
  const d = item.sortDate || item.dueDate || item.date || null;
  const goalTier = item.isGoalItem ? 1 : 0;
  const urgent = isUrgentSoon(d, todayISO) ? 0 : 1;
  const days = Math.max(0, daysFromToday(d, todayISO) + DAY_OFFSET);
  const kind = taskKindRank(item);
  const duration = Math.min(2000, Math.max(0, item.duration ?? 30));
  return goalTier * GOAL_MULT + urgent * URGENT_MULT + days * DAY_MULT + kind * KIND_MULT + duration;
}

// A dragged item's position only ever comes from THIS — called once, at drop time, with
// the effective ranks (see effectiveRank below) of whichever two items it landed between
// — never recomputed from a whole-list stamp. That's deliberate: only the ONE item that
// actually got dragged needs a persisted position; its neighbors' own relative order
// never changed, so they're left exactly as they were (nothing else to write, and
// nothing else gets "frozen" by someone else's drag).
export function pinnedRankBetween(prevRank, nextRank) {
  if (prevRank == null && nextRank == null) return 0;
  if (prevRank == null) return nextRank - 1000;
  if (nextRank == null) return prevRank + 1000;
  const mid = Math.round((prevRank + nextRank) / 2);
  if (mid > prevRank && mid < nextRank) return mid;
  // Neighbors are adjacent (or equal) integers — no room to land strictly between them.
  // Nudging backward never collides with either (prevRank - 1 can never equal nextRank,
  // which sits at or past prevRank + 1), which matters more here than landing on a
  // mathematically perfect midpoint that doesn't exist.
  return prevRank - 1;
}

// The OLD ordering scheme (before pinnedRankBetween existed) stamped a sequential 0, 1,
// 2... onto every visible row on a single drag. Any orderIndex this small could only be
// leftover data from that scheme — a REAL pin is always derived from autoRank (minimum
// realistic value in the tens of millions), so it's never this small in practice. Without
// this floor, old leftover stamps read as valid "today" pins forever (they'll never
// naturally expire, since whoever last touched them may well have done it today),
// completely overriding due-date order with whatever arbitrary sequence they were
// stamped in — exactly what a leftover stamp from one of this feature's own earlier,
// now-replaced implementations looked like in practice.
const MIN_VALID_PIN = 10000;

// A fresh drag from earlier today (orderSetDate === todayISO, orderIndex a real pin —
// see MIN_VALID_PIN above) always reads as its own pinned orderIndex; anything else —
// never dragged, a stale drag from a previous day, or leftover data from before this
// scheme existed — falls back to autoRank. Exported so callers that need to compute a
// NEW pin (the dragged item's two final neighbors, at drop time) can read each
// neighbor's current effective position the exact same way the sort itself does.
export function effectiveRank(item, todayISO) {
  const fresh = item.orderIndex != null && Math.abs(item.orderIndex) >= MIN_VALID_PIN && item.orderSetDate === todayISO;
  return fresh ? item.orderIndex : autoRank(item, todayISO);
}

// The one shared ordering every "what's on my plate" list (Dashboard's Anytime today,
// Tasks' Today glance, Tasks' Upcoming list) sorts by, so a manual drag read on one page
// lands in the same place on the others. Expects each item to carry `date` (or
// `sortDate`, when the day it's scheduled differs from the day it's actually due),
// `duration`, and whatever taskKindRank above needs (`title`/`groupId`/`eduType`) — plus,
// for a manually dragged item, `orderIndex`/`orderSetDate`. Just a plain numeric
// comparison now — all the actual ordering logic (urgency, date, kind, duration, and
// where a drag fits among all of that) lives in effectiveRank/autoRank/
// pinnedRankBetween above, on one shared number line.
export function compareTaskPriority(a, b, todayISO) {
  return effectiveRank(a, todayISO) - effectiveRank(b, todayISO);
}

// How many of this specific assignment's/project's own work sessions have already come
// and gone (scheduled on or before today) without being finished — a rough "how long has
// she been stuck on this one thing" signal, not a count of everything left to do on it.
// Three or more means it's been multiple separate sessions with no real progress, which
// is worth a nudge to switch to something else for a while rather than grinding on the
// same assignment again.
export const STALE_SESSION_THRESHOLD = 3;
export function staleSessionCount(tasks, { eduId, groupId }, todayISO) {
  if (!eduId && !groupId) return 0;
  return (tasks || []).filter(
    (t) => !t.done && t.date && t.date <= todayISO && ((eduId && t.eduId === eduId) || (groupId && t.groupId === groupId))
  ).length;
}

// Same "worth a nudge" idea as staleSessionCount above, but for a plain task (no
// groupId/eduId) — there's no "sessions" to count for a single row, so this counts days
// since it was actually created instead (a plain task now shows up every day from
// creation, not just a short lead window — see defaultLeadDays — so "days visible" and
// "days since created" are the same thing for one of these). Three-plus days of quietly
// showing up without being touched is the same signal a persistent reminder risks being
// tuned out through sheer habituation, same STALE_SESSION_THRESHOLD as the session case.
export function isStalePlainTask(task, todayISO) {
  if (!task || task.done || task.groupId || task.eduId || !task.createdAt) return false;
  const createdISO = task.createdAt.slice(0, 10);
  const daysSince = Math.round((new Date(todayISO) - new Date(createdISO)) / 86400000);
  return daysSince >= STALE_SESSION_THRESHOLD;
}
