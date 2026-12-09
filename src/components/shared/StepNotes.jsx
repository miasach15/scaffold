import { MUTED } from "../../lib/constants";
import Checkbox from "./Checkbox";

// A session's notes can be several comma-joined micro-steps (see groupItemsByDate) when
// more than one landed on the same work day. Every one of them is a real thing due
// TODAY, so every one of them always shows — none of it waits behind a click, since
// hiding it would mean finishing "Next: X" quietly reveals more work that was there all
// along, which reads as the app hiding things rather than helping. Wherever a task's
// steps show up (Dashboard, Education, Tasks, the focus timer), it's this same
// component.
const stepParts = (notes, title) => {
  if (!notes) return [];
  return notes.split(",").map((s) => s.trim()).filter(Boolean).filter((p) => p.toLowerCase() !== (title || "").toLowerCase());
};

export default function StepNotes({ notes, title, taskId, checkedSteps, onCheckOffStep, color, fontSize = 11.5, align }) {
  const parts = stepParts(notes, title);
  // Crossing one off removes it from the list entirely rather than leaving it behind
  // struck through — once it's done, it's not part of "what's left" anymore. checkedSteps
  // is the task's own real, synced column (see App.jsx's requestNoteStepDone) — the same
  // immediate-commit-plus-undo treatment as every other mini-step check-off in the app, so
  // it follows the task to another device or reload instead of staying stuck there.
  const checked = checkedSteps || [];
  const remaining = parts.filter((p) => !checked.includes(p));
  if (remaining.length === 0) return null;
  const baseColor = color || MUTED;

  const toggle = (part) => {
    if (!taskId || !onCheckOffStep) return;
    onCheckOffStep(part);
  };

  return (
    <div style={{ marginTop: 1, textAlign: align }}>
      <div style={{ fontSize, color: baseColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Next: {remaining[0]}</div>
      {remaining.length > 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4, paddingLeft: align === "center" ? 0 : 15, textAlign: "left" }}>
          {remaining.slice(1).map((p, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: align === "center" ? "center" : "flex-start" }}>
              {taskId && (
                <Checkbox checked={false} onClick={(e) => { e.stopPropagation(); toggle(p); }} color={{ border: baseColor }} size={12} />
              )}
              <span style={{ fontSize: fontSize - 0.5, color: MUTED }}>{p}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
