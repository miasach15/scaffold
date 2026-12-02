import { useState } from "react";
import { Bug, Lightbulb, MessageCircle } from "lucide-react";
import { ghostBtn, inputStyle, modalStyle, overlayStyle, primaryBtn } from "../../lib/styles";
import ModalPortal from "./ModalPortal";

const CATEGORIES = [
  { key: "bug", label: "Something's broken", icon: Bug },
  { key: "idea", label: "An idea", icon: Lightbulb },
  { key: "other", label: "Something else", icon: MessageCircle },
];

// Reachable from the sidebar (and pointed out in the opening tour) anywhere in the app,
// since a bug or a rough edge rarely waits until you're on the "right" page to report
// it. Genuinely anonymous — see migration_feedback.sql: the table has no user_id and its
// policy grants insert only, so nothing ties a submission back to an account, not even
// for the person who sent it.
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
    if (submitError) { setError("Couldn't send that — try again in a bit."); return; }
    setSent(true);
    setTimeout(onClose, 1400);
  };

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <div className="sheet-surface" style={modalStyle} onClick={(e) => e.stopPropagation()}>
        {sent ? (
          <div style={{ textAlign: "center", padding: "20px 0" }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Thanks — sent.</div>
            <div style={{ fontSize: 12.5, color: "#93A0AD" }}>No name attached. We'll take a look.</div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div style={{ fontSize: 13, color: "#93A0AD", fontWeight: 700, marginBottom: 4 }}>Feedback</div>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Found a bug, or have an idea?</div>
            <div style={{ fontSize: 12, color: "#93A0AD", marginBottom: 14 }}>This goes in anonymously — nothing ties it back to your account.</div>

            <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCategory((cur) => (cur === c.key ? null : c.key))}
                  aria-pressed={category === c.key}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5, padding: "6px 11px", borderRadius: 999, fontSize: 12, fontWeight: 700, cursor: "pointer",
                    border: `1px solid ${category === c.key ? "var(--primary, #7B6EF0)" : "#E5E9ED"}`,
                    background: category === c.key ? "var(--primary-tint, #E8EBF8)" : "#fff",
                    color: category === c.key ? "var(--primary-dark, #5849C4)" : "#93A0AD",
                  }}
                >
                  <c.icon size={13} strokeWidth={2.2} />
                  {c.label}
                </button>
              ))}
            </div>

            <label htmlFor="feedback-message" style={{ fontSize: 11.5, fontWeight: 600, color: "#6B7280", display: "block", marginBottom: 4 }}>
              What's going on?
            </label>
            <textarea
              id="feedback-message"
              autoFocus
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Be as specific as you can — what you did, what you expected, what happened instead."
              rows={5}
              style={{ ...inputStyle, width: "100%", resize: "vertical", fontFamily: "inherit" }}
            />

            {error && <div style={{ fontSize: 12, color: "#B03A3A", marginTop: 8 }}>{error}</div>}

            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button type="button" onClick={onClose} className="btn-ghost" style={ghostBtn}>Cancel</button>
              <button
                type="submit"
                disabled={!message.trim() || submitting}
                className="btn-primary"
                style={{ ...primaryBtn, flex: 1, opacity: message.trim() ? 1 : 0.5 }}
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
