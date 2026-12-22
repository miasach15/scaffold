import { useState } from "react";
import { Bug, Lightbulb, MessageCircle } from "lucide-react";
import { FIELD_TINT, PRIMARY_TINT, TONE } from "../../lib/constants";
import { inputStyle, overlayStyle } from "../../lib/styles";
import ModalPortal from "./ModalPortal";
import FreehandIcon from "./FreehandIcon";

const CATEGORIES = [
  { key: "bug", label: "Something's broken", icon: Bug },
  { key: "idea", label: "An idea", icon: Lightbulb },
  { key: "other", label: "Something else", icon: MessageCircle },
];

// Reachable from the sidebar (and pointed out in the opening tour) anywhere in the app,
// since a bug or a rough edge rarely waits until you're on the "right" page to report
// it. Genuinely anonymous: see migration_feedback.sql. The table has no user_id and its
// policy grants insert only, so nothing ties a submission back to an account, not even
// for the person who sent it. Ink-filled primary, plain outlined secondary, rounded
// rects, no pill chips — the same button/card language the rest of the brand pass is
// moving every screen toward, hand-built here first since this is the screen in front
// of her right now.
export default function FeedbackModal({ onSubmit, onClose }) {
  const [category, setCategory] = useState(null);
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (!message.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    const { error: submitError } = await onSubmit(message.trim(), category);
    setSubmitting(false);
    if (submitError) { setError("Couldn't send that. Try again in a bit."); return; }
    setSent(true);
    setTimeout(onClose, 1400);
  };

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <div className="sheet-surface" style={{ background: "var(--surface-dark, #FDFCFB)", borderRadius: 18, padding: 28, width: 420, maxWidth: "100%", boxShadow: "0 20px 50px rgba(26,26,46,0.18)" }} onClick={(e) => e.stopPropagation()}>
        {sent ? (
          <div style={{ textAlign: "center", padding: "24px 0" }}>
            <FreehandIcon name="fireworks-2" size={44} color="#FF9286" style={{ marginBottom: 10 }} />
            <div style={{ fontSize: 17, fontWeight: 600, color: "var(--strong, #1A1A2E)", marginBottom: 4 }}>Thanks. Sent.</div>
            <div style={{ fontSize: 13, color: "var(--body-text, #6B7280)" }}>No name attached. We'll take a look.</div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div style={{ fontSize: 12.5, color: "#8290D8", fontWeight: 600, letterSpacing: 0.2, marginBottom: 6 }}>Feedback</div>
            <div style={{ fontSize: 21, fontWeight: 600, color: "var(--strong, #1A1A2E)", letterSpacing: -0.3, marginBottom: 6 }}>Found a bug, or have an idea?</div>
            <div style={{ fontSize: 13, color: "var(--body-text, #6B7280)", lineHeight: 1.45, marginBottom: 18 }}>This goes in anonymously. Nothing ties it back to your account.</div>

            <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCategory((cur) => (cur === c.key ? null : c.key))}
                  aria-pressed={category === c.key}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 13px", borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: "pointer",
                    transition: "background-color 120ms ease, border-color 120ms ease, color 120ms ease",
                    border: "none",
                    background: category === c.key ? PRIMARY_TINT : FIELD_TINT,
                    color: category === c.key ? "#1A1A2E" : "var(--body-text, #4B5563)",
                  }}
                >
                  <c.icon size={14} strokeWidth={2.2} />
                  {c.label}
                </button>
              ))}
            </div>

            <label htmlFor="feedback-message" style={{ fontSize: 12, fontWeight: 600, color: "var(--body-text, #6B7280)", display: "block", marginBottom: 6 }}>
              What's going on?
            </label>
            <textarea
              id="feedback-message"
              autoFocus
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Be as specific as you can. What you did, what you expected, what happened instead."
              rows={5}
              style={{ ...inputStyle, width: "100%", resize: "vertical", fontFamily: "inherit", fontSize: 14, lineHeight: 1.45 }}
            />

            {error && (
              <div style={{ marginTop: 10, padding: "8px 11px", borderRadius: 10, background: TONE.danger.bg, border: `1px solid ${TONE.danger.border}`, fontSize: 12.5, color: TONE.danger.text }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button
                type="button"
                onClick={onClose}
                style={{ padding: "11px 18px", borderRadius: 14, border: "none", background: FIELD_TINT, color: "var(--strong, #1A1A2E)", fontSize: 13.5, fontWeight: 600, cursor: "pointer", minHeight: 40 }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!message.trim() || submitting}
                style={{
                  flex: 1, padding: "11px 20px", borderRadius: 14, border: "none", cursor: message.trim() ? "pointer" : "default",
                  background: "var(--strong, #1A1A2E)", color: "var(--on-strong, #FDFCFB)", fontSize: 13.5, fontWeight: 600, minHeight: 40,
                  opacity: message.trim() ? 1 : 0.4,
                }}
              >
                {submitting ? "Sending…" : "Send feedback"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
