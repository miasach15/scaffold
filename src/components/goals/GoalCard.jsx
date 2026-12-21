import { useState } from "react";
import { Pencil, Check, X, Plus } from "lucide-react";
import { useCategoryColors, useCategoryKeys } from "../../hooks/CategoryColorsContext";
import { decimalToTimeInput, decimalToTimeLabel, formatShortDate, timeToDecimal } from "../../lib/dateHelpers";
import { nextGoalStep } from "../../lib/goals";
import { supabase } from "../../lib/supabase";
import { BORDER, CARD, CARD_SHADOW, FIELD_TINT, INK, MUTED, PRIMARY, PRIMARY_TEXT_ON_TINT, SURFACE, serifFont } from "../../lib/constants";
import { deleteBtn, inputStyle, ghostBtn, noTypeDateProps } from "../../lib/styles";
import FreehandIcon from "../shared/FreehandIcon";
import UrgencyBadge from "../shared/UrgencyBadge";
import GoalCoachModal from "./GoalCoachModal";
import MilestoneBlock from "./MilestoneBlock";

const RING_TRACK = "#DDE1EE";

// A goal's overall completion, at a glance — separate from each category's own color
// (the tag chip), this ring is always the same brand accent so it reads as one
// consistent "how done is this" marker across every goal on the page.
function CompletionRing({ pct, size = 48 }) {
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={RING_TRACK} strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={PRIMARY} strokeWidth={stroke}
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} strokeLinecap="round"
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 600, color: INK }}>
        {pct}%
      </div>
    </div>
  );
}

