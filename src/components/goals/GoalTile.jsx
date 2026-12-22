import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { CARD, CARD_SHADOW, INK, MUTED, PRIMARY_TEXT_ON_TINT, serifFont } from "../../lib/constants";
import FreehandIcon from "../shared/FreehandIcon";

// One hand-drawn doodle per goal (see FreehandIcon) instead of a plain generic card —
// picked deterministically from the goal's own id, not randomly, so the same goal keeps
// the same doodle across reloads; the variety comes from having several goals on the
// page at once, each drawing a different one. A goal's own category color tints it, so
// the page reads as a loose scatter of differently-colored sketches rather than one flat
// list.
const DOODLES = ["select-target-crosshair-1", "stairs-ascend", "creativity-idea-bulb", "fireworks-2", "notes-book", "calendar-grid", "synchronize-arrows", "task-list-clipboard-check", "notes-add", "alert-alarm-bell"];
const doodleFor = (id) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return DOODLES[hash % DOODLES.length];
};

// The whole tile IS the button — tapping it anywhere opens that goal's own page (see
// GoalsView's openGoalId). Deleting/renaming/editing a goal all moved to that page,
// which is also why this never shows a × — this is a glance-and-go list, the actual
// controls live one tap in.
export default function GoalTile({ goal, nextStep, onOpen }) {
  const CATEGORY_COLORS = useCategoryColors();
  const col = CATEGORY_COLORS[goal.category] || CATEGORY_COLORS.Personal;
  const allActions = goal.milestones.flatMap((m) => m.actions);
  const doneCount = allActions.filter((a) => a.done).length;
  const total = allActions.length;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const accent = col?.accent || col?.border || PRIMARY_TEXT_ON_TINT;

  return (
    <button
      onClick={onOpen}
      className="hoverable"
      style={{
        position: "relative", overflow: "hidden", textAlign: "left", width: "100%",
        display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8,
        background: CARD, borderRadius: 18, boxShadow: CARD_SHADOW, border: "none", cursor: "pointer",
        padding: "18px 20px",
      }}
    >
      {/* Loose in the corner, oversized and a touch rotated — a sketchbook doodle, not a
          centered app icon. */}
      <div style={{ position: "absolute", top: -8, right: -8, opacity: 0.14, transform: "rotate(8deg)", pointerEvents: "none" }}>
        <FreehandIcon name={doodleFor(goal.id)} size={76} color={accent} />
      </div>
      <div style={{ fontSize: 10, fontWeight: 600, color: INK, textTransform: "uppercase", letterSpacing: 0.3 }}>{goal.category}</div>
      <div style={{ fontFamily: serifFont, fontSize: 20, fontWeight: 500, color: INK, letterSpacing: -0.2, maxWidth: "88%" }}>{goal.title}</div>
      <div style={{ fontSize: 12.5, color: MUTED, maxWidth: "88%" }}>
        {nextStep ? <>Next: <span style={{ color: INK, fontWeight: 500 }}>{nextStep.actionTitle}</span></> : total > 0 ? "All done — nice." : "No milestones yet"}
      </div>
      {total > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", marginTop: 2 }}>
          <div style={{ flex: 1, height: 5, borderRadius: 3, background: "var(--track, #DDE1EE)", overflow: "hidden" }}>
            <div style={{ height: "100%", width: `${pct}%`, background: accent, borderRadius: 3 }} />
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 600, color: MUTED, flexShrink: 0 }}>{pct}%</div>
        </div>
      )}
    </button>
  );
}
