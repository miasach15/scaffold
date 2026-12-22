import { useState } from "react";
import { formatShortDate } from "../../lib/dateHelpers";
import { FIELD_TINT } from "../../lib/constants";
import { deleteBtn, ghostBtn, inputStyle, modalStyle, noTypeDateProps, overlayStyle, primaryBtn } from "../../lib/styles";
import ModalPortal from "./ModalPortal";

// Shows the tasks a breakdown is about to create — with the dates they've been
// scheduled on — before anything actually lands in the Tasks list. You can rename,
// move to a different day, or remove any row here; nothing is added until you confirm.
// Used by both the Assignment and plain-Task "break it down" flows.
export default function BreakdownPreviewModal({ heading, items, onChangeItems, onConfirm, onCancel }) {
  // Which row's date is currently open for editing — only one at a time, same as every
  // other per-row date toggle in the app (TodaySection, GroupedTaskRow, TaskRow).
  const [editingDateIdx, setEditingDateIdx] = useState(null);

  const updateTitle = (i, title) => {
    const next = items.slice();
    next[i] = { ...next[i], title };
    onChangeItems(next);
  };
  const updateNotes = (i, notes) => {
    const next = items.slice();
    next[i] = { ...next[i], notes };
    onChangeItems(next);
  };
  // Re-sorts by date right after the edit, not just whenever the list happens to
  // re-render — position in this array is what an Assessment's study-session duration
  // ramps against (see App.jsx's addEduItem: index 0 is the lightest/earliest session,
  // the last index is the heaviest, night-before one), so picking a date that puts a row
  // out of calendar order has to re-settle its position too, or the ramp ends up
  // pointing the wrong way — a date near the due date landing in an early array slot
  // would get treated as the lightest session instead of the heaviest.
  const updateDate = (i, date) => {
    if (!date) return;
    const next = items.slice();
    // Marked so the schedulers know this day was picked by hand (see isPinned).
    next[i] = { ...next[i], date, dateManual: true };
    next.sort((a, b) => a.date.localeCompare(b.date));
    onChangeItems(next);
    // The edited row likely just moved to a new index — close the date editor rather
    // than leave it pinned to the old index, which could now be showing a different row.
    setEditingDateIdx(null);
  };
  const removeItem = (i) => onChangeItems(items.filter((_, idx) => idx !== i));

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onCancel}>
      <div className="sheet-surface" style={{ ...modalStyle, maxHeight: "80dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 13, color: "#93A0AD", fontWeight: 600, marginBottom: 4 }}>Here's the plan</div>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{heading}</div>
        <div style={{ fontSize: 11.5, color: "#B4BCC5", marginBottom: 12 }}>Edit or remove anything before it's added: one task per day.</div>

        {items.length === 0 ? (
          <div style={{ fontSize: 12.5, color: "#B4BCC5", marginBottom: 18, padding: "10px 0" }}>Nothing left to add. Cancel, or go back and try again.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 18 }}>
            {items.map((it, i) => (
              <div key={i} style={{ padding: "4px 4px 4px 10px", borderRadius: 10, background: FIELD_TINT }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input
                    value={it.title}
                    onChange={(e) => updateTitle(i, e.target.value)}
                    style={{ ...inputStyle, flex: 1, border: "none", background: "transparent", padding: "6px 2px", fontSize: 13.5 }}
                  />
                  {editingDateIdx === i ? (
                    <input
                      type="date"
                      autoFocus
                      value={it.date || ""}
                      onChange={(e) => updateDate(i, e.target.value)}
                      onBlur={() => setEditingDateIdx(null)}
                      {...noTypeDateProps}
                      style={{ ...inputStyle, width: 130, fontSize: 11, padding: "3px 6px" }}
                    />
                  ) : (
                    <button
                      onClick={() => setEditingDateIdx(i)}
                      title="Click to change the day"
                      style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 11, color: "#93A0AD", whiteSpace: "nowrap" }}
                    >
                      {formatShortDate(it.date)}
                    </button>
                  )}
                  <button onClick={() => removeItem(i)} className="btn-delete" style={deleteBtn}>×</button>
                </div>
                {it.notes != null && (
                  <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "0 2px 6px" }}>
                    <div style={{ fontSize: 11, color: "#B4BCC5", whiteSpace: "nowrap" }}>Steps that day:</div>
                    <input
                      value={it.notes}
                      onChange={(e) => updateNotes(i, e.target.value)}
                      style={{ ...inputStyle, flex: 1, border: "none", background: "transparent", padding: "2px", fontSize: 11, color: "#8A94A6" }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={onCancel} className="btn-ghost" style={ghostBtn}>Cancel</button>
          <button
            onClick={onConfirm}
            disabled={items.length === 0}
            className="btn-primary"
            style={{ ...primaryBtn, flex: 1, opacity: items.length === 0 ? 0.5 : 1 }}
          >
            Add {items.length} task{items.length === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
