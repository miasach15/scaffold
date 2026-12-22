export const pad = (n) => String(n).padStart(2, "0");
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (d, n) => {
  const nd = new Date(d);
  nd.setDate(nd.getDate() + n);
  return nd;
};
// Canonical "what day is it, locally" helpers for Tasks' overdue/move-a-task logic — a
// thin, explicitly-named wrapper over toISO(new Date()) (already the safe local-getter
// pattern, not a UTC-based one) so nothing in that logic can drift back to
// new Date().toISOString(), which is UTC and would shift the boundary by hours depending
// on the user's timezone.
export const getLocalToday = () => toISO(new Date());
export const getLocalTomorrow = () => toISO(addDays(new Date(), 1));

// A task is overdue exactly when it has a real due date earlier than today and isn't
// done — no lead-window math, no "days late" count, just that. `today` defaults to
// getLocalToday() but takes an explicit override so this is testable across mocked
// dates/timezones without faking the system clock.
export const isOverdueTask = (t, today = getLocalToday()) => !!t.date && !t.done && t.date < today;

// Overdue tasks, oldest due date first — the thing avoided longest floats to the top.
export const sortOverdueOldestFirst = (tasks, today = getLocalToday()) =>
  tasks.filter((t) => isOverdueTask(t, today)).sort((a, b) => a.date.localeCompare(b.date));

// Whether a Calendar chip belongs on this particular day's cell. A plain task always
// stays on its own real due date, even once it's overdue — that's genuinely the day it
// was due, and it shows again in Tasks' "From earlier" group instead of moving here.
// Other rollOverdueToToday-eligible kinds (goal/Education chips) still roll onto today
// once overdue, unchanged from before.
export const chipBelongsOnDay = (chip, dayISO, todayISO, rollOverdueToToday) => {
  if (rollOverdueToToday && chip.kind !== "event" && chip.kind !== "task" && !chip.done && chip.date < todayISO) {
    return dayISO === todayISO;
  }
  return chip.date === dayISO;
};
export const startOfWeek = (d) => {
  const nd = new Date(d);
  const day = (nd.getDay() + 6) % 7; // Monday = 0
  nd.setDate(nd.getDate() - day);
  nd.setHours(0, 0, 0, 0);
  return nd;
};
export const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
export const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
export const dayLabel = (d) => d.toLocaleDateString(undefined, { weekday: "short" });
export const dateLabel = (d) => d.getDate();
// How many consecutive days (ending today) a habit has been checked off. If today
// isn't checked yet, counts back from yesterday instead — so an ongoing streak
// doesn't read as broken just because you haven't gotten to today yet.
export const currentStreak = (doneDates) => {
  const doneSet = new Set(doneDates);
  let cursor = doneSet.has(toISO(new Date())) ? new Date() : addDays(new Date(), -1);
  let streak = 0;
  while (doneSet.has(toISO(cursor))) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
};
export const monthLabel = (d) => d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
export const hourLabel = (h) => {
  const hr = h % 24;
  const ampm = hr < 12 ? "AM" : "PM";
  let disp = hr % 12;
  if (disp === 0) disp = 12;
  return `${disp} ${ampm}`;
};
export const timeToDecimal = (t) => {
  if (!t) return 9;
  const [h, m] = t.split(":").map(Number);
  return h + m / 60;
};
export const decimalToTimeLabel = (dec) => {
  // Wrapped to a single 24h clock first — a caller estimating "done around" by stacking
  // remaining work past midnight (e.g. now=22.8 + 1.5h left = 24.3) would otherwise show
  // "12:xx PM" instead of the correct "12:xx AM".
  const wrapped = ((dec % 24) + 24) % 24;
  const h = Math.floor(wrapped);
  const m = Math.round((wrapped - h) * 60);
  const ampm = h < 12 ? "AM" : "PM";
  let disp = h % 12;
  if (disp === 0) disp = 12;
  return `${disp}:${pad(m)} ${ampm}`;
};
// Raw minutes reads fine for a short task ("30m") but falls apart for anything that
// spans hours ("405m" for an 8:15-3:00 school day) — nobody thinks in triple-digit
// minutes. Switches to "Xh" / "Xh Ym" past the hour mark; under an hour is unchanged.
export const formatDuration = (min) => {
  if (min == null) return "";
  const rounded = Math.round(min);
  if (rounded < 60) return `${rounded}m`;
  const h = Math.floor(rounded / 60);
  const m = rounded % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};
