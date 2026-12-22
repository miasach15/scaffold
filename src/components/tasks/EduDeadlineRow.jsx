import { useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { FIELD_TINT, INK } from "../../lib/constants";
import { decimalToTimeLabel, formatShortDate } from "../../lib/dateHelpers";
import { deleteBtn, ghostBtn, inputStyle, noTypeDateProps } from "../../lib/styles";
import UrgencyBadge from "../shared/UrgencyBadge";
import Checkbox from "../shared/Checkbox";
import TaskRow from "./TaskRow";

// A homework/assignment/assessment deadline, shown alongside plain tasks and "break it
// down" groups in the Tasks list so "what's due" is all in one place. Same shape as
// GroupedTaskRow on purpose — click to expand and see (and check off, re-date, or
// remove) the individual work sessions right here, instead of having to leave for the
// Education page just to see what's actually scheduled. The due date/time is its own
// click target, same inline editor GroupedTaskRow uses — moving it reflows the not-done
// sessions (see App.jsx's updateEduDeadline). The × here (onRemoveItem) deletes the
// whole assignment, same "this one" vs. "+ following" confirm as Education's own
// EduItemRow — before this, the only way to delete the assignment itself (not just a
// session) was leaving for the Education page. "Open in Education" stays for renaming
// the deadline or AI re-planning, which only make sense over there.
export default function EduDeadlineRow({ item, col, sessions, doneCount, total, onToggleItemDone, onToggleDone, onSetCategory, onRemove, onOpenDetail, onOpenFocus, onSetDate, onSetStart, onUpdateDeadline, onAddSession, onRemoveItem, hasFollowing, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  const [editingDue, setEditingDue] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // More than one session actually means there's something to expand into — a plain
  // Homework item only ever gets the one, so a chevron there would just re-reveal the
  // same row the header already shows.
  const expandable = total > 1;

  return (
    <div>
      <div className="hoverable" style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 14, background: FIELD_TINT }}>
        <Checkbox checked={item.done} onClick={() => onToggleItemDone(item.id, !item.done)} color={col} />
        {/* The subject ("Chemistry", "Calc") is more useful at a glance than the
            Homework/Assignment/Assessment type — falls back to type only for the rare
            item with no subject set. */}
        <div style={{ fontSize: 10, color: INK, fontWeight: 600, flexShrink: 0 }}>{item.subject || item.type}</div>
        <button
          onClick={() => expandable && setExpanded((x) => !x)}
          className="expand-toggle"
          style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 0, background: "none", border: "none", padding: 0, textAlign: "left", cursor: expandable ? "pointer" : "default" }}
        >
          {expandable && (expanded ? <ChevronDown size={15} strokeWidth={2.3} color="#93A0AD" /> : <ChevronRight size={15} strokeWidth={2.3} color="#93A0AD" />)}
          <span style={{ minWidth: 0, textDecoration: item.done ? "line-through" : "none", opacity: item.done ? 0.5 : 1, fontSize: 14, color: INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {item.title}
          </span>
        </button>
        {expandable && (
          <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
            <div style={{ width: 40, height: 4, borderRadius: 2, background: "var(--track, #EDEDED)", overflow: "hidden" }}>
              <div style={{ width: `${Math.round((doneCount / total) * 100)}%`, height: "100%", background: col.accent || col.border, borderRadius: 2 }} />
            </div>
            <div style={{ fontSize: 11, color: "#93A0AD", whiteSpace: "nowrap" }}>{doneCount}/{total}</div>
          </div>
        )}
        {onUpdateDeadline && editingDue ? (
          <div
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingDue(false); }}
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <input
              type="date"
              autoFocus
              value={item.dueDate}
              onChange={(e) => e.target.value && onUpdateDeadline(item.id, e.target.value, item.dueStart)}
              {...noTypeDateProps}
              style={{ ...inputStyle, width: 130, fontSize: 11.5, padding: "3px 6px" }}
            />
          </div>
        ) : (
          <button
            onClick={() => setEditingDue(true)}
            title={`${formatShortDate(item.dueDate)}${item.dueStart != null ? ` · ${decimalToTimeLabel(item.dueStart)}` : ""} (click to change)`}
            style={{ background: "none", border: "none", padding: 0, cursor: onUpdateDeadline ? "pointer" : "default", display: "inline-flex" }}
            disabled={!onUpdateDeadline}
          >
            <UrgencyBadge iso={item.dueDate} done={item.done} leadDays={2} />
          </button>
        )}
        {onRemoveItem && (
          confirmDelete ? (
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <button onClick={() => onRemoveItem(item.id, "one")} style={{ ...ghostBtn, fontSize: 10.5, padding: "4px 8px" }}>This one</button>
              {hasFollowing && (
                <button onClick={() => onRemoveItem(item.id, "following")} style={{ ...ghostBtn, fontSize: 10.5, padding: "4px 8px" }}>+ following</button>
              )}
              <button onClick={() => setConfirmDelete(false)} title="Cancel" style={{ background: "none", border: "none", cursor: "pointer", color: "#93A0AD", fontSize: 14, padding: "0 2px" }}>×</button>
            </div>
          ) : (
            <button onClick={() => (hasFollowing ? setConfirmDelete(true) : onRemoveItem(item.id, "one"))} title="Delete this whole assignment, every session included" className="btn-delete" style={deleteBtn}>×</button>
          )
        )}
      </div>
      {expanded && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4, marginLeft: 22 }}>
          {sessions.map((t) => (
            <TaskRow key={t.id} t={t} onToggleDone={onToggleDone} onSetCategory={onSetCategory} onRemove={onRemove} onOpenDetail={onOpenDetail} onOpenFocus={onOpenFocus} onSetDate={onSetDate} onSetStart={onSetStart} showDate />
          ))}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {onAddSession && (
              <button
                onClick={onAddSession}
                className="hoverable"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5, background: FIELD_TINT, border: "none",
                  borderRadius: 10, padding: "5px 11px 5px 8px", fontSize: 11.5, fontWeight: 600, color: "#7B8794", cursor: "pointer", marginTop: 2,
                }}
              >
                <Plus size={12} strokeWidth={2.5} /> Add session
              </button>
            )}
            {onOpen && <button onClick={onOpen} style={{ background: "none", border: "none", padding: 0, fontSize: 11.5, color: "#93A0AD", textDecoration: "underline", cursor: "pointer" }}>Open in School</button>}
          </div>
        </div>
      )}
    </div>
  );
}
