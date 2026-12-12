import { useState } from "react";
import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { decimalToTimeInput, decimalToTimeLabel, formatShortDate, timeToDecimal } from "../../lib/dateHelpers";
import { deleteBtn, inputStyle, noTypeDateProps } from "../../lib/styles";
import Checkbox from "../shared/Checkbox";
import UrgencyBadge from "../shared/UrgencyBadge";
import TaskRow from "./TaskRow";
import { FIELD_TINT, INK } from "../../lib/constants";

// A "break it down" task collapses to one row here — the Tasks list should show one
// task, not one row per day you're working on it. Click to expand and see (and check
// off) the individual steps, each still showing its own date. The overall due date/time
// is its own click target (not the expand toggle) — click it to change it, same native
// date/time inputs every other due-date editor in the app uses; the not-done steps
// automatically reflow to the new date (see TasksView's reflowGroupDueDate). The × here
// (onRemoveGroup) deletes every one of this project's steps at once — before this, the
// only way to get rid of the whole thing was expanding it and deleting each step one by
// one, which `onRemove` (passed down into each expanded TaskRow) still does for a single
// step on its own.
export default function GroupedTaskRow({ groupTitle, groupDueDate, groupDueStart, remainingItems, doneCount, total, onToggleDone, onCheckOffStep, onCheckOffNoteStep, onSetCategory, onRemove, onRemoveGroup, onOpenDetail, onOpenFocus, onSetDate, onSetStart, onSetGroupDeadline, onAddStep }) {
  const CATEGORY_COLORS = useCategoryColors();
  const [expanded, setExpanded] = useState(false);
  const [editingDue, setEditingDue] = useState(false);
  const category = remainingItems[0]?.category || "Personal";
  const col = CATEGORY_COLORS[category] || CATEGORY_COLORS.Personal;
  const allDone = doneCount >= total;

  return (
    <div>
      <div
        className="hoverable"
        style={{
          display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 14, width: "100%",
          background: FIELD_TINT, border: "none",
        }}
      >
        <button
          onClick={() => setExpanded((x) => !x)}
          className="expand-toggle"
          style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, minWidth: 0, background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer" }}
        >
          {expanded ? <ChevronDown size={15} strokeWidth={2.3} color="#93A0AD" /> : <ChevronRight size={15} strokeWidth={2.3} color="#93A0AD" />}
          <div style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 500, color: INK, textDecoration: allDone ? "line-through" : "none", opacity: allDone ? 0.5 : 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{groupTitle}</div>
        </button>
        {onSetGroupDeadline && editingDue ? (
          <div
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingDue(false); }}
            style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <input
              type="date"
              autoFocus
              value={groupDueDate || ""}
              onChange={(e) => e.target.value && onSetGroupDeadline(e.target.value, groupDueStart)}
              {...noTypeDateProps}
              style={{ ...inputStyle, width: 130, fontSize: 11.5, padding: "3px 6px" }}
            />
            <input
              type="time"
              value={decimalToTimeInput(groupDueStart)}
              onChange={(e) => onSetGroupDeadline(groupDueDate, e.target.value ? timeToDecimal(e.target.value) : null)}
              title="Optional: a specific time it's due"
              style={{ ...inputStyle, width: 96, fontSize: 11.5, padding: "3px 6px" }}
            />
          </div>
        ) : (
          groupDueDate && !allDone && (
            <button
              onClick={() => setEditingDue(true)}
              title={`${formatShortDate(groupDueDate)}${groupDueStart != null ? ` · ${decimalToTimeLabel(groupDueStart)}` : ""} (click to change)`}
              style={{ background: "none", border: "none", padding: 0, cursor: onSetGroupDeadline ? "pointer" : "default", display: "inline-flex" }}
              disabled={!onSetGroupDeadline}
            >
              <UrgencyBadge iso={groupDueDate} done={false} leadDays={2} />
            </button>
          )
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
          <div style={{ width: 40, height: 4, borderRadius: 2, background: "#EDEDED", overflow: "hidden" }}>
            <div style={{ width: `${Math.round((doneCount / total) * 100)}%`, height: "100%", background: col.accent || col.border, borderRadius: 2 }} />
          </div>
          <div style={{ fontSize: 11, color: "#93A0AD", whiteSpace: "nowrap" }}>{doneCount}/{total} steps</div>
        </div>
        {onRemoveGroup && (
          <button onClick={onRemoveGroup} title="Delete this whole task, every step included" className="btn-delete" style={deleteBtn}>×</button>
        )}
      </div>
      {expanded && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4, marginLeft: 22 }}>
          {// remainingItems is already sorted by date, so two steps forced onto the same
          // day (only ever happens when there genuinely isn't a free day left for one of
          // them — see distributeDatesByLoad) always land adjacent here. Shown as ONE row
          // with the rest as small checkable sub-lines underneath, never a second
          // full-chrome row for the same assignment on the same day.
          remainingItems.reduce((groups, t) => {
            const last = groups[groups.length - 1];
            if (last && t.date && t.date === last.lead.date) last.extra.push(t);
            else groups.push({ lead: t, extra: [] });
            return groups;
          }, []).map(({ lead, extra }) => (
            <div key={lead.id}>
              <TaskRow
                t={lead}
                // Checking off one of an assignment's own steps gets the same undo window
                // as a delete (see App.jsx's requestStepDone) instead of committing the
                // instant it's tapped — unchecking one back off (done -> not done) stays
                // instant, same as ever, since there's nothing to protect there.
                onToggleDone={(id, done) => (done && onCheckOffStep ? onCheckOffStep(id) : onToggleDone(id, done))}
                onCheckOffNoteStep={onCheckOffNoteStep}
                onSetCategory={onSetCategory}
                onRemove={onRemove}
                onOpenDetail={onOpenDetail}
                onOpenFocus={onOpenFocus}
                onSetDate={onSetDate}
                onSetStart={onSetStart}
                showDate
              />
              {extra.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 2, paddingLeft: 15 }}>
                  {extra.map((s) => (
                    <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <Checkbox
                        checked={false}
                        onClick={() => (onCheckOffStep ? onCheckOffStep(s.id) : onToggleDone(s.id, true))}
                        color={{ border: col.accent || col.border }}
                        size={12}
                      />
                      <span style={{ fontSize: 12.5, color: "#5B6572", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.notes || s.title}</span>
                      {onRemove && <button onClick={() => onRemove(s.id)} title="Remove this step" className="btn-delete" style={{ ...deleteBtn, flexShrink: 0 }}>×</button>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {onAddStep && (
            <button
              onClick={onAddStep}
              className="hoverable"
              style={{
                display: "inline-flex", alignItems: "center", gap: 5, alignSelf: "flex-start", background: FIELD_TINT, border: "none",
                borderRadius: 10, padding: "5px 11px 5px 8px", fontSize: 11.5, fontWeight: 600, color: "#7B8794", cursor: "pointer", marginTop: 2,
              }}
            >
              <Plus size={12} strokeWidth={2.5} /> Add step
            </button>
          )}
        </div>
      )}
    </div>
  );
}
