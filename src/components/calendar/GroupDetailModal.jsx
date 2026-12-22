import { useState } from "react";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { decimalToTimeInput, decimalToTimeLabel, formatShortDate, timeToDecimal } from "../../lib/dateHelpers";
import { ghostBtn, inputStyle, modalStyle, noTypeDateProps, overlayStyle, primaryBtn } from "../../lib/styles";
import ModalPortal from "../shared/ModalPortal";
import Checkbox from "../shared/Checkbox";

// Click a "break it down" project's due chip anywhere on Calendar to land here — see
// every step, check one off, open a step's own full detail, or move the whole
// project's due date, all without leaving Calendar. "View in Tasks" stays an explicit,
// deliberate click, not something that happens on its own just for tapping the chip.
export default function GroupDetailModal({ groupTitle, groupDueDate, groupDueStart, steps, onSetGroupDeadline, onToggleStepDone, onOpenStep, onClose, onViewInTasks }) {
  const CATEGORY_COLORS = useCategoryColors();
  const [editingDue, setEditingDue] = useState(false);
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <div className="sheet-surface" style={{ ...modalStyle, maxHeight: "80dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 13, color: "#93A0AD", fontWeight: 600, marginBottom: 4 }}>
          Project · {doneCount}/{steps.length} step{steps.length === 1 ? "" : "s"} done
        </div>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>{groupTitle}</div>

        {onSetGroupDeadline && (
          <div style={{ marginBottom: 14 }}>
            {editingDue ? (
              <div
                onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingDue(false); }}
                style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <input
                  type="date"
                  autoFocus
                  value={groupDueDate || ""}
                  onChange={(e) => e.target.value && onSetGroupDeadline(e.target.value, groupDueStart)}
                  {...noTypeDateProps}
                  style={{ ...inputStyle, width: 150, fontSize: 12.5, padding: "5px 8px" }}
                />
                <input
                  type="time"
                  value={decimalToTimeInput(groupDueStart)}
                  onChange={(e) => onSetGroupDeadline(groupDueDate, e.target.value ? timeToDecimal(e.target.value) : null)}
                  title="Optional: a specific time it's due"
                  style={{ ...inputStyle, width: 110, fontSize: 12.5, padding: "5px 8px" }}
                />
              </div>
            ) : (
              <div
                onClick={() => setEditingDue(true)}
                title="Click to change the due date"
                style={{ fontSize: 12.5, color: "#8B95A1", cursor: "pointer" }}
              >
                Due {groupDueDate ? formatShortDate(groupDueDate) : "—"}{groupDueStart != null ? ` · ${decimalToTimeLabel(groupDueStart)}` : ""}
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {steps.map((s) => {
            const col = CATEGORY_COLORS[s.category || "Personal"] || CATEGORY_COLORS.Personal;
            return (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Checkbox checked={s.done} onClick={() => onToggleStepDone(s.id, !s.done)} color={{ border: col.border }} />
                <button
                  onClick={() => onOpenStep(s.id)}
                  style={{
                    flex: 1, minWidth: 0, textAlign: "left", background: "none", border: "none", padding: 0, cursor: "pointer",
                    fontSize: 13.5, fontWeight: 500, color: "var(--strong, #000000)",
                    textDecoration: s.done ? "line-through" : "none", opacity: s.done ? 0.5 : 1,
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}
                >
                  {s.title}
                </button>
                {s.date && <div style={{ fontSize: 11, color: "#93A0AD", flexShrink: 0 }}>{formatShortDate(s.date)}</div>}
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
          <button onClick={onClose} className="btn-ghost" style={{ ...ghostBtn, flex: 1 }}>Close</button>
          {onViewInTasks && (
            <button onClick={onViewInTasks} className="btn-primary" style={{ ...primaryBtn, flex: 1 }}>View in Tasks</button>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
