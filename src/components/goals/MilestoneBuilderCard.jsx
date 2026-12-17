import { MUTED, SURFACE } from "../../lib/constants";
import { deleteBtn, ghostBtn, inputStyle, primaryBtn } from "../../lib/styles";

// Shows ONE AI-generated milestone at a time for GoalsView's "Break it down for me" —
// review/edit/accept each one before the next gets generated, instead of a whole plan
// landing at once. The full goal still gets one final look via ProposalCard once every
// milestone here has already been accepted — this is the step-by-step build, that's the
// last check before anything's actually created.
export default function MilestoneBuilderCard({ milestone, loading, error, acceptedCount, total, onSetTitle, onSetActionTitle, onRemoveAction, onAccept, onRegenerate, onDiscard, feedback, onSetFeedback }) {
  const isLast = total != null && acceptedCount + 1 >= total;
  return (
    <div style={{ background: SURFACE, borderRadius: 14, padding: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: MUTED, marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.3 }}>
        Milestone {acceptedCount + 1}{total ? ` of ${total}` : ""}
      </div>
      {!milestone ? (
        <div style={{ fontSize: 13, color: MUTED, padding: "10px 0" }}>{loading ? "Working out the next step..." : "Nothing here yet."}</div>
      ) : (
        <>
          <input
            value={milestone.title}
            disabled={loading}
            onChange={(e) => onSetTitle(e.target.value)}
            style={{ ...inputStyle, width: "100%", fontSize: 14, fontWeight: 600, padding: "6px 9px", marginBottom: 8 }}
          />
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {(milestone.actions || []).map((a, ai) => (
              <div key={ai} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ color: MUTED, fontSize: 11 }}>–</span>
                <input
                  value={a.title}
                  disabled={loading}
                  onChange={(e) => onSetActionTitle(ai, e.target.value)}
                  style={{ ...inputStyle, flex: 1, fontSize: 12.5, padding: "4px 7px" }}
                />
                <button onClick={() => onRemoveAction(ai)} disabled={loading} style={{ ...deleteBtn, padding: "2px 6px" }}>×</button>
              </div>
            ))}
          </div>
        </>
      )}
      {error && <div style={{ fontSize: 12, color: "#B03A3A", marginTop: 8 }}>{error}</div>}
      {/* Optional — left blank, "Try again" still asks the planner for a different take
          on its own (see generate-goal-milestone's rejectedMilestone handling). Typing
          something here just gives it an actual direction instead of leaving it to guess
          what was wrong. */}
      {milestone && (
        <input
          value={feedback}
          disabled={loading}
          onChange={(e) => onSetFeedback(e.target.value)}
          placeholder="What should be different? (optional)"
          style={{ ...inputStyle, width: "100%", fontSize: 12, padding: "6px 9px", marginTop: 10 }}
        />
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button onClick={onDiscard} disabled={loading} style={{ ...ghostBtn, fontSize: 12.5 }}>Discard</button>
        {milestone && <button onClick={onRegenerate} disabled={loading} style={{ ...ghostBtn, fontSize: 12.5 }}>Try again</button>}
        <button
          onClick={onAccept}
          disabled={loading || !milestone}
          className="btn-primary"
          style={{ ...primaryBtn, flex: 1, fontSize: 12.5, opacity: loading || !milestone ? 0.6 : 1 }}
        >
          {loading ? "Working on it..." : isLast ? "Accept & finish" : "Accept & next milestone"}
        </button>
      </div>
    </div>
  );
}
