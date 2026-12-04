import { BORDER, MUTED, SURFACE } from "../../lib/constants";
import { deleteBtn, ghostBtn, inputStyle, primaryBtn } from "../../lib/styles";

// Shows one or more AI-proposed goals (each with its own milestones/actions) for review
// before anything actually lands — edit or drop any line, same "nothing lands until you
// confirm" rule BreakdownPreviewModal uses elsewhere. Used both inline in GoalCoachModal's
// chat (after a propose_goals reply) and as its own revising stage after GoalsView's
// one-shot "Break it down for me" — that path used to create everything the instant the
// plan came back, with no chance to fix or drop a step first.
export default function ProposalCard({ goals, categoryKeys, created, creating, onSetGoalField, onRemoveGoal, onSetMilestoneTitle, onRemoveMilestone, onSetActionTitle, onRemoveAction, onCreate, onDismiss, dismissLabel = "Not quite. Keep talking" }) {
  if (goals.length === 0) {
    return <div style={{ fontSize: 12, color: MUTED, marginTop: 8 }}>Nothing left here. Try again.</div>;
  }
  return (
    <div style={{ marginTop: 8, background: SURFACE, borderRadius: 14, padding: 14, boxShadow: "0 1px 4px rgba(26,26,46,0.06)" }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: MUTED, marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.3 }}>
        {created ? "Created" : "Here's the plan"}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {goals.map((g, gi) => (
          <div key={gi} style={{ background: SURFACE, borderRadius: 12, padding: 12, boxShadow: "0 1px 4px rgba(26,26,46,0.06)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8 }}>
              <input
                value={g.title}
                disabled={created}
                onChange={(e) => onSetGoalField(gi, "title", e.target.value)}
                style={{ ...inputStyle, flex: 1, fontSize: 14, fontWeight: 700, padding: "6px 9px", background: created ? "transparent" : "#fff", border: created ? "none" : undefined }}
              />
              {!created && (
                <select
                  value={g.category}
                  onChange={(e) => onSetGoalField(gi, "category", e.target.value)}
                  style={{ ...inputStyle, fontSize: 11.5, padding: "5px 7px", width: 110 }}
                >
                  {categoryKeys.map((c) => <option key={c}>{c}</option>)}
                </select>
              )}
              {!created && goals.length > 1 && (
                <button onClick={() => onRemoveGoal(gi)} style={deleteBtn}>×</button>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {g.milestones.map((m, mj) => (
                <div key={mj} style={{ paddingLeft: 10, borderLeft: `2px solid ${BORDER}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      value={m.title}
                      disabled={created}
                      onChange={(e) => onSetMilestoneTitle(gi, mj, e.target.value)}
                      style={{ ...inputStyle, flex: 1, fontSize: 12.5, fontWeight: 600, padding: "4px 7px", background: created ? "transparent" : "#fff", border: created ? "none" : undefined }}
                    />
                    {!created && <button onClick={() => onRemoveMilestone(gi, mj)} style={deleteBtn}>×</button>}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 3 }}>
                    {(m.actions || []).map((a, aj) => (
                      <div key={aj} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ color: MUTED, fontSize: 11 }}>–</span>
                        <input
                          value={a.title}
                          disabled={created}
                          onChange={(e) => onSetActionTitle(gi, mj, aj, e.target.value)}
                          style={{ ...inputStyle, flex: 1, fontSize: 12, padding: "3px 6px", background: created ? "transparent" : "#fff", border: created ? "none" : undefined }}
                        />
                        {!created && <button onClick={() => onRemoveAction(gi, mj, aj)} style={{ ...deleteBtn, padding: "2px 6px" }}>×</button>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!created && (
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button onClick={onDismiss} style={{ ...ghostBtn, fontSize: 12.5 }}>{dismissLabel}</button>
          <button onClick={onCreate} disabled={creating} className="btn-primary" style={{ ...primaryBtn, flex: 1, fontSize: 12.5, opacity: creating ? 0.6 : 1 }}>
            {creating ? "Creating..." : `Create ${goals.length} goal${goals.length === 1 ? "" : "s"}`}
          </button>
        </div>
      )}
    </div>
  );
}
