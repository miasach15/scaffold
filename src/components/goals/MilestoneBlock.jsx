import { useState } from "react";
import { ChevronUp, ChevronDown, Play } from "lucide-react";
import { decimalToTimeInput, decimalToTimeLabel, formatShortDate, timeToDecimal } from "../../lib/dateHelpers";
import { inputStyle, noTypeDateProps } from "../../lib/styles";
import { FIELD_TINT, INK, MUTED, PRIMARY_DARK, PRIMARY_TEXT_ON_TINT, SURFACE } from "../../lib/constants";
import { deleteBtn, ghostBtn } from "../../lib/styles";
import Checkbox from "../shared/Checkbox";
import UrgencyBadge from "../shared/UrgencyBadge";

// A settled/done milestone gets the calm blue border (same brand accent as the outer
// goal card); the still-active one gets a neutral border with a thicker ink-tinted
// left edge instead — a "you are here" marker, matched to the Figma reference.
const CURRENT_BORDER = "rgba(26,26,46,0.2)";
// The milestone checkbox is a fixed ink color when checked (a "settled" marker,
// distinct from category color) — action checkboxes below stay category-colored,
// matching how Checkbox is used everywhere else in the app.
const INK_CHECK_COLOR = { border: INK };

// Thin inline bar + percentage, matched to the goal header's CompletionRing — same
// fixed brand accent, so "how done is this" reads consistently at both levels.
function MiniProgressBar({ pct }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
      <div style={{ width: 56, height: 5, borderRadius: 3, background: "var(--track, #DDE1EE)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: "100%", background: PRIMARY_DARK, borderRadius: 3, transform: `scaleX(${pct / 100})`, transformOrigin: "left", transition: "transform .2s" }} />
      </div>
      <div style={{ fontSize: 10.5, fontWeight: 600, color: PRIMARY_TEXT_ON_TINT, width: 28, textAlign: "right" }}>{pct}%</div>
    </div>
  );
}

export default function MilestoneBlock({ milestone, col, onAddAction, onMoveAction, onSetActionDone, onRemoveAction, onRemoveMilestone, onRenameMilestone, onSetMilestoneDueDate, onRenameAction, onSetActionDueDate, onRegenerateMilestone, onOpenFocus }) {
  const [actionTitle, setActionTitle] = useState("");
  const [actionDate, setActionDate] = useState("");
  const [editingMilestone, setEditingMilestone] = useState(false);
  const [milestoneDraft, setMilestoneDraft] = useState(milestone.title);
  const [editingActionId, setEditingActionId] = useState(null);
  const [actionDraft, setActionDraft] = useState("");
  const [editingDateId, setEditingDateId] = useState(null);
  const [editingMilestoneDate, setEditingMilestoneDate] = useState(false);
  // "Improve with AI" — same optional "what should be different" box as the one-at-a-
  // time goal builder's own "Try again" (see GoalsView/MilestoneBuilderCard), just
  // reachable on a milestone that's already part of a real, already-created goal.
  const [showAIRow, setShowAIRow] = useState(false);
  const [aiFeedback, setAiFeedback] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState(null);
  const done = milestone.actions.filter((a) => a.done).length;
  const total = milestone.actions.length;
  const milestoneDone = total > 0 && done === total;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  const regenerate = async () => {
    if (aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    const result = await onRegenerateMilestone(aiFeedback);
    setAiLoading(false);
    if (result?.ok) {
      setShowAIRow(false);
      setAiFeedback("");
    } else {
      setAiError(result?.error || "Couldn't reach the planner.");
    }
  };

  const addAction = () => {
    if (!actionTitle.trim()) return;
    onAddAction(actionTitle.trim(), actionDate);
    setActionTitle(""); setActionDate("");
  };

  const startEditMilestone = () => {
    setMilestoneDraft(milestone.title);
    setEditingMilestone(true);
  };
  const saveMilestone = () => {
    if (milestoneDraft.trim() && milestoneDraft.trim() !== milestone.title) onRenameMilestone(milestoneDraft);
    setEditingMilestone(false);
  };

  const startEditAction = (a) => {
    setActionDraft(a.title);
    setEditingActionId(a.id);
  };
  const saveAction = (a) => {
    if (actionDraft.trim() && actionDraft.trim() !== a.title) onRenameAction(a.id, actionDraft);
    setEditingActionId(null);
  };

  // Clicking the milestone's own checkbox is a shortcut for "mark the whole thing
  // done/undone" — it flips every action underneath at once, on top of (not instead
  // of) checking actions off one at a time below.
  const toggleAll = () => {
    if (total === 0) return;
    const next = !milestoneDone;
    milestone.actions.forEach((a) => { if (a.done !== next) onSetActionDone(a.id, next); });
  };

  return (
    <div
      style={{
        borderRadius: 14, padding: "12px 14px", background: SURFACE,
        border: `1px solid ${milestoneDone ? PRIMARY_DARK + "40" : CURRENT_BORDER}`,
        borderLeftWidth: milestoneDone ? 1 : 3,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6, flexWrap: "wrap", rowGap: 6 }}>
        {total > 0 ? (
          <div title={milestoneDone ? "Mark all not done" : "Mark all done"}>
            <Checkbox checked={milestoneDone} onClick={toggleAll} color={INK_CHECK_COLOR} />
          </div>
        ) : (
          <div style={{ width: 18, height: 18, borderRadius: 5, border: "1.5px solid var(--check-border, #D1D5DB)", flexShrink: 0 }} />
        )}
        {editingMilestone ? (
          <input
            autoFocus
            value={milestoneDraft}
            onChange={(e) => setMilestoneDraft(e.target.value)}
            onBlur={saveMilestone}
            onKeyDown={(e) => {
              if (e.key === "Enter") saveMilestone();
              if (e.key === "Escape") setEditingMilestone(false);
            }}
            style={{ ...inputStyle, flex: "1 1 140px", minWidth: 0, fontSize: 14, fontWeight: 600, padding: "3px 6px" }}
          />
        ) : (
          <div
            onClick={startEditMilestone}
            title="Click to edit"
            style={{
              flex: "1 1 140px", fontSize: 14, fontWeight: 600, cursor: "text",
              color: milestoneDone ? PRIMARY_TEXT_ON_TINT : INK,
              textDecoration: milestoneDone ? "line-through" : "none", opacity: milestoneDone ? 0.75 : 1,
            }}
          >
            {milestone.title}
          </div>
        )}
        {editingMilestoneDate ? (
          <div
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingMilestoneDate(false); }}
            style={{ display: "flex", gap: 4 }}
          >
            <input
              type="date"
              autoFocus
              value={milestone.dueDate || ""}
              onChange={(e) => onSetMilestoneDueDate(e.target.value, milestone.dueStart)}
              {...noTypeDateProps}
              style={{ ...inputStyle, width: 124, fontSize: 11.5, padding: "3px 6px" }}
            />
            <input
              type="time"
              value={decimalToTimeInput(milestone.dueStart)}
              onChange={(e) => onSetMilestoneDueDate(milestone.dueDate, e.target.value ? timeToDecimal(e.target.value) : null)}
              title="Optional: a specific time it's due (shows timed on Calendar instead of in the all-day row)"
              style={{ ...inputStyle, width: 100, fontSize: 11.5, padding: "3px 6px" }}
            />
          </div>
        ) : milestone.dueDate ? (
          <div onClick={() => setEditingMilestoneDate(true)} title={`${formatShortDate(milestone.dueDate)} (click to change)`} style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
            <UrgencyBadge iso={milestone.dueDate} done={milestoneDone} leadDays={2} />
            {milestone.dueStart != null && <span style={{ fontSize: 11, color: MUTED }}>{decimalToTimeLabel(milestone.dueStart)}</span>}
          </div>
        ) : (
          <button onClick={() => setEditingMilestoneDate(true)} title="Set a target date: this will auto-fill dates for actions below" style={{ background: "none", border: "none", cursor: "pointer", fontSize: 10.5, color: MUTED, fontWeight: 500, whiteSpace: "nowrap", padding: 0 }}>+ target date</button>
        )}
        {total > 0 && <MiniProgressBar pct={pct} />}
        {onRegenerateMilestone && (
          <button
            onClick={() => setShowAIRow((x) => !x)}
            title="Ask AI to redo this milestone's not-done actions"
            style={{ display: "flex", alignItems: "center", gap: 4, background: showAIRow ? FIELD_TINT : "none", border: "none", borderRadius: 8, padding: "3px 7px", cursor: "pointer", fontSize: 10.5, fontWeight: 600, color: "#7B8794" }}
          >
            AI
          </button>
        )}
        <button onClick={onRemoveMilestone} className="btn-delete" style={deleteBtn}>×</button>
      </div>
      {showAIRow && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10, paddingLeft: 28 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <input
              value={aiFeedback}
              disabled={aiLoading}
              onChange={(e) => setAiFeedback(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && regenerate()}
              placeholder="What should be different? (optional)"
              style={{ ...inputStyle, flex: "1 1 160px", minWidth: 0, fontSize: 12, padding: "6px 8px" }}
            />
            <button onClick={regenerate} disabled={aiLoading} style={{ ...ghostBtn, fontSize: 12, padding: "6px 10px", opacity: aiLoading ? 0.6 : 1 }}>
              {aiLoading ? "Working on it..." : "Regenerate"}
            </button>
          </div>
          {/* Only the not-done actions below actually get replaced — see
              regenerateMilestoneWithAI — so this is safe to run even with some of this
              milestone's own actions already checked off. */}
          {done > 0 && <div style={{ fontSize: 10.5, color: MUTED }}>The {done} already checked off stay as they are.</div>}
          {aiError && <div style={{ fontSize: 11.5, color: "#B03A3A" }}>{aiError}</div>}
        </div>
      )}
      {milestone.actions.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 8, paddingLeft: 28 }}>
          {milestone.actions.map((a, i) => (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", rowGap: 4 }}>
              <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
                <button
                  onClick={() => onMoveAction(a.id, "up")}
                  disabled={i === 0}
                  title="Move up"
                  style={{ background: "none", border: "none", cursor: i === 0 ? "default" : "pointer", padding: 0, color: i === 0 ? "var(--check-border, #D1D5DB)" : MUTED, display: "flex", lineHeight: 0 }}
                >
                  <ChevronUp size={11} strokeWidth={2.5} />
                </button>
                <button
                  onClick={() => onMoveAction(a.id, "down")}
                  disabled={i === milestone.actions.length - 1}
                  title="Move down"
                  style={{ background: "none", border: "none", cursor: i === milestone.actions.length - 1 ? "default" : "pointer", padding: 0, color: i === milestone.actions.length - 1 ? "var(--check-border, #D1D5DB)" : MUTED, display: "flex", lineHeight: 0 }}
                >
                  <ChevronDown size={11} strokeWidth={2.5} />
                </button>
              </div>
              <Checkbox checked={a.done} onClick={() => onSetActionDone(a.id, !a.done)} color={col} />
              {editingActionId === a.id ? (
                <input
                  autoFocus
                  value={actionDraft}
                  onChange={(e) => setActionDraft(e.target.value)}
                  onBlur={() => saveAction(a)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveAction(a);
                    if (e.key === "Escape") setEditingActionId(null);
                  }}
                  style={{ ...inputStyle, flex: 1, minWidth: 0, fontSize: 13, padding: "3px 6px" }}
                />
              ) : (
                <div
                  onClick={() => startEditAction(a)}
                  title="Click to edit"
                  style={{ flex: 1, fontSize: 12.5, color: a.done ? MUTED : INK, textDecoration: a.done ? "line-through" : "none", opacity: a.done ? 0.7 : 1, cursor: "text" }}
                >
                  {a.title}
                </div>
              )}
              {editingDateId === a.id ? (
                <input
                  type="date"
                  autoFocus
                  value={a.dueDate || ""}
                  onChange={(e) => { onSetActionDueDate(a.id, e.target.value); setEditingDateId(null); }}
                  onBlur={() => setEditingDateId(null)}
                  {...noTypeDateProps}
                  style={{ ...inputStyle, width: 124, fontSize: 11.5, padding: "3px 6px" }}
                />
              ) : a.dueDate ? (
                <div onClick={() => setEditingDateId(a.id)} title={`${formatShortDate(a.dueDate)} (click to change)`} style={{ cursor: "pointer" }}>
                  <UrgencyBadge iso={a.dueDate} done={a.done} leadDays={2} />
                </div>
              ) : (
                <button onClick={() => setEditingDateId(a.id)} style={{ background: "none", border: "none", cursor: "pointer", fontSize: 10.5, color: MUTED, fontWeight: 500, whiteSpace: "nowrap", padding: 0 }}>+ date</button>
              )}
              {onOpenFocus && !a.done && (
                <button onClick={() => onOpenFocus(a.id, a.title)} title="Start a focus session on this" style={{ background: "none", border: "none", cursor: "pointer", padding: 2, color: MUTED, display: "flex" }}>
                  <Play size={12} strokeWidth={2.2} />
                </button>
              )}
              <button onClick={() => onRemoveAction(a.id)} className="btn-delete" style={deleteBtn}>×</button>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 6, paddingLeft: 28, flexWrap: "wrap", rowGap: 6 }}>
        <input placeholder="Next action..." value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} style={{ ...inputStyle, flex: "1 1 140px", minWidth: 0, fontSize: 12.5, padding: "6px 8px" }} onKeyDown={(e) => e.key === "Enter" && addAction()} />
        <input type="date" value={actionDate} onChange={(e) => setActionDate(e.target.value)} {...noTypeDateProps} style={{ ...inputStyle, width: 124, fontSize: 12.5, padding: "6px 8px" }} />
        <button onClick={addAction} style={{ ...ghostBtn, fontSize: 12, padding: "6px 10px" }}>Add</button>
      </div>
    </div>
  );
}
