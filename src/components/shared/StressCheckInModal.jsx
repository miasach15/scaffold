import { useState } from "react";
import { X } from "lucide-react";
import { serifFont } from "../../lib/constants";
import { ghostBtn, modalStyle, overlayStyle } from "../../lib/styles";
import ModalPortal from "./ModalPortal";

// A once-a-week check-in (see App.jsx's stress-checkin scheduling) — not a nag, just a
// quick read on how the week feels. Picking "Overwhelmed" is the one answer that does
// anything: it pushes today's non-urgent items onto whichever day ahead is already
// lightest (see planStressLighten) and leans new AI breakdowns smaller/fewer for a
// while (see the generate-*-plan edge functions' `lightened` flag) — never touches
// anything genuinely urgent either way.
export default function StressCheckInModal({ onClose, onAnswer }) {
  const [answered, setAnswered] = useState(null); // key, once picked

  const options = [
    { key: "good", label: "Feeling good", detail: "On top of things right now." },
    { key: "bit_much", label: "A bit much", detail: "Managing, but it's a lot." },
    { key: "overwhelmed", label: "Overwhelmed", detail: "Too much on my plate today." },
  ];

  const pick = (key) => {
    setAnswered(key);
    onAnswer(key);
    setTimeout(onClose, key === "overwhelmed" ? 1400 : 700);
  };

  return (
    <ModalPortal>
      <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
        <div className="sheet-surface" style={{ ...modalStyle, width: 380 }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 4 }}>
            <div style={{ fontFamily: serifFont, fontSize: 19, fontWeight: 500, letterSpacing: -0.2 }}>How are you feeling about this week?</div>
            <button onClick={onClose} title="Close" style={{ background: "none", border: "none", color: "#C2C9D1", cursor: "pointer", padding: 4, display: "flex", flexShrink: 0 }}>
              <X size={16} />
            </button>
          </div>

          {answered ? (
            <div style={{ fontSize: 13, color: "#93A0AD", padding: "18px 0 4px" }}>
              {answered === "overwhelmed"
                ? "Pushed today's non-urgent things to a lighter day, and kept new breakdowns small for a bit."
                : "Good to hear."}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
              {options.map((o) => (
                <button
                  key={o.key}
                  onClick={() => pick(o.key)}
                  style={{ ...ghostBtn, width: "100%", textAlign: "left", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 2, padding: "10px 14px" }}
                >
                  <span style={{ fontWeight: 600 }}>{o.label}</span>
                  <span style={{ fontSize: 11.5, fontWeight: 400, color: "#93A0AD" }}>{o.detail}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
}
