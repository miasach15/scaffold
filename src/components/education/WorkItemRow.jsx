import { useState } from "react";
import { Pencil } from "lucide-react";
import { deleteBtn, ghostBtn } from "../../lib/styles";
import Checkbox from "../shared/Checkbox";
import WorkTitle from "../shared/WorkTitle";
import StepNotes from "../shared/StepNotes";
import { FIELD_TINT, INK } from "../../lib/constants";

export default function WorkItemRow({ item }) {
  const col = item.col;
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Checkbox's own pop/tick only plays on a real false→true flip of `checked` —
  // item.onToggleDone can resolve to just crossing off a bundled note step instead of
  // actually setting item.done (see EducationView's own onToggleDone), which never
  // touches `checked` at all. This fakes that one flip locally so the tap always visibly
  // "took," then commits the real toggle once the pop's had a moment to play.
  const [popping, setPopping] = useState(false);
  const handleToggle = () => {
    if (popping) return;
    if (item.done) { item.onToggleDone(); return; } // unchecking stays instant
    setPopping(true);
    setTimeout(() => { item.onToggleDone(); setPopping(false); }, 300);
  };
  return (
    <div className="hoverable" style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 14, marginBottom: 10, background: FIELD_TINT, border: "none" }}>
      <Checkbox
        checked={item.done || popping}
        onClick={handleToggle}
        color={col}
        title={item.onFocus ? "Marks today's session done, not the whole assignment" : undefined}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        {item.onFocus ? (
          <button onClick={item.onFocus} style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: "none", padding: 0, fontSize: 13.5, textDecoration: item.done ? "line-through" : "none", opacity: item.done ? 0.5 : 1, color: INK }}><WorkTitle title={item.title} mutedColor="#93A0AD" /></button>
        ) : (
          <div style={{ fontSize: 13.5, textDecoration: item.done ? "line-through" : "none", opacity: item.done ? 0.5 : 1 }}><WorkTitle title={item.title} mutedColor="#93A0AD" /></div>
        )}
        {item.onFocus ? (
          <StepNotes notes={item.subtitle} title={item.title} taskId={item.id} checkedSteps={item.checkedSteps} onCheckOffStep={item.onCheckOffNoteStep} color="#93A0AD" fontSize={10.5} />
        ) : (
          item.subtitle && <div style={{ fontSize: 10.5, color: "#93A0AD" }}>{item.subtitle}</div>
        )}
      </div>
      {item.timeLabel && <div style={{ fontSize: 10.5, color: "#93A0AD", whiteSpace: "nowrap" }}>{item.timeLabel}</div>}
      {confirmDelete ? (
        <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
          <button onClick={() => item.onRemove("one")} style={{ ...ghostBtn, fontSize: 10.5, padding: "4px 8px" }}>This one</button>
          <button onClick={() => item.onRemove("following")} style={{ ...ghostBtn, fontSize: 10.5, padding: "4px 8px" }}>+ following</button>
          <button onClick={() => setConfirmDelete(false)} title="Cancel" style={{ background: "none", border: "none", cursor: "pointer", color: "#93A0AD", fontSize: 14, padding: "0 2px" }}>×</button>
        </div>
      ) : (
        <>
          {item.onEditSteps && (
            <button
              onClick={item.onEditSteps}
              title="Edit this assignment's steps"
              style={{ background: "none", border: "none", cursor: "pointer", color: "#B4BCC5", padding: 4, display: "flex", flexShrink: 0 }}
            >
              <Pencil size={13} strokeWidth={2.2} />
            </button>
          )}
          <button onClick={() => (item.hasFollowing ? setConfirmDelete(true) : item.onRemove("one"))} className="btn-delete" style={deleteBtn}>×</button>
        </>
      )}
    </div>
  );
}
