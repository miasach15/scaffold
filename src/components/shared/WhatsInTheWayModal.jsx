import { X } from "lucide-react";
import { serifFont } from "../../lib/constants";
import { ghostBtn, modalStyle, overlayStyle } from "../../lib/styles";
import ModalPortal from "./ModalPortal";

// Opened by tapping a stale task's "Stuck on this a while" nudge (see
// isStalePlainTask/staleSessionCount) — a plain-language, one-tap reason instead of an
// open text box, since naming the actual blocker is itself the hard part when you're
// avoiding something. Each reason routes to whichever existing tool actually helps with
// THAT specific blocker, rather than just acknowledging the nudge and moving on.
export default function WhatsInTheWayModal({ taskTitle, isBreakdownStep, onClose, onSnooze, onBreakDown, onQuickStart, breakingDown }) {
  const reasons = [
    {
      key: "logistics",
      label: "Don't have what I need",
      detail: "It's in my backpack, at school, whatever. Not reachable right now.",
      action: () => { onSnooze(); onClose(); },
    },
    // Breaking down a step that's already part of a breakdown or Education assignment
    // doesn't fit this flow (onBreakDown turns ONE plain task into a group of steps) —
    // this option only makes sense for a plain task that isn't one of those yet.
    ...(isBreakdownStep ? [] : [{
      key: "stuck",
      label: "Not sure where to start",
      detail: "Break it into small, obvious first steps instead of one big thing.",
      action: onBreakDown,
      loading: breakingDown,
    }]),
    {
      key: "friction",
      label: "Just hard to start",
      detail: "Nothing in the way. Just get moving on a small piece of it.",
      action: () => { onQuickStart(); onClose(); },
    },
  ];

  return (
    <ModalPortal>
      <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
        <div className="sheet-surface" style={{ ...modalStyle, width: 380 }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 4 }}>
            <div style={{ fontFamily: serifFont, fontSize: 19, fontWeight: 500, letterSpacing: -0.2 }}>What's in the way?</div>
            <button onClick={onClose} title="Close" style={{ background: "none", border: "none", color: "#C2C9D1", cursor: "pointer", padding: 4, display: "flex", flexShrink: 0 }}>
              <X size={16} />
            </button>
          </div>
          <div style={{ fontSize: 12.5, color: "#93A0AD", marginBottom: 18, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            "{taskTitle}" has been sitting a while.
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {reasons.map((r) => (
              <button
                key={r.key}
                onClick={r.action}
                disabled={r.loading}
                style={{ ...ghostBtn, width: "100%", textAlign: "left", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, padding: "10px 14px", opacity: r.loading ? 0.6 : 1 }}
              >
                <span style={{ fontWeight: 600 }}>{r.loading ? "Breaking it down…" : r.label}</span>
                {!r.loading && <span style={{ fontSize: 11.5, fontWeight: 400, color: "#93A0AD" }}>{r.detail}</span>}
              </button>
            ))}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
