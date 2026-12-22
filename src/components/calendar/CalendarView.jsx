import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Ban, ChevronLeft, ChevronRight } from "lucide-react";
import { BORDER, CARD, FIELD_TINT, MUTED, PRIMARY, PRIMARY_ON_FILL, ROW_H, serifFont } from "../../lib/constants";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { useDragReschedule } from "../../hooks/useDragReschedule";
import { useDragResize } from "../../hooks/useDragResize";
import { useLongPress } from "../../hooks/useLongPress";
import { addDays, dayLabel, dateLabel, decimalToTimeLabel, layoutOverlaps, monthLabel, hourLabel, startOfWeek, toISO } from "../../lib/dateHelpers";
import CalBlock from "./CalBlock";
import StripRow from "./StripRow";
import { ghostBtn } from "../../lib/styles";

// One day header cell — its own component (not inlined in the days.map below) purely so
// useLongPress, a hook, can be called once per cell instead of once per render of the
// whole week row.
function DayHeaderCell({ iso, isDay, isToday, isBlocked, onZoom, onToggleBlocked }) {
  const longPress = useLongPress(() => onToggleBlocked(iso));
  return (
    <div
      {...longPress}
      onClick={isDay ? undefined : () => onZoom(iso)}
      title={isDay ? (isBlocked ? "Blocked — hold to unblock" : "Hold to block this day") : isBlocked ? "Blocked — hold to unblock, tap to zoom in" : "Hold to block this day, tap to zoom in"}
      style={{ position: "relative", padding: "12px 6px", textAlign: "center", borderLeft: "1px solid #E8EBEF", cursor: isDay ? "default" : "pointer", touchAction: "none", background: isBlocked ? "#F4EDED" : undefined }}
    >
      {/* An explicit click target for the same toggle the hold-gesture above already
          does — holding works fine once you know it's there, but a mouse/trackpad user
          has no reason to expect that from looking at this cell. This is the actual
          "mark this day off-limits" button a desktop user goes looking for. */}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onToggleBlocked(iso); }}
        title={isBlocked ? "Unblock this day" : "Block this day — no tasks will schedule onto it"}
        aria-label={isBlocked ? "Unblock this day" : "Block this day"}
        style={{
          position: "absolute", top: 2, right: 2, width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center",
          border: "none", borderRadius: "50%", background: isBlocked ? "#A3544C" : "transparent", color: isBlocked ? "#FFFFFF" : "#C3CBD4",
          cursor: "pointer", padding: 0,
        }}
      >
        <Ban size={12} strokeWidth={2.2} />
      </button>
      <div style={{ fontSize: 11, color: "#9CA3AF", fontWeight: 600, letterSpacing: 0.6 }}>{dayLabel(new Date(iso + "T00:00:00")).toUpperCase()}</div>
      <div style={{
        fontFamily: "'DM Sans', sans-serif", fontSize: 15, fontWeight: 600, marginTop: 3, width: 32, height: 32, lineHeight: "32px",
        borderRadius: "50%", margin: "3px auto 0",
        background: isToday ? PRIMARY : "transparent", color: isToday ? PRIMARY_ON_FILL : "#000000",
      }}>{dateLabel(new Date(iso + "T00:00:00"))}</div>
      {isBlocked && <div style={{ fontSize: 9, color: "#A3544C", fontWeight: 600, marginTop: 2 }}>Blocked</div>}
    </div>
  );
}

