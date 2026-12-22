import { Ban } from "lucide-react";
import { BORDER, serifFont } from "../../lib/constants";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { useLongPress } from "../../hooks/useLongPress";
import { addMonths, monthLabel, monthMatrix, toISO } from "../../lib/dateHelpers";
import { ghostBtn } from "../../lib/styles";

const DOTS_SHOWN = 4;

// One day cell — its own component purely so useLongPress, a hook, can be called once
// per cell instead of once per render of the whole month grid. A plain div standing in
// for the whole-cell button (role="button" below) rather than a real <button>, since it
// now needs to hold a second, real <button> of its own for the explicit block toggle —
// nesting a button inside a button isn't valid HTML.
function MonthDayCell({ iso, isToday, inMonth, dateNum, shown, extra, dotColor, dotLabel, isBlocked, onSelect, onToggleBlocked }) {
  const longPress = useLongPress(() => onToggleBlocked(iso));
  return (
    <div
      {...longPress}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(iso)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(iso); }}
      title={isBlocked ? "Blocked — hold to unblock, tap to zoom in" : "Hold to block this day, tap to zoom in"}
      style={{
        position: "relative", border: "1px solid #F4F6F8", background: isBlocked ? "#F4EDED" : "none", textAlign: "left", padding: "6px 6px",
        display: "flex", flexDirection: "column", gap: 3, cursor: "pointer", minWidth: 0, minHeight: 0, touchAction: "none",
      }}
    >
      {/* The explicit click target for the same toggle the hold-gesture already does —
          holding works once you know it's there, but there's no reason a mouse/trackpad
          user would expect that from looking at this cell. */}
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); onToggleBlocked(iso); }}
        title={isBlocked ? "Unblock this day" : "Block this day — no tasks will schedule onto it"}
        aria-label={isBlocked ? "Unblock this day" : "Block this day"}
        style={{
          position: "absolute", top: 2, right: 2, width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center",
          border: "none", borderRadius: "50%", background: isBlocked ? "#A3544C" : "transparent", color: isBlocked ? "#FFFFFF" : "#C3CBD4",
          cursor: "pointer", padding: 0, zIndex: 1,
        }}
      >
        <Ban size={11} strokeWidth={2.2} />
      </button>
      {/* Only the date number itself is muted for a leading/trailing day from
          another month — items on that day (events, due chips) stay at full
          opacity/color so they're never harder to read just for falling on one
          of these days. */}
      <div style={{
        fontSize: 12, fontWeight: 600, width: 22, height: 22, lineHeight: "22px", textAlign: "center", borderRadius: "50%",
        background: isToday ? "var(--primary, #7B6EF0)" : "transparent",
        color: isToday ? "#fff" : inMonth ? "#000000" : "#C4CAD2", flexShrink: 0,
      }}>{dateNum}</div>
      {isBlocked && <div style={{ fontSize: 8.5, color: "#A3544C", fontWeight: 600 }}>Blocked</div>}
      <div className="mv-pills" style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
        {shown.map((it, i) => (
          <div key={i} title={dotLabel(it)} style={{
            display: "flex", alignItems: "center", gap: 4,
            fontSize: 9.5, fontWeight: 600, color: "#1A1A2E",
            whiteSpace: "nowrap", overflow: "hidden", width: "100%",
          }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: dotColor(it).accent || dotColor(it).border, flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{dotLabel(it)}</span>
          </div>
        ))}
        {extra > 0 && <div style={{ fontSize: 9.5, color: "#B4BCC5", fontWeight: 600 }}>+{extra} more</div>}
      </div>
      <div className="mv-dots" style={{ display: "none", flexWrap: "wrap", gap: 3, minWidth: 0 }}>
        {shown.map((it, i) => (
          <div key={i} title={dotLabel(it)} style={{ width: 6, height: 6, borderRadius: "50%", background: dotColor(it).accent || dotColor(it).border, flexShrink: 0 }} />
        ))}
        {extra > 0 && <div style={{ fontSize: 8.5, color: "#B4BCC5", fontWeight: 600, lineHeight: "6px" }}>+{extra}</div>}
      </div>
    </div>
  );
}

