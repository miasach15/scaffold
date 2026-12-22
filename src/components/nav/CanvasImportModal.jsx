import { useState } from "react";
import { formatShortDate } from "../../lib/dateHelpers";
import { FIELD_TINT, INK, MUTED, SURFACE } from "../../lib/constants";
import { ghostBtn, inputStyle, modalStyle, overlayStyle, primaryBtn } from "../../lib/styles";
import Checkbox from "../shared/Checkbox";
import ModalPortal from "../shared/ModalPortal";
import PhotoPicker from "../shared/PhotoPicker";

// Review step between fetching Canvas assignments/quizzes (see App.jsx's syncCanvas)
// and actually creating anything — nothing here commits until "Import selected" is
// pressed. Four things it exists specifically to catch before they happen silently:
// Canvas's own "assignment" label covering plenty of announcements/reading reminders
// with nothing to actually submit (uncheck those), a Canvas course name not matching
// whatever that class is already called here (fix the one subject field per course,
// not per item), there being no single "how often" that fits every item (one shared
// default schedule for Assignments, one for Assessments — only as a FALLBACK, not
// forced on everything), and different assignments genuinely needing to be broken
// down differently rather than all getting the same flat schedule — "Break down with
// AI" per item (Assignment only, same restriction Education's own add form already
// has) takes whatever's pasted into its own details box and plans THAT one
// individually, same generate-assignment-plan call a manual add already uses.
export default function CanvasImportModal({ items, knownSubjects, onConfirm, onCancel, importing }) {
  // Grouped by the Canvas course name each item actually came in with — stable even as
  // she edits a group's subject override, since the grouping key is the ORIGINAL value,
  // not whatever she changes it to.
  const [groups, setGroups] = useState(() => {
    const byCourse = new Map();
    items.forEach((it) => {
      const key = it.subject || "No course";
      if (!byCourse.has(key)) byCourse.set(key, { key, subject: it.subject || "", items: [] });
      byCourse.get(key).items.push({ ...it, selected: true });
    });
    return Array.from(byCourse.values());
  });
  const [assignmentWorkDays, setAssignmentWorkDays] = useState("everyday");
  const [assessmentWorkDays, setAssessmentWorkDays] = useState(3);

  const setGroupSubject = (key, subject) => setGroups((gs) => gs.map((g) => (g.key !== key ? g : { ...g, subject })));
  const setItem = (key, externalId, patch) =>
    setGroups((gs) => gs.map((g) => (g.key !== key ? g : { ...g, items: g.items.map((it) => (it.externalId !== externalId ? it : { ...it, ...(typeof patch === "function" ? patch(it) : patch) })) })));
  const toggleAllInGroup = (key, selected) =>
    setGroups((gs) => gs.map((g) => (g.key !== key ? g : { ...g, items: g.items.map((it) => ({ ...it, selected })) })));

  const totalSelected = groups.reduce((n, g) => n + g.items.filter((it) => it.selected).length, 0);

  const confirm = () => {
    const reviewed = groups.flatMap((g) => g.items.map((it) => ({ ...it, subject: g.subject })));
    onConfirm(reviewed, assignmentWorkDays, assessmentWorkDays);
  };

  return (
    <ModalPortal>
      <div className="sheet-overlay" style={overlayStyle} onClick={importing ? undefined : onCancel}>
        <div className="sheet-surface" style={{ ...modalStyle, width: 480, maxHeight: "84dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 2 }}>Review what Canvas found</div>
          <div style={{ fontSize: 12.5, color: MUTED, marginBottom: 16 }}>
            Nothing's created yet. Uncheck anything that isn't real work, fix a class name if Canvas called it something different here, and pick how often to work on these — or break one down with AI instead if it needs its own plan.
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 16 }}>
            {groups.map((g) => (
              <div key={g.key} style={{ background: FIELD_TINT, borderRadius: 12, padding: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                  <input
                    list="canvas-known-subjects"
                    value={g.subject}
                    onChange={(e) => setGroupSubject(g.key, e.target.value)}
                    style={{ ...inputStyle, flex: "1 1 140px", minWidth: 0, fontSize: 13, fontWeight: 600, padding: "5px 8px" }}
                  />
                  <button
                    onClick={() => toggleAllInGroup(g.key, !g.items.every((it) => it.selected))}
                    style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 11, color: MUTED, textDecoration: "underline" }}
                  >
                    {g.items.every((it) => it.selected) ? "Uncheck all" : "Check all"}
                  </button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {g.items.map((it) => (
                    <div key={it.externalId} style={{ opacity: it.selected ? 1 : 0.5 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <Checkbox checked={it.selected} onClick={() => setItem(g.key, it.externalId, { selected: !it.selected })} color={{ border: INK }} size={15} />
                        <input
                          value={it.title}
                          disabled={!it.selected}
                          onChange={(e) => setItem(g.key, it.externalId, { title: e.target.value })}
                          style={{ ...inputStyle, flex: "1 1 160px", minWidth: 0, fontSize: 12.5, padding: "4px 7px", background: SURFACE }}
                        />
                        <select
                          value={it.type}
                          disabled={!it.selected}
                          onChange={(e) => setItem(g.key, it.externalId, { type: e.target.value, useAI: e.target.value === "Assignment" ? it.useAI : false })}
                          style={{ ...inputStyle, width: 94, fontSize: 11.5, padding: "4px 5px", background: SURFACE }}
                        >
                          <option value="Assignment">Assignment</option>
                          <option value="Assessment">Test/quiz</option>
                          <option value="Homework">Homework</option>
                        </select>
                        <div style={{ fontSize: 10.5, color: MUTED, whiteSpace: "nowrap" }}>{formatShortDate(it.dueDate)}</div>
                      </div>
                      {/* AI breakdown only ever applies to a real multi-step Assignment —
                          same restriction Education's own add form already has (a test's
                          schedule is the cram-before-it ramp, not a breakdown; homework
                          is one plain reminder, nothing to break down). */}
                      {it.type === "Assignment" && it.selected && (
                        <div style={{ marginLeft: 23, marginTop: 4 }}>
                          <button
                            onClick={() => setItem(g.key, it.externalId, { useAI: !it.useAI })}
                            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 10.5, color: MUTED, textDecoration: "underline" }}
                          >
                            {it.useAI ? "Use the schedule below instead" : "Break down with AI instead"}
                          </button>
                          {it.useAI && (
                            <>
                            <textarea
                              value={it.details || ""}
                              onChange={(e) => setItem(g.key, it.externalId, { details: e.target.value })}
                              placeholder="Paste the assignment sheet or describe what's involved — the more detail, the better the steps."
                              rows={2}
                              style={{ ...inputStyle, width: "100%", resize: "vertical", marginTop: 4, fontSize: 11.5, padding: "6px 8px", background: SURFACE }}
                            />
                            <PhotoPicker
                              photos={it.photos || []}
                              onChange={(update) => setItem(g.key, it.externalId, (cur) => ({ photos: update(cur.photos || []) }))}
                              disabled={importing}
                            />
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <datalist id="canvas-known-subjects">
            {(knownSubjects || []).map((s) => <option key={s} value={s} />)}
          </datalist>

          <div style={{ fontSize: 11, color: MUTED, marginBottom: 6 }}>Default schedule — skipped by anything broken down with AI above:</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16, fontSize: 12.5 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ color: MUTED, minWidth: 150 }}>Work on assignments</span>
              <select value={assignmentWorkDays} onChange={(e) => setAssignmentWorkDays(e.target.value === "everyday" ? "everyday" : Number(e.target.value))} style={{ ...inputStyle, flex: 1, fontSize: 12.5, padding: "6px 8px" }}>
                <option value="everyday">Every day until due</option>
                <option value={1}>1 session</option>
                <option value={2}>2 sessions</option>
                <option value={3}>3 sessions</option>
                <option value={5}>5 sessions</option>
              </select>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ color: MUTED, minWidth: 150 }}>Study for tests/quizzes</span>
              <select value={assessmentWorkDays} onChange={(e) => setAssessmentWorkDays(Number(e.target.value))} style={{ ...inputStyle, flex: 1, fontSize: 12.5, padding: "6px 8px" }}>
                <option value={1}>1 session</option>
                <option value={2}>2 sessions</option>
                <option value={3}>3 sessions</option>
                <option value={5}>5 sessions</option>
              </select>
            </div>
            {/* Homework has no schedule choice of its own — it always just shows up as
                a reminder every day until it's due, same as adding one by hand. */}
            {groups.some((g) => g.items.some((it) => it.type === "Homework")) && (
              <div style={{ fontSize: 11, color: MUTED }}>Homework always just shows up every day until it's due — nothing to pick for those.</div>
            )}
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={onCancel} disabled={importing} style={{ ...ghostBtn, fontSize: 13 }}>Cancel</button>
            <button
              onClick={confirm}
              disabled={importing || totalSelected === 0}
              className="btn-primary"
              style={{ ...primaryBtn, flex: 1, fontSize: 13, opacity: importing || totalSelected === 0 ? 0.6 : 1 }}
            >
              {importing ? "Importing..." : `Import ${totalSelected} selected`}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
