import { useState } from "react";
import { useCategoryColors, useCategoryKeys } from "../../hooks/CategoryColorsContext";
import { FIELD_TINT, INK, SURFACE, TONE } from "../../lib/constants";
import { decimalToTimeInput, pad, timeToDecimal } from "../../lib/dateHelpers";
import { ghostBtn, inputStyle, labelStyle, modalStyle, overlayStyle, primaryBtn } from "../../lib/styles";
import { DatePickerButton } from "../shared/Misc";
import ModalPortal from "../shared/ModalPortal";

export default function QuickAddModal({ initial, event, hasFollowing, onClose, onSave, onUpdate, onDelete, blockedDates, onToggleBlockedDay }) {
  const CATEGORY_COLORS = useCategoryColors();
  const categoryKeys = useCategoryKeys();
  const isEdit = !!event;
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [title, setTitle] = useState(event?.title || "");
  const [date, setDate] = useState(event ? event.date : initial.date);
  const [time, setTime] = useState(() => {
    if (event) return event.start != null ? `${pad(Math.floor(event.start))}:${pad(Math.round((event.start % 1) * 60))}` : "09:00";
    return `${pad(initial.hour ?? 9)}:00`;
  });
  // Ends at a clock time instead of a separate hours/minutes duration — same thing
  // Google Calendar does, and the actual reason for it: sometimes you know when
  // something ends (a class period, a shift) without knowing offhand how long that
  // comes out to in hours and minutes. Duration is just derived from the gap.
  const [endTime, setEndTime] = useState(() => {
    if (event) return decimalToTimeInput((event.start ?? 9) + (event.duration ?? 60) / 60);
    return decimalToTimeInput((initial.hour ?? 9) + 1);
  });
  const [allDay, setAllDay] = useState(event ? event.start == null : initial.hour == null);
  const [category, setCategory] = useState(event?.category || "Personal");
  const [repeat, setRepeat] = useState("None");
  const [customDays, setCustomDays] = useState([]);

  const toggleCustomDay = (d) => setCustomDays((ds) => (ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d]));

  // Moving the start time keeps however long the event already was — the end time slides
  // along with it instead of staying put and silently shrinking (or inverting) the
  // duration. Editing the end time directly, on the other hand, only ever touches the
  // end — that's the whole point of being able to set one independent of the other.
  const changeStart = (newTime) => {
    const keptDuration = Math.max(5 / 60, timeToDecimal(endTime) - timeToDecimal(time));
    setTime(newTime);
    setEndTime(decimalToTimeInput(timeToDecimal(newTime) + keptDuration));
  };

  // An end time numerically before the start (e.g. starts 11pm, ends 1am) means the
  // event actually runs past midnight, not that it's 23 hours short of zero — treating
  // that gap as having wrapped past midnight (add a full day) matches what someone
  // typing those two times together almost always means, instead of silently clamping
  // to the 5-minute floor below and turning a 2-hour overnight event into a 5-minute one.
  const isBlocked = (blockedDates || []).includes(date);

  // Blocking a day already took effect the moment its checkbox was checked (see below) —
  // with no title, there's no event left to actually add, just a day she came here to
  // block and is now done with.
  const save = () => {
    if (!title.trim()) { onClose(); return; }
    const rawMinutes = (timeToDecimal(endTime) - timeToDecimal(time)) * 60;
    const payload = {
      title: title.trim(), date, category,
      start: allDay ? null : timeToDecimal(time),
      duration: allDay ? null : Math.max(5, Math.round(rawMinutes <= 0 ? rawMinutes + 24 * 60 : rawMinutes)),
    };
    if (isEdit) onUpdate({ id: event.id, ...payload, repeat, customDays });
    else onSave({ kind: "event", ...payload, repeat, customDays });
  };

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <div className="sheet-surface" style={modalStyle} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 13, color: "#93A0AD", fontWeight: 600, marginBottom: 12 }}>{isEdit ? "Edit event" : "Add event"}</div>
        <label style={labelStyle}>Title</label>
        <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chem lecture" style={inputStyle} />
        <label style={{ ...labelStyle, marginTop: 10 }}>Category</label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {categoryKeys.map((c) => (
            <button
              key={c}
              onClick={() => setCategory(c)}
              style={{
                padding: "6px 12px", borderRadius: 10, fontSize: 12, fontWeight: 600, border: "none",
                background: category === c ? CATEGORY_COLORS[c].bg : FIELD_TINT,
                color: category === c ? INK : "#93A0AD",
              }}
            >
              {c}
            </button>
          ))}
        </div>
        <div style={{ marginTop: 10 }}>
          <label style={labelStyle}>Date</label>
          <DatePickerButton value={date} onChange={(e) => setDate(e.target.value)} style={{ width: "100%" }} />
        </div>
        {!allDay && (
          <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Starts</label>
              <input type="time" value={time} onChange={(e) => changeStart(e.target.value)} style={inputStyle} />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Ends</label>
              <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} style={inputStyle} />
            </div>
          </div>
        )}
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--body-text, #4A5568)", marginTop: 10 }}>
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          All-day event (shows in the "All day" row instead of a time slot)
        </label>
        {onToggleBlockedDay && (
          // Right here, not off in Calendar somewhere else — this is where she's already
          // looking at the date and thinking about what goes on it, so it's where
          // "actually, block this whole day instead" naturally comes up. Takes effect the
          // moment it's checked, independent of Save, same as toggling it from Calendar
          // itself would.
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "var(--body-text, #4A5568)", marginTop: 8 }}>
            <input
              type="checkbox"
              checked={isBlocked}
              onChange={() => {
                // Blocking it (not un-) — a whole day off-limits isn't a specific time
                // slot, so there's nothing for "Starts/Ends" to mean here. Only forces it
                // ON: unblocking shouldn't silently flip an event she already set a real
                // time on back to all-day.
                if (!isBlocked) setAllDay(true);
                onToggleBlockedDay(date);
              }}
            />
            Block this day (no tasks or sessions will schedule onto it)
          </label>
        )}
        <label style={{ ...labelStyle, marginTop: 10 }}>{isEdit ? "Repeat going forward" : "Repeat"}</label>
        <select value={repeat} onChange={(e) => setRepeat(e.target.value)} style={inputStyle}>
          <option value="None">Doesn't repeat</option>
          <option value="Daily">Every day</option>
          <option value="Weekdays">Every weekday (Mon–Fri)</option>
          <option value="Weekly">Every week, same day</option>
          <option value="Custom">Custom days</option>
        </select>
        {repeat === "Custom" && (
          <div style={{ display: "flex", gap: 4, marginTop: 8, flexWrap: "wrap" }}>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, d) => {
              const active = customDays.includes(d);
              return (
                <button
                  key={d}
                  onClick={() => toggleCustomDay(d)}
                  style={{
                    width: 40, padding: "6px 0", borderRadius: 8, fontSize: 11.5, fontWeight: 600,
                    border: `1.5px solid ${active ? "var(--primary, #7B6EF0)" : "#E5E9ED"}`,
                    background: SURFACE,
                    color: active ? "var(--primary-dark, #5849C4)" : "#93A0AD",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        {isEdit && repeat !== "None" && (
          <div style={{ fontSize: 11.5, color: "#93A0AD", marginTop: 6, lineHeight: 1.4 }}>
            This turns this event into a repeating series. Future occurrences will be added when you save.
          </div>
        )}
        {isEdit && confirmDelete ? (
          <div style={{ display: "flex", gap: 8, marginTop: 18, alignItems: "center" }}>
            <button onClick={() => onDelete(event.id, "one")} className="btn-ghost" style={{ ...ghostBtn, color: TONE.danger.text }}>This one</button>
            <button onClick={() => onDelete(event.id, "following")} className="btn-ghost" style={{ ...ghostBtn, color: TONE.danger.text }}>This + following</button>
            <button onClick={() => setConfirmDelete(false)} className="btn-ghost" style={ghostBtn}>Cancel</button>
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
            {isEdit && (
              <button
                onClick={() => (hasFollowing ? setConfirmDelete(true) : onDelete(event.id, "one"))}
                className="btn-ghost"
                style={{ ...ghostBtn, color: TONE.danger.text }}
              >
                Delete
              </button>
            )}
            <button onClick={onClose} className="btn-ghost" style={ghostBtn}>Cancel</button>
            <button
              disabled={!title.trim() && !isBlocked}
              onClick={save}
              className="btn-primary"
              style={{ ...primaryBtn, flex: 1, opacity: title.trim() || isBlocked ? 1 : 0.5 }}
            >
              {!title.trim() && isBlocked ? "Done" : isEdit ? "Save changes" : "Add event"}
            </button>
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