export default function GoalCard({ goal, onRemoveGoal, onRenameGoal, onSetGoalCategory, onSetGoalDeadline, onAddGoal, onAddMilestone, onRemoveMilestone, onRenameMilestone, onSetMilestoneDueDate, onAddAction, onMoveAction, onSetActionDone, onRemoveAction, onRenameAction, onSetActionDueDate, onRegenerateMilestone, onOpenFocus, stressLightened }) {
  const CATEGORY_COLORS = useCategoryColors();
  const categoryKeys = useCategoryKeys();
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const [coachOpen, setCoachOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(goal.title);
  const [editingDeadline, setEditingDeadline] = useState(false);
  const [filling, setFilling] = useState(false);
  const [fillError, setFillError] = useState(null);
  const col = CATEGORY_COLORS[goal.category];
  const allActions = goal.milestones.flatMap((m) => m.actions);
  const doneCount = allActions.filter((a) => a.done).length;
  const total = allActions.length;
  const allDone = total > 0 && doneCount === total;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  // This is now always one goal's own full page (see GoalsView's openGoalId/GoalTile) —
  // there's nothing else on it to collapse down to, so unlike a list row this never
  // hides its own milestones.
  const nextStep = nextGoalStep(goal);

  const addMilestone = () => {
    if (!milestoneTitle.trim()) return;
    onAddMilestone(goal.id, milestoneTitle.trim());
    setMilestoneTitle("");
  };

  const startEditTitle = () => {
    setTitleDraft(goal.title);
    setEditingTitle(true);
  };
  const saveTitle = () => {
    if (titleDraft.trim() && titleDraft.trim() !== goal.title) onRenameGoal(goal.id, titleDraft);
    setEditingTitle(false);
  };
  const cancelTitle = () => setEditingTitle(false);

  const fillInForMe = async () => {
    if (filling) return;
    setFilling(true);
    setFillError(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-goal-plan", {
        body: { outcome: goal.title, category: goal.category, lightened: stressLightened },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const milestones = data?.milestones || [];
      if (milestones.length === 0) throw new Error("No plan came back. Try renaming the goal to be more specific.");
      for (const m of milestones) {
        if (!m.title) continue;
        const milestoneId = await onAddMilestone(goal.id, m.title);
        for (const a of m.actions || []) {
          if (a.title) await onAddAction(goal.id, milestoneId, a.title, null, a.daysNeeded);
        }
      }
      // The goal already has an end date — spread it across everything that just got
      // created undated, same cascade as setting the deadline manually.
      if (goal.deadline && onSetGoalDeadline) await onSetGoalDeadline(goal.id, goal.deadline);
    } catch (e) {
      setFillError(e.message || "Couldn't reach the planner. It may not be set up yet.");
    } finally {
      setFilling(false);
    }
  };

  return (
    <div className="hoverable" style={{ borderRadius: 16, overflow: "hidden", background: CARD, boxShadow: CARD_SHADOW, transition: "box-shadow .15s ease, transform .15s ease" }}>
      <style>{`
        /* At the 32px serif size below, a narrow phone-width column (title's flex sibling,
           the completed-count/ring/expand/delete cluster, is flexShrink:0 and claims its
           full width first) squeezes the title down to ~135px — one word per line. Below
           480px the header stacks instead (full-width title on top, controls on their own
           row) and the title steps down to a size that still fits several words per line. */
        @media (max-width: 480px) {
          .goal-card-head { flex-direction: column !important; align-items: stretch !important; }
          .goal-card-meta { align-self: flex-end; }
          .goal-card-title { font-size: 24px !important; }
        }
      `}</style>
      <div style={{ padding: "20px 22px 14px" }}>
        <div className="goal-card-head" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {onSetGoalCategory ? (
              <div style={{ position: "relative", marginBottom: 8 }}>
                <button
                  onClick={() => setEditingCategory((x) => !x)}
                  title="Change this goal's category"
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontSize: 10, fontWeight: 600, color: INK, textTransform: "uppercase" }}
                >
                  {goal.category}
                </button>
                {editingCategory && (
                  <div style={{ position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 5, background: SURFACE, borderRadius: 12, boxShadow: "0 4px 20px rgba(26,26,46,0.12)", padding: 8, display: "flex", flexWrap: "wrap", gap: 6, width: 200 }}>
                    {categoryKeys.map((key) => {
                      const kcol = CATEGORY_COLORS[key];
                      const active = key === goal.category;
                      return (
                        <button
                          key={key}
                          onClick={() => { onSetGoalCategory(goal.id, key); setEditingCategory(false); }}
                          style={{ padding: "4px 10px", borderRadius: 10, fontSize: 11.5, fontWeight: 500, border: "none", background: active ? kcol.bg : FIELD_TINT, color: INK, cursor: "pointer" }}
                        >
                          {key}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 10, fontWeight: 600, color: INK, textTransform: "uppercase", marginBottom: 8 }}>{goal.category}</div>
            )}
            {editingTitle ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveTitle();
                    if (e.key === "Escape") cancelTitle();
                  }}
                  className="goal-card-title"
                  style={{ ...inputStyle, fontFamily: serifFont, fontSize: 32, fontWeight: 400, letterSpacing: -0.2, padding: "4px 8px", flex: 1, minWidth: 0 }}
                />
                <button onClick={saveTitle} title="Save" style={{ background: "none", border: "none", cursor: "pointer", color: INK, padding: 4, display: "flex" }}><Check size={16} strokeWidth={2.5} /></button>
                <button onClick={cancelTitle} title="Cancel" style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 4, display: "flex" }}><X size={16} strokeWidth={2.5} /></button>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div className="goal-card-title" style={{ fontFamily: serifFont, fontSize: 32, color: INK, letterSpacing: -0.2 }}>{goal.title}</div>
                <button onClick={startEditTitle} title="Rename goal" style={{ background: "none", border: "none", cursor: "pointer", color: MUTED, padding: 2, display: "flex" }}><Pencil size={12.5} strokeWidth={2.3} /></button>
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              {onSetGoalDeadline && editingDeadline ? (
                <div
                  onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingDeadline(false); }}
                  style={{ display: "flex", gap: 4 }}
                >
                  <input
                    type="date"
                    autoFocus
                    value={goal.deadline || ""}
                    onChange={(e) => onSetGoalDeadline(goal.id, e.target.value, goal.deadlineStart)}
                    {...noTypeDateProps}
                    style={{ ...inputStyle, width: 138, fontSize: 11.5, padding: "3px 6px" }}
                  />
                  <input
                    type="time"
                    value={decimalToTimeInput(goal.deadlineStart)}
                    onChange={(e) => onSetGoalDeadline(goal.id, goal.deadline, e.target.value ? timeToDecimal(e.target.value) : null)}
                    title="Optional: a specific time it's due (shows timed on Calendar instead of in the all-day row)"
                    style={{ ...inputStyle, width: 104, fontSize: 11.5, padding: "3px 6px" }}
                  />
                </div>
              ) : goal.deadline ? (
                <div
                  onClick={() => onSetGoalDeadline && setEditingDeadline(true)}
                  title={onSetGoalDeadline ? `${formatShortDate(goal.deadline)} (click to change). Changing this spreads dates across anything still undated underneath.` : undefined}
                  style={{ cursor: onSetGoalDeadline ? "pointer" : "default", display: "flex", alignItems: "center", gap: 6 }}
                >
                  <UrgencyBadge iso={goal.deadline} done={allDone} leadDays={2} />
                  {goal.deadlineStart != null && <span style={{ fontSize: 11, color: MUTED }}>{decimalToTimeLabel(goal.deadlineStart)}</span>}
                </div>
              ) : onSetGoalDeadline ? (
                <button
                  onClick={() => setEditingDeadline(true)}
                  title="Set an end date: spreads dates across every milestone and action underneath automatically"
                  style={{ display: "inline-flex", alignItems: "center", gap: 3, background: FIELD_TINT, border: "none", color: MUTED, borderRadius: 10, padding: "2px 8px 2px 5px", fontSize: 10.5, fontWeight: 600, cursor: "pointer" }}
                >
                  <Plus size={11} strokeWidth={2.5} /> end date
                </button>
              ) : null}
            </div>
          </div>
          <div className="goal-card-meta" style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            {total > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ fontSize: 11, fontWeight: 600, color: PRIMARY_TEXT_ON_TINT, textAlign: "right", whiteSpace: "nowrap" }}>{doneCount} of {total}<br />completed</div>
                <CompletionRing pct={pct} />
              </div>
            )}
            <button onClick={() => onRemoveGoal(goal.id)} style={{ ...deleteBtn, color: MUTED }}>×</button>
          </div>
        </div>
        {/* The one thing to actually do right now, named plainly instead of making
            someone scan the whole milestone list for it — same "here's what's next"
            idea the rest of the app already leads with (Dashboard's hero task,
            StepNotes' "Next: X"). */}
        {nextStep && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: FIELD_TINT, borderRadius: 11, padding: "7px 13px", marginTop: 12 }}>
            <FreehandIcon name="fireworks-2" size={15} color={col?.accent || PRIMARY_TEXT_ON_TINT} />
            <span style={{ fontSize: 12.5, color: INK }}>Next up: <strong>{nextStep.actionTitle}</strong></span>
          </div>
        )}
      </div>
      <div style={{ padding: "0 22px 20px" }}>
          {goal.milestones.length > 0 && <div style={{ borderTop: `1px solid ${BORDER}`, marginBottom: 14 }} />}
          {goal.milestones.length === 0 ? (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 12.5, color: MUTED, marginBottom: 8 }}>No milestones yet. Add the first big step below, or let AI fill it in for you.</div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  onClick={fillInForMe}
                  disabled={filling}
                  style={{ ...ghostBtn, fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5, opacity: filling ? 0.6 : 1 }}
                >
                  {filling ? "Filling it in..." : "Fill this in for me"}
                </button>
                <button
                  onClick={() => setCoachOpen(true)}
                  style={{ ...ghostBtn, fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  Talk it through instead
                </button>
              </div>
              {fillError && <div style={{ fontSize: 11.5, color: "#B03A3A", marginTop: 6 }}>{fillError}</div>}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 10 }}>
              {goal.milestones.map((m) => (
                <MilestoneBlock
                  key={m.id}
                  milestone={m}
                  col={col}
                  onAddAction={(t, d) => onAddAction(goal.id, m.id, t, d)}
                  onMoveAction={(aid, dir) => onMoveAction(goal.id, m.id, aid, dir)}
                  onSetActionDone={(aid, done) => onSetActionDone(goal.id, m.id, aid, done)}
                  onRemoveAction={(aid) => onRemoveAction(goal.id, m.id, aid)}
                  onRemoveMilestone={() => onRemoveMilestone(goal.id, m.id)}
                  onRenameMilestone={(title) => onRenameMilestone(goal.id, m.id, title)}
                  onSetMilestoneDueDate={(date, dueStart) => onSetMilestoneDueDate(goal.id, m.id, date, dueStart)}
                  onRenameAction={(aid, title) => onRenameAction(goal.id, m.id, aid, title)}
                  onSetActionDueDate={(aid, date) => onSetActionDueDate(goal.id, m.id, aid, date)}
                  onRegenerateMilestone={onRegenerateMilestone ? (feedback) => onRegenerateMilestone(goal.id, m.id, feedback) : undefined}
                  onOpenFocus={onOpenFocus ? (aid, title) => onOpenFocus(goal.id, m.id, aid, title, goal.category) : undefined}
                />
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 6 }}>
            <input placeholder="Add a milestone..." value={milestoneTitle} onChange={(e) => setMilestoneTitle(e.target.value)} style={{ ...inputStyle, flex: 1, fontSize: 13 }} onKeyDown={(e) => e.key === "Enter" && addMilestone()} />
            <button onClick={addMilestone} style={{ ...ghostBtn, fontSize: 13 }}>Add milestone</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 6, flexWrap: "wrap", gap: 6 }}>
            <div style={{ fontSize: 11, color: MUTED }}>Next actions with a due date show up on the Calendar automatically.</div>
            {goal.milestones.length > 0 && (
              <button
                onClick={() => setCoachOpen(true)}
                className="hoverable"
                style={{ display: "inline-flex", alignItems: "center", gap: 4, background: "none", border: "none", padding: 0, fontSize: 11.5, fontWeight: 500, color: MUTED, cursor: "pointer" }}
              >
                Stuck? Talk through what's next
              </button>
            )}
          </div>
        </div>
      {coachOpen && (
        <GoalCoachModal
          categoryKeys={categoryKeys}
          defaultCategory={goal.category}
          existingGoal={goal}
          onAddGoal={onAddGoal}
          onAddMilestone={onAddMilestone}
          onAddAction={onAddAction}
          onClose={() => setCoachOpen(false)}
        />
      )}
    </div>
  );
}
