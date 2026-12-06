import { BORDER, INK, MUTED, PRIMARY_TINT, SURFACE, TONE } from "../../lib/constants";
import { chipBelongsOnDay, getLocalToday, toISO } from "../../lib/dateHelpers";

// rollOverdueToToday: an overdue, still-not-done goal/Education item stops showing on
// its original (past) date and shows on today instead, every day, until it's done — so
// it doesn't just sit invisible on a date you've scrolled away from. Plain tasks are
// excluded from this (alongside "event" chips, which were already excluded — a past
// event isn't "overdue," it just already happened, and events don't carry a real done
// state to check against): a task's own due date is real information ("this is what I
// meant to do that day"), so it stays there and shows again in Tasks' "From earlier"
// group instead of moving on the calendar — no special highlight either, same border a
// normal task chip gets, on the day it actually belongs to.
export default function StripRow({ label, days, chips, chipStyle, chipLabel, onChipClick, onDropItem, onAddClick, emphasis, rollOverdueToToday, beginPress, guardClick, drag, scrollbarWidth }) {
  const todayISO = getLocalToday();
  return (
    <div style={{
      display: "grid", gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))`,
      borderBottom: `${emphasis ? 1.5 : 1}px solid ${BORDER}`, minHeight: emphasis ? 54 : 28,
      background: emphasis ? SURFACE : "transparent",
      // Matches the scrollable hour grid's own scrollbar-shrunk width (see
      // CalendarView's scrollbarWidth) so this row's day columns line up with the grid
      // below instead of reading a few pixels wider.
      paddingRight: scrollbarWidth || 0,
    }}>
      <div style={{ fontSize: emphasis ? 12 : 10, color: emphasis ? INK : MUTED, padding: "8px 6px", textAlign: "right", fontWeight: 600 }}>{label}</div>
      {days.map((d) => {
        const iso = toISO(d);
        const dayChips = chips.filter((c) => chipBelongsOnDay(c, iso, todayISO, rollOverdueToToday));
        return (
          <div
            key={iso}
            data-drop-iso={onDropItem ? iso : undefined}
            onClick={onAddClick ? () => onAddClick(iso) : undefined}
            style={{
              borderLeft: `1px solid ${BORDER}`, padding: emphasis ? "5px" : "3px", display: "flex", flexDirection: "column", gap: emphasis ? 4 : 3,
              cursor: onAddClick ? "pointer" : undefined, minWidth: 0,
              background: drag && drag.overIso === iso && drag.overHour == null ? PRIMARY_TINT : undefined,
            }}
          >
            {dayChips.map((c) => {
              const col = chipStyle(c);
              const overdue = c.kind !== "event" && c.kind !== "task" && !c.done && c.date < todayISO;
              const content = <>{chipLabel(c)}</>;
              const draggable = onDropItem && (c.kind === "task" || c.kind === "event");
              // A done chip goes fully neutral gray instead of just fading its own
              // category color — a faded-but-still-saturated pill still reads as heavy
              // as an active one at a glance; plain gray + strikethrough reads as "over
              // and done with" immediately.
              const style = {
                fontSize: emphasis ? 11.5 : 10.5, textAlign: "left", padding: emphasis ? "4px 8px" : "2px 6px", borderRadius: 6,
                background: c.done ? SURFACE : col.bg,
                border: `${emphasis ? 1.5 : 1}px solid ${c.done ? BORDER : overdue ? TONE.carried.border : col.border}`,
                color: c.done ? MUTED : col.text,
                textDecoration: c.done ? "line-through" : "none", opacity: c.done ? 0.8 : 1, fontWeight: c.done ? 500 : 700,
                cursor: draggable ? "grab" : onChipClick ? "pointer" : "default",
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "block", width: "100%", maxWidth: "100%",
                touchAction: draggable ? "none" : undefined,
                userSelect: draggable ? "none" : undefined, WebkitUserSelect: draggable ? "none" : undefined,
              };
              const fullLabel = chipLabel(c);
              const tapAction = onChipClick ? (e) => { e.stopPropagation(); onChipClick(c); } : (e) => e.stopPropagation();
              const dragProps = draggable
                ? { onPointerDown: (e) => beginPress(e, { kind: c.kind, id: c.id, title: c.title }, () => tapAction(e)) }
                : {};
              return onChipClick ? (
                <button key={c.kind + c.id} title={fullLabel} onClick={draggable ? guardClick(tapAction) : tapAction} style={style} {...dragProps}>{content}</button>
              ) : (
                <div key={c.kind + c.id} title={fullLabel} onClick={draggable ? guardClick(tapAction) : tapAction} style={style} {...dragProps}>{content}</div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