export default function CalendarView({ days, weekStart, setWeekStart, dayView, onSetDayView, onEnterMonth, events, dueChips, tasks, onCellClick, onChipClick, onRescheduleTask, onRescheduleEvent, onResizeEvent, onEditEvent, onOpenTaskDetail, onSetTaskDone, educationCategory, blockedDates, onToggleBlockedDay }) {
  const CATEGORY_COLORS = useCategoryColors();
  const eduCol = CATEGORY_COLORS[educationCategory] || CATEGORY_COLORS.Personal;
  const onDropItem = (kind, id, iso, hour) => (kind === "event" ? onRescheduleEvent(id, iso, hour) : onRescheduleTask(id, iso, hour ?? null));
  // Pointer-based drag-to-reschedule (see the hook's own comment) — replaces native
  // HTML5 drag/drop, which never fired from a touch gesture.
  const { drag, beginPress, guardClick } = useDragReschedule(onDropItem);
  // Same pointer-event approach, for stretching an event's bottom edge to change its
  // duration directly on the grid instead of only through the edit modal's start/end
  // time fields.
  const { resize, beginResize } = useDragResize((id, minutes) => onResizeEvent(id, minutes));
  const todayISO = toISO(new Date());
  const blockedSet = new Set(blockedDates || []);
  const now = new Date();
  const nowDecimal = now.getHours() + now.getMinutes() / 60;
  const scrollRef = useRef(null);
  useEffect(() => {
    // A little above "now" instead of pinned right at the top edge — leaves the last
    // hour or so of context visible above the current-time line instead of it sitting
    // flush against the grid's edge.
    if (scrollRef.current) scrollRef.current.scrollTop = Math.max(0, (nowDecimal - 1.5) * ROW_H);
    // Intentionally once on mount only — this is the initial scroll position, not
    // something that should yank the view back to "now" every time the clock ticks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The hour grid below scrolls vertically (24 hours is always taller than the visible
  // area), so its own scrollbar eats into its content width — shrinking its day columns
  // by the scrollbar's own width. The day-name header and the "All day"/"Due" strips
  // above it never scroll, so without this their day columns stay the original, slightly
  // wider size, and every vertical line between them and the grid below reads as
  // misaligned by a few pixels. Matching that same width back as right padding on the
  // non-scrolling rows (see the header below and StripRow's own scrollbarWidth prop)
  // keeps every row computing its day columns against the same effective width.
  const [scrollbarWidth, setScrollbarWidth] = useState(0);
  useLayoutEffect(() => {
    const measure = () => {
      if (scrollRef.current) setScrollbarWidth(scrollRef.current.offsetWidth - scrollRef.current.clientWidth);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [days]);

  // Calendar shows deadlines, not day-to-day to-dos: a plain task's own due date, a
  // "break it down" group's overall due date, Education due dates (homework,
  // assignments, tests), and goal deadlines/milestones — every kind of "this is due"
  // chip dueChips builds (see App.jsx), not just the school/goal ones. A goal action
  // (the small day-to-day step under a milestone) and Education work sessions ("Work
  // on: X"/"Study: X") still don't render here — those are day-to-day to-dos, not
  // deadlines, and live on the Tasks/Education/Dashboard pages instead.
  const isDueKind = (chip) => chip.kind === "edu" || chip.kind === "goal-deadline" || chip.kind === "goal-milestone" || chip.kind === "task" || chip.kind === "task-group-due";
  const chipStyle = (chip) => {
    // Solid, not a pale category-tint wash — same treatment "Due" chips below already
    // use, so an all-day event reads as a deliberate colored chip instead of a faint tint.
    if (chip.kind === "event") {
      const c = CATEGORY_COLORS[chip.category] || CATEGORY_COLORS.Personal;
      return { bg: c.border, border: c.border, text: "#fff" };
    }
    if (isDueKind(chip)) {
      const c = chip.kind === "edu" ? eduCol : (CATEGORY_COLORS[chip.category] || CATEGORY_COLORS.Personal);
      return { bg: c.border, border: c.border, text: "#fff" };
    }
    // Fallback for anything neither an event nor a deadline — colored outline only.
    const c = CATEGORY_COLORS[chip.category] || CATEGORY_COLORS.Personal;
    return { ...c, bg: CARD };
  };
  // No "Due: " prefix — the strip's own row label ("Due"/"All day") already says that;
  // repeating it on every chip just eats into the space for the actual subject/title
  // ("calc quiz", "bio test") that's the useful part to read at a glance.
  const chipLabel = (chip) => chip.title;
  // Assessments sit in "All day" instead — a test is the whole day it happens, not a
  // step you work through. A due chip with a specific time (an Education deadline) gets
  // the same treatment a timed event already gets — it moves into the hourly grid at
  // that time instead of sitting in a flat, dateless-looking strip row.
  // Goal actions (the small day-to-day steps under a milestone) deliberately don't
  // render on Calendar at all — same "deadlines, not day-to-day to-dos" narrowing as
  // plain tasks above. They still show on Tasks and Dashboard.
  const dueChipsOnly = dueChips.filter((c) => c.start == null && (c.kind === "goal-deadline" || c.kind === "goal-milestone" || c.kind === "task" || c.kind === "task-group-due" || (c.kind === "edu" && c.type !== "Assessment")));
  const assessmentChips = dueChips.filter((c) => c.kind === "edu" && c.type === "Assessment" && c.start == null);
  const allDayEventChips = [
    ...events.filter((e) => e.start == null).map((e) => ({ id: e.id, kind: "event", title: e.title, date: e.date, done: false, category: e.category })),
    ...assessmentChips,
  ];
  const timedDueChips = dueChips.filter((c) => c.start != null && (c.kind === "edu" || c.kind === "task-group-due" || c.kind === "goal-deadline" || c.kind === "goal-milestone"));

  const isDay = !!dayView;
  const goPrev = () => (isDay ? onSetDayView(toISO(addDays(days[0], -1))) : setWeekStart(addDays(weekStart, -7)));
  const goNext = () => (isDay ? onSetDayView(toISO(addDays(days[0], 1))) : setWeekStart(addDays(weekStart, 7)));
  const goToday = () => (isDay ? onSetDayView(todayISO) : setWeekStart(startOfWeek(new Date())));
  // A real segmented control — one gray track, the active segment a plain white pill
  // sitting on it — instead of three separately bordered buttons that only changed
  // border color when active. White, not a dark fill: this sits right next to other
  // controls on the page, and a solid black segment here was one black shape too many.
  const segmentBtnStyle = (active) => ({
    border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12.5, fontWeight: active ? 600 : 500,
    background: active ? "#fff" : "transparent", color: active ? "#1A1A2E" : MUTED,
    boxShadow: active ? "0 1px 3px rgba(26,26,46,0.12)" : "none",
  });
  const iconNavBtnStyle = { ...ghostBtn, width: 36, height: 36, minHeight: 0, padding: 0, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: "50%" };

  return (
    <div style={{ height: "100%", minHeight: 0, display: "flex", flexDirection: "column" }}>
      {/* Follows the pointer 1:1 while dragging a chip/task to reschedule it — pointer-
          events:none so it never blocks the elementFromPoint hit-testing that figures out
          what's underneath it (see useDragReschedule). */}
      {drag && (
        <div
          style={{
            position: "fixed", left: drag.x, top: drag.y, transform: "translate(-50%, -130%)", zIndex: 300, pointerEvents: "none",
            background: PRIMARY, color: PRIMARY_ON_FILL, fontSize: 12, fontWeight: 600, padding: "6px 11px", borderRadius: 8,
            boxShadow: "0 8px 20px rgba(0,0,0,0.25)", whiteSpace: "nowrap", maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis",
          }}
        >
          {drag.title}
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, flexShrink: 0, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontFamily: serifFont, fontSize: 22, fontWeight: 500, letterSpacing: -0.2 }}>{monthLabel(days[0])}</div>
        <div data-tour="calendar-nav" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 2, background: FIELD_TINT, borderRadius: 12, padding: 3 }}>
            <button onClick={() => onSetDayView(null)} className="btn-ghost" style={segmentBtnStyle(!isDay)}>Week</button>
            <button onClick={() => onSetDayView(dayView || todayISO)} className="btn-ghost" style={segmentBtnStyle(isDay)}>Day</button>
            <button onClick={onEnterMonth} className="btn-ghost" style={segmentBtnStyle(false)}>Month</button>
          </div>
          <button onClick={goToday} className="btn-ghost" style={ghostBtn}>Today</button>
          <button onClick={goPrev} className="btn-ghost" style={iconNavBtnStyle} title="Previous" aria-label="Previous">
            <ChevronLeft size={16} strokeWidth={2.2} />
          </button>
          <button onClick={goNext} className="btn-ghost" style={iconNavBtnStyle} title="Next" aria-label="Next">
            <ChevronRight size={16} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {/* No card chrome here on purpose — this IS the page, not a tile sitting on it.
          A border/shadow/rounded-corner wrapper around the one thing a whole screen is
          for just reads as a smaller rectangle floating inside a bigger one. */}
      <div style={{ overflow: "hidden", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", borderTop: `1px solid ${BORDER}` }}>
        {/* Day view keeps a horizontal-scroll floor so its single column stays readable
            on a narrow phone. Week view deliberately has none — all 7 days need to stay
            visible together rather than sliding off to the side, so its columns just
            compress with the viewport (minmax(0, 1fr) below lets them shrink instead of
            forcing a scroll). */}
        <div style={{ overflowX: isDay ? "auto" : "hidden", overflowY: "hidden", WebkitOverflowScrolling: "touch", flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ minWidth: isDay ? 320 : 0, flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
            <div style={{ display: "grid", gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))`, borderBottom: "1px solid #EDF0F3", flexShrink: 0, paddingRight: scrollbarWidth }}>
              <div />
              {days.map((d) => {
                const iso = toISO(d);
                return (
                  <DayHeaderCell
                    key={iso}
                    iso={iso}
                    isDay={isDay}
                    isToday={iso === todayISO}
                    isBlocked={blockedSet.has(iso)}
                    onZoom={onSetDayView}
                    onToggleBlocked={onToggleBlockedDay}
                  />
                );
              })}
            </div>

            <div data-tour="calendar-allday" style={{ flexShrink: 0 }}>
              <StripRow
                label="All day"
                days={days}
                chips={allDayEventChips}
                chipStyle={chipStyle}
                chipLabel={chipLabel}
                onChipClick={(chip) => (chip.kind === "edu" ? onChipClick(chip) : onEditEvent({ id: chip.id, title: chip.title, date: chip.date, start: null, duration: null, category: chip.category }))}
                onAddClick={(iso) => onCellClick(iso, null)}
                onDropItem={onDropItem}
                beginPress={beginPress}
                guardClick={guardClick}
                drag={drag}
                rollOverdueToToday
                scrollbarWidth={scrollbarWidth}
              />
            </div>
            {/* One row instead of two separate "Due"/"Tasks" strips — fewer rows to scan.
                The chip styling itself (filled vs. outline, per chipStyle) already carries
                the deadline-vs-work distinction, so splitting them into separate rows was
                mostly redundant with that. */}
            <div data-tour="calendar-tasksrow" style={{ flexShrink: 0 }}>
              <StripRow label="Due" days={days} chips={dueChipsOnly} chipStyle={chipStyle} chipLabel={chipLabel} onChipClick={onChipClick} onDropItem={onDropItem} beginPress={beginPress} guardClick={guardClick} drag={drag} rollOverdueToToday emphasis scrollbarWidth={scrollbarWidth} />
            </div>

            <div ref={scrollRef} data-tour="calendar-grid" style={{ display: "grid", gridTemplateColumns: `56px 1fr`, flex: 1, minHeight: 0, overflowY: "auto" }}>
              <div style={{ position: "relative", height: 24 * ROW_H }}>
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} style={{ position: "absolute", top: h * ROW_H - 6, right: 8, fontSize: 10.5, color: "#B4BCC5" }}>
                    {h === 0 ? "" : hourLabel(h)}
                  </div>
                ))}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, position: "relative" }}>
                {days.map((d) => {
                  const iso = toISO(d);
                  const isBlocked = blockedSet.has(iso);
                  return (
                    <div key={iso} style={{ position: "relative", borderLeft: "1px solid #E8EBEF", height: 24 * ROW_H, background: isBlocked ? "rgba(163,84,76,0.045)" : undefined }}>
                      {Array.from({ length: 24 }, (_, h) => (
                        <div
                          key={h}
                          data-drop-iso={iso}
                          data-drop-hour={h}
                          onClick={() => onCellClick(iso, h)}
                          style={{
                            position: "absolute", top: h * ROW_H, left: 0, right: 0, height: ROW_H, borderTop: "1px solid #E8EBEF", cursor: "pointer",
                            background: drag && drag.overIso === iso && drag.overHour === h ? "#EEF1FB" : undefined,
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = "#FAFBFC")}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                        />
                      ))}
                      {/* Everything timed on this day — events, due-chips, and any task
                          you've actually given a specific start time — gets laid out
                          together so two things scheduled at overlapping times land side
                          by side instead of stacking on top of each other. A timed task
                          is the one exception to "Calendar shows deadlines, not day-to-day
                          to-dos" above: giving it a specific slot makes it event-like
                          enough that it belongs here too, same as it already shows up at
                          that time on Dashboard's own timeline — an UNtimed task still
                          doesn't appear here at all. */}
                      {layoutOverlaps([
                        ...events.filter((e) => e.date === iso && e.start != null).map((e) => ({ kind: "event", start: e.start, duration: e.duration, data: e })),
                        ...timedDueChips.filter((c) => c.date === iso).map((c) => ({ kind: "chip", start: c.start, duration: 30, data: c })),
                        ...(tasks || []).filter((t) => t.date === iso && t.start != null && !t.done).map((t) => ({ kind: "task", start: t.start, duration: t.duration, data: t })),
                      ]).map((block) => {
                        if (block.kind === "event") {
                          return (
                            <CalBlock
                              key={block.data.id}
                              item={block.data}
                              color={CATEGORY_COLORS[block.data.category] || CATEGORY_COLORS.Personal}
                              onEditEvent={onEditEvent}
                              col={block.col} cols={block.cols}
                              draggable
                              dragKind="event"
                              beginPress={beginPress}
                              guardClick={guardClick}
                              beginResize={beginResize}
                              resizeHeight={resize && resize.id === block.data.id ? resize.height : undefined}
                            />
                          );
                        }
                        if (block.kind === "task") {
                          return (
                            <CalBlock
                              key={`task-${block.data.id}`}
                              item={block.data}
                              color={CATEGORY_COLORS[block.data.category] || CATEGORY_COLORS.Personal}
                              isTask
                              done={block.data.done}
                              onOpenDetail={() => onOpenTaskDetail(block.data.id)}
                              onToggleDone={() => onSetTaskDone(block.data.id, true)}
                              col={block.col} cols={block.cols}
                              draggable
                              dragKind="task"
                              beginPress={beginPress}
                              guardClick={guardClick}
                            />
                          );
                        }
                        return (
                          <CalBlock
                            key={block.data.kind + block.data.id}
                            item={{ ...block.data, title: `${chipLabel(block.data)} · ${decimalToTimeLabel(block.data.start)}`, duration: 30 }}
                            color={chipStyle(block.data)}
                            onEditEvent={() => onChipClick(block.data)}
                            col={block.col} cols={block.cols}
                          />
                        );
                      })}
                      {iso === todayISO && (
                        <div style={{ position: "absolute", top: nowDecimal * ROW_H, left: 0, right: 0, height: 0, zIndex: 5, pointerEvents: "none" }}>
                          <div style={{ position: "absolute", left: -4, top: -4, width: 8, height: 8, borderRadius: "50%", background: "#C0685E" }} />
                          <div style={{ height: 1.5, background: "#C0685E" }} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div style={{ fontSize: 11.5, color: "#93A0AD", marginTop: 4, flexShrink: 0 }}>
        Click the ⊘ icon on a day's name at the top to block it off (or unblock it).
      </div>
    </div>
  );
}
