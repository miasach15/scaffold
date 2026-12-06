import { CheckSquare, Target } from "lucide-react";
import { FIELD_TINT, INK, MUTED } from "../../lib/constants";
import { overlayStyle, modalStyle } from "../../lib/styles";
import ModalPortal from "../shared/ModalPortal";

// Someone with nothing in Tasks or Goals yet has no obvious first move — this asks the
// one question that actually matters ("which of these two things do you want?") and
// takes them straight there, instead of leaving them to find Tasks or Goals in the nav
// on their own. Dismissible and session-local (see DashboardView's dismissedGettingStarted) —
// it stops showing the moment either one has something in it, or once someone's said
// "not now" for this session.
export default function GettingStartedModal({ onPickTask, onPickGoal, onDismiss }) {
  return (
    <ModalPortal>
      <div className="sheet-overlay" style={overlayStyle} onClick={onDismiss}>
        <div className="sheet-surface" style={{ ...modalStyle, textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
          <div style={{ fontSize: 17, fontWeight: 600, color: INK, marginBottom: 6 }}>Add your first task or goal</div>
          <div style={{ fontSize: 13, color: MUTED, marginBottom: 18 }}>Pick one to get started.</div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={onPickTask}
              className="hoverable"
              style={{
                flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                background: FIELD_TINT, border: "none", borderRadius: 12, padding: "18px 10px", cursor: "pointer",
              }}
            >
              <CheckSquare size={22} color={INK} strokeWidth={1.8} />
              <span style={{ fontSize: 13.5, fontWeight: 600, color: INK }}>A task</span>
            </button>
            <button
              onClick={onPickGoal}
              className="hoverable"
              style={{
                flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
                background: FIELD_TINT, border: "none", borderRadius: 12, padding: "18px 10px", cursor: "pointer",
              }}
            >
              <Target size={22} color={INK} strokeWidth={1.8} />
              <span style={{ fontSize: 13.5, fontWeight: 600, color: INK }}>A goal</span>
            </button>
          </div>
          <button
            onClick={onDismiss}
            style={{ background: "none", border: "none", color: MUTED, fontSize: 12.5, marginTop: 16, cursor: "pointer", textDecoration: "underline" }}
          >
            Maybe later
          </button>
        </div>
      </div>
    </ModalPortal>
  );
}