// The reverse of timeToDecimal, for pre-filling an <input type="time"> from a stored
// decimal-hours value.
export const decimalToTimeInput = (dec) => {
  if (dec == null) return "";
  const h = Math.floor(dec);
  const m = Math.round((dec - h) * 60);
  return `${pad(h)}:${pad(m)}`;
};
export const daysUntil = (iso) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(iso + "T00:00:00");
  return Math.round((target - today) / 86400000);
};
// leadDays is the "days needed" a task was created with — once today falls within that
// many days of the due date, it's flagged urgent regardless of the generic day-count
// thresholds below (e.g. a task due in 10 days that needs 5 days of work goes urgent at
// day 5, not just in the last 3 days like everything else).
export const urgencyInfo = (iso, done, leadDays) => {
  if (!iso || done) return null;
  const d = daysUntil(iso);
  // "Overdue" reads as a verdict on you; "carried over" reads as the app doing the work
  // of keeping it in front of you. Same fact (it rolls onto Today either way — see
  // rollOverdueToToday), softer frame, and deliberately not the same alarm color as
  // something genuinely due today/soon (below) — that distinction is the whole point.
  if (d < 0) return { label: d === -1 ? "Carried over" : `Carried over: ${-d}d`, tone: "carried" };
  if (leadDays && d <= leadDays - 1) {
    return { label: d === 0 ? "Due today" : `Urgent: ${d} day${d === 1 ? "" : "s"} left`, tone: "danger" };
  }
  if (d === 0) return { label: "Due today", tone: "warn" };
  if (d === 1) return { label: "Due tomorrow", tone: "warn" };
  // "In N days" is ambiguous — due in N days, or scheduled N days from now? A real day
  // name says exactly which. Within the coming week that's unambiguous on its own
  // ("Due Wed"); further out it repeats within a month, so it needs the month/day too.
  const dateObj = new Date(iso + "T00:00:00");
  const dueLabel = d <= 6 ? dayLabel(dateObj) : dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return { label: `Due ${dueLabel}`, tone: d <= 3 ? "soon" : "neutral" };
};
// True once a task with a due date + "days needed" has entered its work window (today is
// within leadDays of the due date) but isn't yet actually due — the "show it every day,
// but not urgent yet" vs. "urgent" split TodaySection needs.
export const inLeadWindow = (iso, leadDays, done) => {
  if (!iso || !leadDays || done) return false;
  const d = daysUntil(iso);
  return d >= 0 && d <= leadDays - 1;
};
// A task that was given a due date but neither "bigger than one sitting" option (no
// explicit "days needed", not broken into grouped steps) still shouldn't just vanish
// until its due date arrives — it defaults to a 2-day window (shows every day, flips
// urgent the day before it's due) same as if you'd typed "2" into Days needed. Grouped
// steps and Education-generated sessions already have their own per-day scheduling, so
// they're left out of this default and keep showing only on their assigned day.
export const defaultLeadDays = (t) => {
  if (t.leadDays) return t.leadDays;
  if (t.groupId || t.eduId || !t.date) return null;
  return 2;
};
export const dateRangeISO = (startISO, endISO) => {
  if (!startISO) return [];
  if (endISO < startISO) return [startISO];
  const arr = [];
  let cur = new Date(startISO + "T00:00:00");
  const end = new Date(endISO + "T00:00:00");
  while (cur <= end) {
    arr.push(toISO(cur));
    cur = addDays(cur, 1);
  }
  return arr.length ? arr : [startISO];
};
export const dayBefore = (iso) => toISO(addDays(new Date(iso + "T00:00:00"), -1));
// A study session right after you start reviewing for a test is lighter — just getting
// oriented — than one the night before it. This ramps linearly from a brief 30-minute
// session at the start of a study run up to a full 90-minute one by the last session
// before the test, so sessions actually intensify as the test gets closer (and as more
// study time has already gone in) instead of every night getting the same flat length
// regardless of how close it actually is. `i` is the session's position counting from
// the START of the run (0 = earliest/furthest from the test), `count` the total sessions
// in the run (see assessmentStudyDates, which this is meant to pair with — same date order).
// A single-session run (the test is basically tomorrow) goes straight to the top of the
// range, since that one session IS the night-before cram.
export const studyRampMinutes = (i, count) => {
  if (count <= 1) return 90;
  return Math.round((30 + (90 - 30) * (i / (count - 1))) / 5) * 5;
};
// The actual day range an assessment's study sessions are ever allowed to land in —
// never more than a week (MAX_LEAD_DAYS) before it, whatever a caller asks for, and
// always ending on the night before (never on the due date itself). Exported on its own
// so anywhere else that offers a day for an assessment's own session — the manual "+ Add
// session" day picker included — can only ever offer a day from this same window,
// instead of silently allowing one further back than assessmentStudyDates itself would
// ever actually choose.
// blockedDates: optional Set of ISO date strings the student has marked fully off-limits
// (see Calendar's long-press) — dropped from the window outright, "night before is
// non-negotiable" included; if she's blocked the night before a test, that's not a
// session to force in anyway. Falls back to not excluding anything if every day in the
// window would otherwise be blocked, same as distributeDatesByLoad's own fallback.
export const assessmentStudyWindow = (dueISO, blockedDates) => {
  const todayISOStr = toISO(new Date());
  const lastWorkDay = dayBefore(dueISO);
  if (lastWorkDay < todayISOStr) return [todayISOStr];

  const MAX_LEAD_DAYS = 7;
  const earliestCandidate = toISO(addDays(new Date(lastWorkDay + "T00:00:00"), -(MAX_LEAD_DAYS - 1)));
  const windowStart = earliestCandidate < todayISOStr ? todayISOStr : earliestCandidate;
  const candidates = dateRangeISO(windowStart, lastWorkDay); // ascending; lastWorkDay is always the final entry
  if (blockedDates && blockedDates.size > 0) {
    const open = candidates.filter((d) => !blockedDates.has(d));
    if (open.length > 0) return open;
  }
  return candidates;
};

