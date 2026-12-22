import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { assessmentStudyWindow, dateRangeISO, dayBefore, decimalToTimeInput, decimalToTimeLabel, formatShortDate, timeToDecimal, toISO } from "../../lib/dateHelpers";
import { FIELD_TINT } from "../../lib/constants";
import { deleteBtn, ghostBtn, inputStyle, modalStyle, noTypeDateProps, overlayStyle, primaryBtn } from "../../lib/styles";
import { EmptyState } from "../shared/Misc";
import Checkbox from "../shared/Checkbox";
import ModalPortal from "../shared/ModalPortal";
import PhotoPicker from "../shared/PhotoPicker";

// Opened by clicking a deadline row on Education — see which sessions are done, rename
// or remove any of them, add another, or hand the whole thing to AI to re-plan. The
// deadline's own due date/time/subject is editable too (click it) — moving the date
// reflows every not-done session onto the new window (see App.jsx's updateEduDeadline).
// Subject can be left unset at creation and picked up here later — same free-text
// field, same "No subject" default, just not locked in at add-time. `col` is your
// actual School category color (see EducationView).
export default function EduSessionsModal({ item, col, sessions, onClose, onMarkDone, onToggleSession, onSetSessionNotes, onSetSessionDate, onRemoveSession, onAddSession, onUpdateDeadline, onSetFlexible, onSetSubject, knownSubjects, onBreakDown, breakingDown, breakdownError, onResetSchedule, blockedDates }) {
  const todayISOlocal = toISO(new Date());
  const blockedSet = useMemo(() => new Set(blockedDates || []), [blockedDates]);
  // A study session for an Assessment is only ever offered a day from the same
  // never-more-than-a-week-out window assessmentStudyDates itself would choose from
  // (see dateHelpers) — manually adding one here used to allow ANY day between today
  // and the test, which could land a session weeks out, well before studying should
  // actually start. An Assignment's own sub-tasks have no such ceiling. Either way, a
  // day the student's marked fully off-limits (see Calendar's long-press) never shows
  // up as an option here, same as it's excluded from every automatic schedule.
  const dateOptions = useMemo(() => {
    const raw = item.type === "Assessment" ? assessmentStudyWindow(item.dueDate, blockedSet) : dateRangeISO(todayISOlocal, item.dueDate);
    if (item.type === "Assessment" || blockedSet.size === 0) return raw;
    const open = raw.filter((d) => !blockedSet.has(d));
    return open.length > 0 ? open : raw;
  }, [item.dueDate, item.type, todayISOlocal, blockedSet]);
  const [newDate, setNewDate] = useState(dateOptions[0] || todayISOlocal);
  const [editingDateId, setEditingDateId] = useState(null);
  const [showAI, setShowAI] = useState(false);
  const [details, setDetails] = useState("");
  const [photos, setPhotos] = useState([]);
  const canBreakDown = (details.trim() || photos.length > 0) && !breakingDown;
  const [editingDeadline, setEditingDeadline] = useState(false);
  const [addingNewSubject, setAddingNewSubject] = useState(false);
  const [newSubjectDraft, setNewSubjectDraft] = useState("");
  // Every session already shares one uniform title (see App.jsx's addEduItem) — what's
  // actually worth editing per session is its notes: the specific step(s) that session
  // covers, e.g. "problem 7.13, chapter 7" — so this edits notes, not the title. Local
  // text per session so typing doesn't fire a save on every keystroke — committed on
  // blur/Enter instead.
  const [drafts, setDrafts] = useState({});
  useEffect(() => {
    setDrafts(Object.fromEntries(sessions.map((s) => [s.id, s.notes || ""])));
  }, [sessions]);

  const commitNotes = (id) => {
    const next = drafts[id] ?? "";
    const current = sessions.find((s) => s.id === id)?.notes || "";
    if (next.trim() !== current) onSetSessionNotes(id, next.trim());
  };

  // Not-done sessions first (each still sorted by date among themselves), so opening
  // this always leads with what's actually left to do rather than making you scroll past
  // everything you already finished to find it.
  const sorted = sessions.slice().sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return (a.date || "").localeCompare(b.date || "");
  });
  const actionLabel = item.type === "Assessment" ? "session" : "sub-task";

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <div className="sheet-surface" style={{ ...modalStyle, width: 420, maxHeight: "82dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontSize: 10.5, color: col.text, fontWeight: 600, marginBottom: 6 }}>{item.type}</div>
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 2 }}>{item.title}</div>
        {(onUpdateDeadline || onSetSubject) && editingDeadline ? (
          <div
            onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setEditingDeadline(false); setAddingNewSubject(false); } }}
            style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", marginBottom: 16 }}
          >
            {onUpdateDeadline && (
              <>
                <input
                  type="date"
                  autoFocus
                  value={item.dueDate}
                  onChange={(e) => e.target.value && onUpdateDeadline(item.id, e.target.value, item.dueStart)}
                  {...noTypeDateProps}
                  style={{ ...inputStyle, width: 130, fontSize: 12, padding: "3px 6px" }}
                />
                <input
                  type="time"
                  value={decimalToTimeInput(item.dueStart)}
                  onChange={(e) => onUpdateDeadline(item.id, item.dueDate, e.target.value ? timeToDecimal(e.target.value) : null)}
                  title="Optional: a specific time it's due (shows timed on Calendar instead of in the all-day row)"
                  style={{ ...inputStyle, width: 104, fontSize: 12, padding: "3px 6px" }}
                />
              </>
            )}
            {onSetSubject && (
              addingNewSubject ? (
                <input
                  placeholder="New class name" aria-label="New class name" value={newSubjectDraft} autoFocus={!onUpdateDeadline}
                  onChange={(e) => setNewSubjectDraft(e.target.value)}
                  onBlur={() => { if (newSubjectDraft.trim()) onSetSubject(item.id, newSubjectDraft.trim()); setAddingNewSubject(false); }}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  style={{ ...inputStyle, width: 130, fontSize: 12, padding: "3px 6px" }}
                />
              ) : (
                <select
                  value={item.subject || ""}
                  aria-label="Subject"
                  onChange={(e) => {
                    if (e.target.value === "__new__") { setAddingNewSubject(true); setNewSubjectDraft(""); }
                    else onSetSubject(item.id, e.target.value || null);
                  }}
                  style={{ ...inputStyle, width: 130, fontSize: 12, padding: "3px 6px" }}
                >
                  <option value="">No subject</option>
                  {(knownSubjects || []).map((s) => <option key={s} value={s}>{s}</option>)}
                  <option value="__new__">+ New class…</option>
                </select>
              )
            )}
          </div>
        ) : (
          <button
            onClick={() => (onUpdateDeadline || onSetSubject) && setEditingDeadline(true)}
            title={(onUpdateDeadline || onSetSubject) ? "Click to change" : undefined}
            style={{ background: "none", border: "none", padding: 0, marginBottom: 16, cursor: (onUpdateDeadline || onSetSubject) ? "pointer" : "default", textAlign: "left", fontSize: 12, color: "#93A0AD" }}
          >
            Due {formatShortDate(item.dueDate)}{item.dueStart != null ? ` · ${decimalToTimeLabel(item.dueStart)}` : ""}{item.subject ? ` · ${item.subject}` : (onSetSubject ? " · Add subject" : "")}
          </button>
        )}

        {onSetFlexible && (
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--body-text, #4A5568)", cursor: "pointer", marginBottom: 16 }}>
            <input type="checkbox" checked={!!item.flexible} onChange={(e) => onSetFlexible(item.id, e.target.checked)} aria-label="This deadline can move if it needs to" />
            This deadline can move if it needs to
          </label>
        )}

        {item.type === "Homework" ? (
          // No sub-task list here on purpose — a homework item is one thing, not a
          // checklist. It just shows up again each day until the due date (one tap away,
          // on Dashboard/Tasks, to push a night you're not getting to it forward), and
          // this is the one place to say you're done with it entirely rather than
          // leaving that to guesswork off a single day's checkbox.
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, color: "#93A0AD", marginBottom: 10 }}>
              Shows up every day until {formatShortDate(item.dueDate)}. Checking off a day's reminder only clears that day — once you're completely finished, mark the whole thing done here.
            </div>
            <button onClick={() => onMarkDone(true)} className="btn-primary" style={{ ...primaryBtn, background: col.accent }}>
              Mark completely done
            </button>
          </div>
        ) : (
          <>
            <div style={{ fontSize: 13, fontWeight: 600, color: "#93A0AD", marginBottom: 8 }}>
              {item.type === "Assessment" ? "Study sessions" : "Sub-tasks"}
            </div>
            {sorted.length === 0 ? (
              <EmptyState text={`No ${actionLabel}s scheduled yet.`} />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>
                {sorted.map((s) => (
                  <div key={s.id} className="hoverable" style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 4px 4px 10px", borderRadius: 10, background: s.done ? "transparent" : FIELD_TINT }}>
                    <Checkbox checked={s.done} onClick={() => onToggleSession(s.id, !s.done)} color={col} title="Marks this session done, not the whole assignment" />
                    {onSetSessionDate && !s.done && editingDateId === s.id ? (
                      <input
                        type="date"
                        autoFocus
                        aria-label={`Day for this ${actionLabel}`}
                        value={s.date || ""}
                        min={dateOptions[0] || todayISOlocal}
                        max={dayBefore(item.dueDate) >= todayISOlocal ? dayBefore(item.dueDate) : todayISOlocal}
                        onChange={(e) => { if (e.target.value) { onSetSessionDate(s.id, e.target.value); setEditingDateId(null); } }}
                        onBlur={() => setEditingDateId(null)}
                        {...noTypeDateProps}
                        style={{ ...inputStyle, width: 130, fontSize: 11.5, padding: "3px 6px" }}
                      />
                    ) : onSetSessionDate && !s.done ? (
                      <button
                        onClick={() => setEditingDateId(s.id)}
                        title="Click to move this to another day. It stays where you put it."
                        style={{ background: "none", border: "none", padding: "8px 2px", cursor: "pointer", fontSize: 11, color: "#93A0AD", whiteSpace: "nowrap" }}
                      >
                        {s.date ? formatShortDate(s.date) : "Pick a day"}
                      </button>
                    ) : (
                      <div style={{ fontSize: 11, color: "#93A0AD", whiteSpace: "nowrap" }}>{s.date ? formatShortDate(s.date) : "No date"}</div>
                    )}
                    <input
                      value={drafts[s.id] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [s.id]: e.target.value }))}
                      onBlur={() => commitNotes(s.id)}
                      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                      placeholder="What's this session for? (optional)"
                      style={{ ...inputStyle, flex: 1, border: "none", background: "transparent", padding: "6px 2px", fontSize: 13.5, textDecoration: s.done ? "line-through" : "none", opacity: s.done ? 0.5 : 1 }}
                    />
                    <button onClick={() => onRemoveSession(s.id)} className="btn-delete" style={deleteBtn}>×</button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
              <select value={newDate} onChange={(e) => setNewDate(e.target.value)} style={{ ...inputStyle, fontSize: 12, flex: 1, padding: "6px 8px" }}>
                {dateOptions.map((d) => <option key={d} value={d}>{formatShortDate(d)}</option>)}
              </select>
              <button onClick={() => onAddSession(item.id, newDate)} className="btn-ghost" style={{ ...ghostBtn, fontSize: 12, padding: "6px 10px", whiteSpace: "nowrap" }}>
                + Add {actionLabel}
              </button>
            </div>

            {/* For sessions laid out before a scheduling fix existed and never
                reshuffled since (an Assessment's week-before cap, say) — re-lays out
                every not-done one from scratch under whatever the rule is right now.
                Not offered for a single session; there's nothing to redistribute. */}
            {onResetSchedule && sorted.filter((s) => !s.done).length > 1 && (
              <button
                onClick={onResetSchedule}
                style={{ background: "none", border: "none", padding: 0, marginBottom: 14, cursor: "pointer", fontSize: 11.5, color: "#93A0AD", textDecoration: "underline" }}
              >
                Reset to automatic schedule
              </button>
            )}

            {/* A way to call the whole thing done right here regardless of which
                sessions are checked off — finishing early, or deciding the rest no
                longer matters, shouldn't mean going and closing out every session one
                by one first. */}
            <button
              onClick={() => onMarkDone(!item.done)}
              className={item.done ? "" : "btn-primary"}
              style={item.done ? { ...ghostBtn, width: "100%", marginBottom: 14 } : { ...primaryBtn, background: col.accent, width: "100%", marginBottom: 14 }}
            >
              {item.done ? "Mark not done" : item.type === "Assessment" ? "Done studying" : "Mark done"}
            </button>
          </>
        )}

        {item.type === "Assignment" && (
          <div style={{ borderTop: "1px solid var(--line, #F0F0F0)", paddingTop: 12, marginBottom: 14 }}>
            {!showAI ? (
              <button
                onClick={() => setShowAI(true)}
                className="hoverable"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5, background: FIELD_TINT, border: "none",
                  borderRadius: 10, padding: "5px 11px 5px 8px", fontSize: 11.5, fontWeight: 600, color: "#7B8794", cursor: "pointer",
                }}
              >
                <Plus size={12} strokeWidth={2.5} /> Break it down with AI
              </button>
            ) : (
              <>
                <div style={{ fontSize: 11.5, color: "#93A0AD", marginBottom: 6 }}>Replaces everything above with an AI-generated plan.</div>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Paste or describe what's involved. We'll turn it into ordered steps leading up to the due date."
                  rows={3}
                  style={{ ...inputStyle, width: "100%", resize: "vertical" }}
                />
                <PhotoPicker photos={photos} onChange={setPhotos} disabled={breakingDown} />
                <button
                  onClick={() => onBreakDown(details, photos)}
                  disabled={!canBreakDown}
                  className="btn-primary"
                  style={{ ...primaryBtn, background: col.accent, marginTop: 10, opacity: canBreakDown ? 1 : 0.5 }}
                >
                  {breakingDown ? "Breaking it down..." : "Replace with AI plan"}
                </button>
                {breakdownError && <div style={{ fontSize: 12, color: "#B03A3A", marginTop: 6 }}>{breakdownError}</div>}
              </>
            )}
          </div>
        )}

        <button onClick={onClose} style={{ ...ghostBtn, width: "100%" }}>Done</button>
      </div>
    </div>
    </ModalPortal>
  );
}
