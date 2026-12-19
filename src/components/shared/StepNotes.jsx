import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { MUTED } from "../../lib/constants";
import { remainingNoteSteps } from "../../lib/stepNotes";
import Checkbox from "./Checkbox";

// A session's notes can be several comma-joined micro-steps (see groupItemsByDate) when
// more than one landed on the same work day. "Next: X" always shows on its own — that's
// the one thing to actually act on right now. The rest, when there is more, sits behind
// a small expand toggle rather than always showing: collapsed by default, not hidden —
// a count right there on the toggle ("+11 more") and one click away, so finishing "Next:
// X" never surfaces work nobody knew was coming, it's just not all laid out unasked for.
// Wherever a task's steps show up (Dashboard, Education, Tasks, the focus timer), it's
// this same component.
export default function StepNotes({ notes, title, taskId, checkedSteps, onCheckOffStep, color, fontSize = 11.5, align }) {
  const [expanded, setExpanded] = useState(false);
  // Checkbox's own pop/tick/burst only plays on a real false→true flip of its `checked`
  // prop — a part here never actually reaches `checked` once it's crossed off (it just
  // leaves the list), so without this it looked like tapping one did nothing at all,
  // even though it genuinely saved. This fakes that one flip locally, then commits the
  // real check-off only once the pop has had a moment to play, same ~300ms as Checkbox's
  // own animation.
  const [poppingPart, setPoppingPart] = useState(null);
  // Crossing one off removes it from the list entirely rather than leaving it behind
  // struck through — once it's done, it's not part of "what's left" anymore. checkedSteps
  // is the task's own real, synced column (see App.jsx's requestNoteStepDone) — the same
  // immediate-commit-plus-undo treatment as every other mini-step check-off in the app, so
  // it follows the task to another device or reload instead of staying stuck there.
  const remaining = remainingNoteSteps(notes, title, checkedSteps);
  if (remaining.length === 0) return null;
  const baseColor = color || MUTED;

  const toggle = (part) => {
    if (!taskId || !onCheckOffStep || poppingPart) return;
    setPoppingPart(part);
    setTimeout(() => {
      onCheckOffStep(part);
      setPoppingPart(null);
    }, 300);
  };

  return (
    <div style={{ marginTop: 1, textAlign: align }}>
      <div style={{ fontSize, color: baseColor, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Next: {remaining[0]}</div>
      {remaining.length > 1 && (
        <button
          onClick={(e) => { e.stopPropagation(); setExpanded((x) => !x); }}
          style={{
            display: "flex", alignItems: "center", gap: 3, marginTop: 3, background: "none", border: "none", padding: 0, cursor: "pointer",
            fontSize: fontSize - 0.5, color: MUTED, justifyContent: align === "center" ? "center" : "flex-start", width: align === "center" ? "100%" : "auto",
          }}
        >
          {expanded ? <ChevronDown size={11} strokeWidth={2.3} /> : <ChevronRight size={11} strokeWidth={2.3} />}
          {expanded ? "Hide steps" : `+${remaining.length - 1} more`}
        </button>
      )}
      {expanded && remaining.length > 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4, paddingLeft: align === "center" ? 0 : 15, textAlign: "left" }}>
          {remaining.slice(1).map((p, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: align === "center" ? "center" : "flex-start" }}>
              {taskId && (
                <Checkbox checked={poppingPart === p} onClick={(e) => { e.stopPropagation(); toggle(p); }} color={{ border: baseColor }} size={12} />
              )}
              <span style={{ fontSize: fontSize - 0.5, color: MUTED }}>{p}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