// An assessment's actual study dates: the day right before it is never optional — that's
// the one session that always has to be there, test or no test, however busy that day
// already looks — and studying never starts more than a week (MAX_LEAD_DAYS) out, however
// big a count was asked for, since cramming further back than that just front-loads time
// that would otherwise go to other classes' own work without actually helping this one.
// Within that same-week ceiling, if fewer sessions are needed than the full week allows,
// the rest go on whichever of the remaining candidate days are carrying the least
// already (same minutes-based load accounting as distributeDatesByLoad) — distributing
// the workload evenly matters more here than exactly which day inside an already-short,
// already-close-to-the-test window a given session lands on, so load wins ties, with the
// day nearer the test preferred only when two candidates are equally loaded.
export const assessmentStudyDates = (dueISO, count, existingTasks, existingEvents, blockedDates) => {
  const candidates = assessmentStudyWindow(dueISO, blockedDates);
  // The due date's already today or past — assessmentStudyWindow collapses to just
  // today either way, so there's nothing left to distribute a requested `count` across;
  // ignore it entirely rather than packing several copies of today into the result.
  if (dayBefore(dueISO) < toISO(new Date())) return candidates;
  const wanted = Math.max(1, count);

  if (wanted === candidates.length) return candidates;

  if (wanted > candidates.length) {
    // More sessions asked for (an AI breakdown can land here — it sizes its own step
    // count off the assignment's scope, not this week-out ceiling) than there are
    // distinct days within the ceiling — pack the extras onto existing days instead of
    // ever reaching back further, spread as evenly as the day count allows. Every
    // eligible day is getting used regardless, so load-balancing doesn't apply here
    // (same reasoning as distributeDatesByLoad's own over-count branch); the final one
    // still always lands on the night before.
    const totalDays = candidates.length;
    return Array.from({ length: wanted }, (_, i) => candidates[Math.min(totalDays - 1, Math.floor((i * totalDays) / wanted))]);
  }

  const loadOf = (d) =>
    (existingTasks || []).filter((t) => t.date === d).reduce((s, t) => s + (t.duration ?? 30), 0) +
    (existingEvents || []).filter((e) => e.date === d).reduce((s, e) => s + (e.duration ?? 60), 0);
  const others = candidates.slice(0, -1); // every candidate except the non-negotiable night before
  const rest = others
    .slice()
    .sort((a, b) => loadOf(a) - loadOf(b) || b.localeCompare(a))
    .slice(0, wanted - 1)
    .sort((a, b) => a.localeCompare(b));
  return [...rest, candidates[candidates.length - 1]];
};
export const formatShortDate = (iso) =>
  new Date(iso + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
// customDays: array of day-of-week ints (0=Sun..6=Sat), only used when repeat === "Custom"
export const repeatDates = (startISO, repeat, customDays) => {
  if (!repeat || repeat === "None") return [startISO];
  const dates = [];
  let cur = new Date(startISO + "T00:00:00");
  const isWeekly = repeat === "Weekly";
  const isWeekdays = repeat === "Weekdays";
  const isCustom = repeat === "Custom";
  const step = isWeekly ? 7 : 1;
  const iterations = isWeekly ? 12 : 90; // ~3 months weekly, ~3 months day-by-day
  for (let i = 0; i < iterations && dates.length < 60; i++) {
    const dow = cur.getDay();
    const include = isWeekly ? true : isWeekdays ? dow !== 0 && dow !== 6 : isCustom ? (customDays || []).includes(dow) : true; // Daily
    if (include) dates.push(toISO(cur));
    cur = addDays(cur, step);
  }
  return dates.length ? dates : [startISO];
};
// Spreads `count` items evenly across the range [startISO, endISO] with never more than
// one item per day, and NEVER past endISO — if it fits, the last item lands exactly on
// endISO. If there are more items than days available (e.g. 8 steps but only 3 days
// before something's due), extra items get packed onto existing days within the window
// instead — still evenly as possible, but endISO is a hard ceiling, never crossed.
export const distributeDates = (startISO, endISO, count) => {
  if (count <= 0) return [];
  const start = new Date(startISO + "T00:00:00");
  const end = new Date(endISO + "T00:00:00");
  const totalDays = Math.max(0, Math.round((end - start) / 86400000));
  const availableSlots = totalDays + 1;

  let offsets;
  if (count <= availableSlots) {
    offsets = [];
    for (let i = 1; i <= count; i++) {
      let offset = Math.round((totalDays * i) / count);
      if (offsets.length && offset <= offsets[offsets.length - 1]) offset = offsets[offsets.length - 1] + 1;
      offsets.push(Math.min(offset, totalDays));
    }
    // Clamping to totalDays can bunch the tail up against the end — walk backward and
    // spread those out too, so every offset stays distinct.
    for (let i = offsets.length - 2; i >= 0; i--) {
      if (offsets[i] >= offsets[i + 1]) offsets[i] = offsets[i + 1] - 1;
    }
  } else {
    // Not enough distinct days — pack multiple items onto the same days, evenly, but
    // capped at totalDays so nothing ever lands after endISO.
    offsets = Array.from({ length: count }, (_, i) => Math.min(totalDays, Math.floor((i * availableSlots) / count)));
  }
  return offsets.map((o) => toISO(addDays(start, o)));
};
// Like distributeDates — starts from the same even spread across the whole window — but
// then nudges any picked day that already has more on it than some unused day in the
// window toward that quieter day. "More on it" counts both tasks AND calendar events —
// a day full of classes/practice/appointments is just as booked as a day full of tasks,
// so both count toward the same load. On an empty calendar this is identical to
// distributeDates (evenly spread, not clumped at the start); the more the calendar
// already has booked, the more it pulls new items away from your busier days.
// maxDays: optional cap on how many distinct calendar days to use ("pick days" mode) —
// this is a COUNT, not a choice of which weekdays. It picks the maxDays quietest/freest
// days anywhere in the window (ties broken toward the earlier date) and spreads/packs the
// steps across just those, so "pick days" reads as "I only have N days free for this,"
// with this figuring out which N — not "only ever on Mondays." Omitted, 0, or >= the
// window size all fall back to using every day in the window ("every day" mode — also the
// original, pre-existing behavior when this param is unused).
// weights: optional, one positive number per item (same length as count) — how big a
// share of the window that item's own due date should land proportionally further out
// by, instead of every item claiming an equal slice. A goal action that genuinely needs
// several days (see goal_actions.days_needed) gets proportionally more runway before its
// due date than a one-day action, so the two don't both land squeezed into the same
// couple of days. Omitted (every other caller) is identical to every item weighing 1 —
// the exact original even spread.
// blockedDates: optional Set of ISO date strings to never land on at all (e.g. the day
// before an exam — someone's actually studying that day, not free for a project step
// just because the calendar happens to look light). Stronger than ordinary load-based
// avoidance below: those days are excluded from the candidate pool outright, not just
// deprioritized. Falls back to not blocking if every day in the window would otherwise
// get excluded, rather than failing to schedule anything at all.
export const distributeDatesByLoad = (startISO, endISO, count, existingTasks, existingEvents, maxDays, weights, blockedDates) => {
  if (count <= 0) return [];
  const start = new Date(startISO + "T00:00:00");
  const end = new Date(endISO + "T00:00:00");
  const totalDays = Math.max(0, Math.round((end - start) / 86400000));

  // Load is minutes, not a raw item count — a day with one 90-minute task is busier than
  // a day with three 10-minute ones, and counting items alone missed that entirely. Falls
  // back to the same "quick thing"/default-event-length assumptions used elsewhere
  // (Dashboard's untimedNeededMin, event rows without their own duration) for anything
  // that doesn't carry its own estimate.
  const loadByDate = {};
  (existingTasks || []).forEach((t) => {
    if (!t.date) return;
    loadByDate[t.date] = (loadByDate[t.date] || 0) + (t.duration ?? 30);
  });
  (existingEvents || []).forEach((e) => {
    if (!e.date) return;
    loadByDate[e.date] = (loadByDate[e.date] || 0) + (e.duration ?? 60);
  });
  const loadOf = (offset) => loadByDate[toISO(addDays(start, offset))] || 0;

  let pool = [];
  for (let o = 0; o <= totalDays; o++) pool.push(o);
  if (blockedDates && blockedDates.size > 0) {
    const open = pool.filter((o) => !blockedDates.has(toISO(addDays(start, o))));
    if (open.length > 0) pool = open;
  }
  // Everything eligible before maxDays trims it down to a requested day-count — kept
  // around so a batch bigger than that requested count (count > maxDays) can still fall
  // back to one day each instead of doubling up on the trimmed pool while a genuinely
  // open day elsewhere in the window sits unused (see below).
  const untrimmedPool = pool;
  if (maxDays && maxDays > 0 && maxDays < pool.length) {
    pool = pool
      .slice()
      .sort((a, b) => loadOf(a) - loadOf(b) || a - b)
      .slice(0, maxDays)
      .sort((a, b) => a - b);
  }
  // "Pick days" is a target, not a hard ceiling — honoring it exactly would otherwise
  // force two steps onto the same day the moment there are more steps than the chosen
  // day count, even when the wider window still has an untouched day free for the
  // overflow. Widening back out to every eligible day only kicks in when it actually
  // avoids a double-booking (count still fits); doubling up for real (more steps than
  // days exist in the whole window, not just the trimmed pick) is unaffected below.
  if (pool.length < untrimmedPool.length && count > pool.length && count <= untrimmedPool.length) {
    pool = untrimmedPool;
  }
  const availableSlots = pool.length;
  // Normalized once — null when unused (or malformed) so every bit of math below reduces
  // to exactly its original, unweighted form.
  const w = weights && weights.length === count ? weights.map((x) => (x > 0 ? x : 1)) : null;
  const totalWeight = w ? w.reduce((s, x) => s + x, 0) : count;

  if (count > availableSlots) {
    // Not enough distinct eligible days — pack multiple items onto the same days, evenly
    // (by weight, if given), but never past endISO or off the chosen days (load-balancing
    // doesn't apply here since every eligible day in the window is going to get used
    // regardless).
    let cumBefore = 0;
    return Array.from({ length: count }, (_, i) => {
      const idx = Math.min(pool.length - 1, Math.floor((cumBefore * availableSlots) / totalWeight));
      cumBefore += w ? w[i] : 1;
      return toISO(addDays(start, pool[idx]));
    });
  }

  let idxs = [];
  let cum = 0;
  for (let i = 0; i < count; i++) {
    cum += w ? w[i] : 1;
    let idx = Math.round(((availableSlots - 1) * cum) / totalWeight);
    if (idxs.length && idx <= idxs[idxs.length - 1]) idx = idxs[idxs.length - 1] + 1;
    idxs.push(Math.min(idx, availableSlots - 1));
  }
  for (let i = idxs.length - 2; i >= 0; i--) {
    if (idxs[i] >= idxs[i + 1]) idxs[i] = idxs[i + 1] - 1;
  }
  let offsets = idxs.map((idx) => pool[idx]);

  const chosen = new Set(offsets);
  let guard = 0;
  while (guard++ < count * availableSlots) {
    let busiestIdx = -1, busiestLoad = -1;
    offsets.forEach((o, idx) => {
      const l = loadOf(o);
      if (l > busiestLoad) { busiestLoad = l; busiestIdx = idx; }
    });
    if (busiestLoad <= 0) break; // nothing left worth moving off of

    // Among unused eligible days that are a strict improvement, prefer the one nearest to
    // the busy day it's replacing — keeps the spread intact instead of dragging everything
    // toward whichever quiet day happens to be earliest in the window. Constrained to stay
    // strictly between this item's neighbors (previous/next offset) — without this, a swap
    // could leapfrog a neighbor's day, and the final ascending sort below would then hand
    // THAT neighbor's date to this item instead (and vice versa), silently scrambling which
    // item actually lands on which date even though the set of dates itself stayed in order.
    const lowerBound = busiestIdx > 0 ? offsets[busiestIdx - 1] : -Infinity;
    const upperBound = busiestIdx < offsets.length - 1 ? offsets[busiestIdx + 1] : Infinity;
    let bestOffset = -1, bestLoad = Infinity, bestDist = Infinity;
    for (const o of pool) {
      if (chosen.has(o) || o <= lowerBound || o >= upperBound) continue;
      const l = loadOf(o);
      if (l >= busiestLoad) continue;
      const dist = Math.abs(o - offsets[busiestIdx]);
      if (l < bestLoad || (l === bestLoad && dist < bestDist)) { bestLoad = l; bestDist = dist; bestOffset = o; }
    }
    if (bestOffset === -1) break; // no improving day left anywhere that keeps order intact
    chosen.delete(offsets[busiestIdx]);
    chosen.add(bestOffset);
    offsets[busiestIdx] = bestOffset;
  }

  // The loop above only ever moves something OFF a day that's busier than somewhere else
  // — a day that's already quiet (load 0) never gets a second look, so on a wide-open
  // calendar every item just sat wherever the even baseline spread first put it, which
  // skews toward the END of the window (e.g. a single item's baseline IS the very last
  // day). Finish with one pass pulling each item as early as it can go without landing on
  // a day genuinely worse than the one it's already on, or passing the item before it —
  // get it done sooner rather than later whenever an equally (or more) open day is free.
  const poolSet = new Set(pool);
  for (let i = 0; i < offsets.length; i++) {
    const lowerBound = i > 0 ? offsets[i - 1] : -1;
    const ownLoad = loadOf(offsets[i]);
    let bestOffset = offsets[i];
    let bestLoad = Infinity;
    for (let o = lowerBound + 1; o < offsets[i]; o++) {
      if (chosen.has(o) || !poolSet.has(o)) continue;
      const l = loadOf(o);
      if (l <= ownLoad && l < bestLoad) { bestLoad = l; bestOffset = o; }
    }
    if (bestOffset !== offsets[i]) {
      chosen.delete(offsets[i]);
      chosen.add(bestOffset);
      offsets[i] = bestOffset;
    }
  }

  // Order is preserved by construction now (neither loop above ever lets a swap cross a
  // neighbor), so this sort is a no-op in practice — kept only as a defensive guarantee.
  return offsets.slice().sort((a, b) => a - b).map((o) => toISO(addDays(start, o)));
};
// Same load accounting as distributeDatesByLoad, but for placing a single new item
// within a bounded window instead of spreading a whole batch — e.g. manually adding one
// more step to an already-existing breakdown. Picks the day with the least already on
// it anywhere in [startISO, endISO], ties broken toward the earlier date, so one-off
// adds keep pulling toward balance the same way a full breakdown's initial spread does,
// instead of mechanically landing on a fixed day (like "right after the last one")
// regardless of how loaded that day already is.
// A blocked day is only used when the whole range is blocked.
export const lightestDateInRange = (startISO, endISO, existingTasks, existingEvents, blockedDates) => {
  const start = new Date(startISO + "T00:00:00");
  const end = new Date(endISO + "T00:00:00");
  const totalDays = Math.max(0, Math.round((end - start) / 86400000));
  const loadByDate = {};
  (existingTasks || []).forEach((t) => {
    if (t.date) loadByDate[t.date] = (loadByDate[t.date] || 0) + (t.duration ?? 30);
  });
  (existingEvents || []).forEach((e) => {
    if (e.date) loadByDate[e.date] = (loadByDate[e.date] || 0) + (e.duration ?? 60);
  });
  let best = startISO;
  let bestLoad = Infinity;
  for (let o = 0; o <= totalDays; o++) {
    const iso = toISO(addDays(start, o));
    if (blockedDates?.has(iso)) continue;
    const l = loadByDate[iso] || 0;
    if (l < bestLoad) { bestLoad = l; best = iso; }
  }
  return best;
};
// How long each of a breakdown's sessions should run — same "load" accounting as
// distributeDatesByLoad above (minutes, counting both tasks and events, falling back to
// the same default-length assumptions for anything with no estimate of its own), but
// applied to LENGTH instead of to WHICH dates get picked. A day that's already loaded up
// gets a shorter session on it; a quiet day gets a longer one — a flat default means
// "study for 30 minutes" every single night regardless of whether that night is wide open
// or already packed with practice and three other things, which is the thing this fixes.
// Scales relative to the OTHER sessions in this same breakdown (not the whole calendar's
// average), so a generally-busy week still gets a sensible spread rather than every
// session bottoming out at the floor.
// baseMinutes can be a single flat number (every date starts from the same estimate) OR
// an array the same length as `dates` (each date starts from its OWN estimate — e.g. an
// AI-generated step's own per-step minutes, see generate-assignment-plan/generate-task-
// plan) — the load adjustment below applies the same way either way, just on top of
// whichever starting point that date actually has.
export const sessionMinutesByLoad = (dates, existingTasks, existingEvents, baseMinutes, { min = 15, max = 90 } = {}) => {
  if (!dates || dates.length === 0) return [];
  const loadByDate = {};
  (existingTasks || []).forEach((t) => {
    if (!t.date || t.done) return;
    loadByDate[t.date] = (loadByDate[t.date] || 0) + (t.duration ?? 30);
  });
  (existingEvents || []).forEach((e) => {
    if (!e.date) return;
    loadByDate[e.date] = (loadByDate[e.date] || 0) + (e.duration ?? 60);
  });
  const loads = dates.map((d) => loadByDate[d] || 0);
  const avgLoad = loads.reduce((sum, l) => sum + l, 0) / loads.length;
  const baseFor = (i) => (Array.isArray(baseMinutes) ? baseMinutes[i] ?? baseMinutes[0] : baseMinutes);
  // Half the gap between this day's load and the breakdown's own average, added onto (or
  // subtracted from) the base length — a day well below average gets meaningfully longer,
  // a day well above it gets meaningfully shorter, clamped to a sane floor/ceiling either way.
  return loads.map((load, i) => {
    const scaled = baseFor(i) + (avgLoad - load) * 0.5;
    return Math.round(Math.min(max, Math.max(min, scaled)) / 5) * 5;
  });
};
// Collapses a {title, date}[] list down to at most one entry per date — used after
// distributing a breakdown's steps, so if two ever land on the same day (e.g. more
// steps than available days) they show up as one task covering both instead of two
// separate rows on the same date. Identical titles on the same day collapse to one.
// The task keeps a short, clean title — just the first step — and any additional steps
// that landed on the same day go into `notes` instead of getting crammed into the title.
// Every day of a multi-day breakdown gets the SAME title — the overarching thing
// (fallbackTitle: the assignment name, "Study: <test>", whatever the plain task itself
// is called) — never each day's own AI-generated step name. That's on purpose: a pile of
// differently-worded rows for the same assignment reads as a pile of unrelated tasks,
// not as one thing you're chipping away at. Whatever WAS distinguishing about a given
// day (the actual AI-generated step description) goes into notes instead, so it isn't
// lost — just no longer competing for the title. If a day's own title already IS the
// fallback (a plain day-by-day schedule with no AI-generated step names to begin with —
// see the non-AI callers of this function), there's nothing distinct to note, so notes
// stays empty rather than pointlessly repeating the title back at itself. Multiple
// distinct step names landing on the same single day (more steps than free days) still
// join together into that one day's notes, same as before.
export const groupItemsByDate = (items, fallbackTitle) => {
  const map = new Map();
  for (const it of items) {
    if (!map.has(it.date)) map.set(it.date, []);
    const titles = map.get(it.date);
    if (!titles.includes(it.title)) titles.push(it.title);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, titles]) => {
      const distinct = fallbackTitle ? titles.filter((t) => t !== fallbackTitle) : [];
      return {
        date,
        title: fallbackTitle || titles[0],
        notes: distinct.length > 0 ? distinct.join(", ") : null,
      };
    });
};
// Two blocks scheduled at overlapping times used to just stack directly on top of each
// other (same full column width, last one rendered winning visually/clickably) — this
// assigns each one a column and a column count within its overlap cluster instead, so
// CalBlock can render them side by side. Standard greedy interval-column assignment: walk
// items in start order, give each the leftmost column whose last item has already ended,
// and once a run of overlapping items closes out, every item in it shares that run's
// total column count (so a block that's only briefly double-booked doesn't stay
// permanently narrowed next to something it no longer overlaps).
export const layoutOverlaps = (items) => {
  const sorted = items
    .map((it, i) => ({ ...it, _i: i, _end: it.start + (it.duration || 60) / 60 }))
    .sort((a, b) => a.start - b.start || a._end - b._end);
  const result = [];
  let cluster = [];
  let clusterEnd = -Infinity;
  const flushCluster = () => {
    if (cluster.length === 0) return;
    const columnEnds = [];
    cluster.forEach((it) => {
      let col = columnEnds.findIndex((end) => end <= it.start);
      if (col === -1) col = columnEnds.length;
      columnEnds[col] = it._end;
      it._col = col;
    });
    const cols = columnEnds.length;
    cluster.forEach((it) => result.push({ ...it, col: it._col, cols }));
    cluster = [];
  };
  sorted.forEach((it) => {
    if (cluster.length > 0 && it.start >= clusterEnd) flushCluster();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it._end);
  });
  flushCluster();
  return result.sort((a, b) => a._i - b._i);
};
export const monthMatrix = (monthDate) => {
  const first = startOfMonth(monthDate);
  const startOffset = (first.getDay() + 6) % 7; // Monday = 0
  const gridStart = addDays(first, -startOffset);
  return Array.from({ length: 42 }, (_, i) => {
    const d = addDays(gridStart, i);
    return { date: d, inMonth: d.getMonth() === monthDate.getMonth() };
  });
};
