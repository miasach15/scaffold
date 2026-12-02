import { decimalToTimeInput, timeToDecimal } from "../../lib/dateHelpers";
import { ghostBtn, inputStyle, modalStyle, noTypeDateProps, overlayStyle, primaryBtn } from "../../lib/styles";
import ModalPortal from "../shared/ModalPortal";

// Click a goal's own deadline, or one of its milestones' due dates, anywhere on
// Calendar to land here — move the date (or time) right from the popup instead of
// jumping to the Goals page. "View in Goals" (for the actions underneath a milestone,
// or the goal's other milestones) stays an explicit, deliberate click, not something
// that happens on its own just for tapping the chip.
export default function GoalChipModal({ kind, title, dueDate, dueStart, onSetDate, onClose, onViewInGoals }) {
  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <div className="sheet-surface" style={modalStyle} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 13, color: "#93A0AD", fontWeight: 700, marginBottom: 10 }}>
          {kind === "goal-milestone" ? "Milestone" : "Goal deadline"}
        </div>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>{title}</div>

        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <input
            type="date"
            value={dueDate || ""}
            onChange={(e) => e.target.value && onSetDate(e.target.value, dueStart)}
            {...noTypeDateProps}
            style={{ ...inputStyle, width: 150, fontSize: 12.5, padding: "5px 8px" }}
          />
          <input
            type="time"
            value={decimalToTimeInput(dueStart)}
            onChange={(e) => onSetDate(dueDate, e.target.value ? timeToDecimal(e.target.value) : null)}
            title="Optional: a specific time it's due"
            style={{ ...inputStyle, width: 110, fontSize: 12.5, padding: "5px 8px" }}
          />
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
          <button onClick={onClose} className="btn-ghost" style={{ ...ghostBtn, flex: 1 }}>Close</button>
          {onViewInGoals && (
            <button onClick={onViewInGoals} className="btn-primary" style={{ ...primaryBtn, flex: 1 }}>View in Goals</button>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