// A zoomed-out month grid — deliberately light on detail. Only events and things that
// are actually due (goal deadlines/milestones, education items) show up as small dots;
// tasks and small actions are left off since at this zoom level they'd just be noise.
// Click a day to jump into Day view for it; hold one to block/unblock it.
export default function MonthView({ monthDate, setMonthDate, events, dueChips, onSelectDay, onExitMonth, educationCategory, blockedDates, onToggleBlockedDay }) {
  const CATEGORY_COLORS = useCategoryColors();
  const todayISO = toISO(new Date());
  const blockedSet = new Set(blockedDates || []);
  const cells = monthMatrix(monthDate);

  const dotColor = (item) => {
    if (item.kind === "event") return CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Personal;
    if (item.kind === "goal-deadline" || item.kind === "goal-milestone") return CATEGORY_COLORS[item.category] || CATEGORY_COLORS.Personal;
    if (item.kind === "edu") return CATEGORY_COLORS[educationCategory] || CATEGORY_COLORS.Personal;
    return CATEGORY_COLORS.Personal;
  };
  const dotLabel = (item) => {
    if (item.kind === "goal-deadline") return `Goal due: ${item.title}`;
    if (item.kind === "goal-milestone") return `Milestone: ${item.title}`;
    if (item.kind === "edu") return item.title;
    return item.title;
  };

  const itemsForDay = (iso) => {
    const dueOnly = dueChips.filter((c) => c.date === iso && c.kind !== "task" && c.kind !== "goal");
    const eventsOnly = events.filter((e) => e.date === iso).map((e) => ({ kind: "event", title: e.title, category: e.category }));
    return [...eventsOnly, ...dueOnly];
  };

  return (
    <div style={{ height: "100%", minHeight: 0, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10, flexShrink: 0, flexWrap: "wrap", gap: 8 }}>
        <div style={{ fontFamily: serifFont, fontSize: 22, fontWeight: 500, letterSpacing: -0.2 }}>{monthLabel(monthDate)}</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button onClick={onExitMonth} className="btn-ghost" style={ghostBtn}>Week</button>
          <button onClick={() => setMonthDate(new Date())} className="btn-ghost" style={ghostBtn}>Today</button>
          <button onClick={() => setMonthDate(addMonths(monthDate, -1))} className="btn-ghost" style={ghostBtn}>‹</button>
          <button onClick={() => setMonthDate(addMonths(monthDate, 1))} className="btn-ghost" style={ghostBtn}>›</button>
        </div>
      </div>

      {/* Below ~520px a 7-column grid leaves each day only ~45px wide — nowhere near
          enough to read a labeled pill, so the text-per-item rows below (.mv-pills)
          truncate to 1-2 illegible characters. Under that width, cells switch to plain
          small colored dots instead (.mv-dots) — no label, just enough to see something's
          there and what category, matching how a phone calendar app summarizes a busy
          day; tapping the day still opens the real, readable agenda. */}
      <style>{`
        .mv-dots { display: none; }
        @media (max-width: 520px) {
          .mv-pills { display: none !important; }
          .mv-dots { display: flex !important; }
        }
      `}</style>
      <div style={{ overflow: "hidden", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", borderTop: `1px solid ${BORDER}` }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", borderBottom: "1px solid #EDF0F3", flexShrink: 0 }}>
          {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map((d) => (
            <div key={d} style={{ padding: "8px 4px", textAlign: "center", fontSize: 10.5, color: "#9CA3AF", fontWeight: 600, letterSpacing: 0.6 }}>{d}</div>
          ))}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gridTemplateRows: "repeat(6, minmax(0, 1fr))", flex: 1, minHeight: 0 }}>
          {cells.map(({ date, inMonth }) => {
            const iso = toISO(date);
            const items = itemsForDay(iso);
            const shown = items.slice(0, DOTS_SHOWN);
            const extra = items.length - shown.length;
            return (
              <MonthDayCell
                key={iso}
                iso={iso}
                isToday={iso === todayISO}
                inMonth={inMonth}
                dateNum={date.getDate()}
                shown={shown}
                extra={extra}
                dotColor={dotColor}
                dotLabel={dotLabel}
                isBlocked={blockedSet.has(iso)}
                onSelect={onSelectDay}
                onToggleBlocked={onToggleBlockedDay}
              />
            );
          })}
        </div>
      </div>
      <div style={{ fontSize: 11.5, color: "#93A0AD", marginTop: 6, marginRight: 56, flexShrink: 0 }}>
        <span className="cal-hint-desktop">Click any day to zoom in, or its ⊘ icon to block/unblock it. Tasks aren't shown at this zoom level: switch to Day or Week to see them.</span>
        <span className="cal-hint-mobile">Tap any day to zoom in, or its ⊘ icon to block/unblock it. Tasks aren't shown at this zoom level.</span>
        <style>{`
          .cal-hint-mobile { display: none; }
          @media (max-width: 640px) {
            .cal-hint-desktop { display: none; }
            .cal-hint-mobile { display: inline; }
          }
        `}</style>
      </div>
    </div>
  );
}
