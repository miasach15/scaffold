import { useState } from "react";
import { ArrowLeft, ChevronUp, Plus } from "lucide-react";
import { BORDER, CARD, CARD_SHADOW, FIELD_TINT, MUTED, PRIMARY_TEXT_ON_TINT, SURFACE, serifFont } from "../../lib/constants";
import { useCategoryKeys } from "../../hooks/CategoryColorsContext";
import { nextGoalStep } from "../../lib/goals";
import { supabase } from "../../lib/supabase";
import { inputStyle, primaryBtn } from "../../lib/styles";
import { DatePickerButton, EmptyState, SectionHeader } from "../shared/Misc";
import FreehandIcon from "../shared/FreehandIcon";
import GoalCard from "./GoalCard";
import GoalCoachModal from "./GoalCoachModal";
import GoalTile from "./GoalTile";
import MilestoneBuilderCard from "./MilestoneBuilderCard";
import ProposalCard from "./ProposalCard";

const toggleBtn = {
  display: "inline-flex", alignItems: "center", gap: 5, background: FIELD_TINT,
  border: "none", borderRadius: 10, padding: "5px 11px 5px 8px",
  fontSize: 11.5, fontWeight: 600, color: "#7B8794", cursor: "pointer",
};

// A handful of varied examples instead of the one static placeholder every visit — a
// different one landing by chance each time this page loads reads as "here's what's
// possible," not "fill out this field," the same difference between a form and an
// invitation. One is picked once per mount (see the lazy useState below), not on every
// keystroke.
const GOAL_EXAMPLES = [
  "Build a 10-piece art portfolio",
  "Get in shape for track season",
  "Learn to play three songs on guitar",
  "Start a small business selling something you make",
  "Run a 5k without stopping",
  "Get my driver's license",
  "Launch a podcast with a friend",
  "Save up for a car",
];

export default function GoalsView({ goals, defaultCategory, onAddGoal, onRemoveGoal, onRenameGoal, onSetGoalCategory, onSetGoalDeadline, onAddMilestone, onRemoveMilestone, onRenameMilestone, onSetMilestoneDueDate, onAddAction, onMoveAction, onSetActionDone, onRemoveAction, onRenameAction, onSetActionDueDate, onRegenerateMilestone, onOpenFocus, stressLightened }) {
  // Goals used to hardcode Personal/Health/Social (deliberately leaving out Education,
  // since Education had its own separate system) — now that categories are user-defined,
  // that exclusion doesn't make sense anymore; a goal can be any category the user has.
  const categoryKeys = useCategoryKeys();
  // One input feeds both the AI-breakdown path and the plain-add path — previously two
  // separate textboxes (and two separate deadline/category state pairs) for what is,
  // from the user's point of view, one action: describing a goal.
  const [outcome, setOutcome] = useState("");
  const [category, setCategory] = useState(defaultCategory || "Personal");
  const [deadline, setDeadline] = useState("");
  const [planError, setPlanError] = useState(null);
  const [coachOpen, setCoachOpen] = useState(false);
  // Category + deadline stay tucked behind a toggle by default — one textarea and two
  // clear actions up front, not several decisions before you can start typing.
  const [showOptions, setShowOptions] = useState(false);
  const [exampleGoal] = useState(() => GOAL_EXAMPLES[Math.floor(Math.random() * GOAL_EXAMPLES.length)]);
  // A single light, clearly-optional sub-question instead of folding everything into
  // the one big outcome box — one thing at a time, easier to answer than one broad
  // prompt asking for the whole picture at once. Only feeds the AI breakdown (there's
  // nowhere for it to live on a plain manually-added goal); never required either way.
  const [why, setWhy] = useState("");
  // Which goal's own page is open, if any — the main list (below) is a scatter of
  // doodle tiles to tap into; everything else (milestones, actions, editing) lives on
  // the one goal's own page instead of an in-place expanding card. Falls back to the
  // list automatically if that goal's gone (e.g. deleted from its own page) — there's
  // nothing to render otherwise.
  const [openGoalId, setOpenGoalId] = useState(null);
  const openGoal = goals.find((g) => g.id === openGoalId) || null;

  const resetForm = () => {
    setOutcome("");
    setDeadline("");
    setWhy("");
  };

  // The small "Just add it" escape hatch — same input, no AI call, no milestones.
  const addGoalManually = () => {
    const tt = outcome.trim();
    if (!tt || builderActive) return;
    onAddGoal(tt, category, deadline || null);
    resetForm();
  };

  // The plan this stages for review before anything lands — [{title, category,
  // milestones}], same shape ProposalCard (shared with GoalCoachModal's own chat
  // proposal) already expects. Only ever one entry here (one outcome in, one goal out),
  // unlike the chat path which can propose several at once. It's populated either
  // directly (manual "Just add it" skips this) or once the one-at-a-time builder below
  // finishes every milestone.
  const [pendingPlan, setPendingPlan] = useState(null);
  const [creatingPlan, setCreatingPlan] = useState(false);

  // "Break it down for me" builds milestones ONE AT A TIME instead of handing back a
  // whole plan to review after the fact — each one is reviewed/edited/accepted before
  // the next gets generated, so a wrong direction gets caught right where it happens
  // instead of buried in a five-milestone wall of text. `builderDesc`/`builderCategory`
  // freeze the outcome/category this builder is for (the form underneath is hidden
  // while it's active, but freezing avoids any surprise if that ever changes); the full
  // goal still gets one last ProposalCard review once every milestone's been accepted.
  const [builderActive, setBuilderActive] = useState(false);
  const [builderDesc, setBuilderDesc] = useState("");
  const [builderCategory, setBuilderCategory] = useState("");
  const [builderOutcomeText, setBuilderOutcomeText] = useState("");
  const [builderAccepted, setBuilderAccepted] = useState([]);
  const [builderTotal, setBuilderTotal] = useState(null);
  const [builderCurrent, setBuilderCurrent] = useState(null);
  const [builderLoading, setBuilderLoading] = useState(false);
  const [builderError, setBuilderError] = useState(null);
  // What to tell the planner is wrong with the current milestone, typed next to "Try
  // again" — optional; left blank, the planner's only told the last one got rejected
  // (see fetchNextMilestone's rejectedMilestone) and to take a different angle on its
  // own. Cleared whenever a new milestone slot starts (accepted, discarded, or a fresh
  // "Break it down" run) — it's only ever feedback on whatever's currently showing.
  const [builderFeedback, setBuilderFeedback] = useState("");

  // `rejected` is only ever set by "Try again" below (see regenerateMilestone) — the
  // milestone just shown that the student wants a different take on. Without telling the
  // planner what it already proposed for this exact slot, it had nothing to go on but
  // the same outcome/priorMilestones/index as the first call, which is why "Try again"
  // so often just handed back a reworded copy of the same milestone. `feedback` is the
  // student's own words on what should be different, when they bothered to type any.
  const fetchNextMilestone = async (outcomeText, cat, prior, total, rejected = null, feedback = "") => {
    setBuilderLoading(true);
    setBuilderError(null);
    try {
      const { data, error } = await supabase.functions.invoke("generate-goal-milestone", {
        body: {
          outcome: outcomeText,
          category: cat,
          priorMilestones: prior.map((m) => ({ title: m.title, actions: (m.actions || []).map((a) => ({ title: a.title })) })),
          milestoneIndex: prior.length + 1,
          totalMilestones: total,
          lightened: stressLightened,
          rejectedMilestone: rejected ? { title: rejected.title, actions: (rejected.actions || []).map((a) => ({ title: a.title })) } : null,
          feedback: feedback.trim() || null,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.milestone) throw new Error("No milestone came back. Try again.");
      setBuilderTotal((t) => t ?? data.totalMilestones ?? prior.length + 1);
      setBuilderCurrent(data.milestone);
    } catch (e) {
      setBuilderError(e.message || "Couldn't reach the planner. It may not be set up yet.");
    } finally {
      setBuilderLoading(false);
    }
  };

  const breakItDown = () => {
    const desc = outcome.trim();
    if (!desc || builderActive) return;
    // The "why" sub-question folds straight into the same outcome text the planner
    // already takes — no separate field on its own, just more context for the exact
    // same call, so milestone order can reflect it (see goal-coach-chat's own system
    // prompt, which reasons about this the same way for the chat path).
    const outcomeWithWhy = why.trim() ? `${desc}\n\nWhy this matters to them: ${why.trim()}` : desc;
    setPlanError(null);
    setBuilderActive(true);
    setBuilderDesc(desc);
    setBuilderCategory(category);
    setBuilderOutcomeText(outcomeWithWhy);
    setBuilderAccepted([]);
    setBuilderTotal(null);
    setBuilderCurrent(null);
    setBuilderFeedback("");
    fetchNextMilestone(outcomeWithWhy, category, [], null);
  };

  const setBuilderTitle = (title) => setBuilderCurrent((m) => ({ ...m, title }));
  const setBuilderActionTitle = (ai, title) =>
    setBuilderCurrent((m) => ({ ...m, actions: m.actions.map((a, i) => (i !== ai ? a : { ...a, title })) }));
  const removeBuilderAction = (ai) => setBuilderCurrent((m) => ({ ...m, actions: m.actions.filter((_, i) => i !== ai) }));

  const acceptMilestone = () => {
    if (!builderCurrent) return;
    const next = [...builderAccepted, builderCurrent];
    setBuilderAccepted(next);
    setBuilderCurrent(null);
    setBuilderFeedback("");
    if (builderTotal && next.length >= builderTotal) {
      // Every milestone's been individually accepted — one last full-goal look before
      // anything actually gets created, same ProposalCard + confirmPlan path the plain
      // batch flow (and the chat coach) already use.
      setPendingPlan({ goals: [{ title: builderDesc, category: builderCategory, milestones: next }] });
      setBuilderActive(false);
    } else {
      fetchNextMilestone(builderOutcomeText, builderCategory, next, builderTotal);
    }
  };

  const regenerateMilestone = () => {
    fetchNextMilestone(builderOutcomeText, builderCategory, builderAccepted, builderTotal, builderCurrent, builderFeedback);
    setBuilderFeedback("");
  };

  const discardBuilder = () => {
    setBuilderActive(false);
    setBuilderCurrent(null);
    setBuilderAccepted([]);
    setBuilderTotal(null);
    setBuilderError(null);
    setBuilderFeedback("");
  };

  const updatePlanGoals = (updater) => setPendingPlan((p) => ({ goals: updater(p.goals) }));
  const setPlanGoalField = (gi, field, value) => updatePlanGoals((goals) => goals.map((g, j) => (j !== gi ? g : { ...g, [field]: value })));
  const removePlanGoal = (gi) => updatePlanGoals((goals) => goals.filter((_, j) => j !== gi));
  const setPlanMilestoneTitle = (gi, mj, title) =>
    updatePlanGoals((goals) => goals.map((g, j) => (j !== gi ? g : { ...g, milestones: g.milestones.map((m, k) => (k !== mj ? m : { ...m, title })) })));
  const removePlanMilestone = (gi, mj) =>
    updatePlanGoals((goals) => goals.map((g, j) => (j !== gi ? g : { ...g, milestones: g.milestones.filter((_, k) => k !== mj) })));
  const setPlanActionTitle = (gi, mj, aj, title) =>
    updatePlanGoals((goals) =>
      goals.map((g, j) =>
        j !== gi ? g : { ...g, milestones: g.milestones.map((m, k) => (k !== mj ? m : { ...m, actions: m.actions.map((a, l) => (l !== aj ? a : { ...a, title })) })) }
      )
    );
  const removePlanAction = (gi, mj, aj) =>
    updatePlanGoals((goals) =>
      goals.map((g, j) => (j !== gi ? g : { ...g, milestones: g.milestones.map((m, k) => (k !== mj ? m : { ...m, actions: m.actions.filter((_, l) => l !== aj) })) }))
    );

  const confirmPlan = async () => {
    if (!pendingPlan || pendingPlan.goals.length === 0) return;
    setCreatingPlan(true);
    setPlanError(null);
    try {
      for (const g of pendingPlan.goals) {
        const goalId = await onAddGoal(g.title, g.category, deadline || null);
        for (const m of g.milestones) {
          if (!m.title) continue;
          const milestoneId = await onAddMilestone(goalId, m.title);
          for (const a of m.actions || []) {
            if (a.title) await onAddAction(goalId, milestoneId, a.title, null, a.daysNeeded);
          }
        }
        // With an end date given, spread dates across every milestone and action that
        // just got created undated — same cascade as setting/changing a goal's deadline
        // manually.
        if (deadline && onSetGoalDeadline) await onSetGoalDeadline(goalId, deadline);
      }
      setPendingPlan(null);
      resetForm();
    } catch (e) {
      setPlanError(e.message || "Couldn't create that. Try again.");
    } finally {
      setCreatingPlan(false);
    }
  };

  // A handful of big projects at once is plenty — past that it stops being a focused set
  // of things you're actually pushing on. The add card just quietly stops showing up
  // rather than surfacing a "you've hit your limit" message.
  const atGoalLimit = goals.length >= 5;
  const canAct = outcome.trim().length > 0 && !builderActive;

  // Tapping a tile opens that one goal's own full page (GoalCard, unchanged) instead of
  // expanding in place — the add-goal form, the tile grid, all of it steps aside while
  // one goal's page is open, same as any other "drill into one thing" page elsewhere in
  // the app.
  if (openGoal) {
    return (
      <div>
        <button
          onClick={() => setOpenGoalId(null)}
          className="hoverable"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: "4px 2px", marginBottom: 14, cursor: "pointer", fontSize: 13, fontWeight: 500, color: MUTED }}
        >
          <ArrowLeft size={15} strokeWidth={2.3} /> All goals
        </button>
        <GoalCard
          goal={openGoal}
          onRemoveGoal={(id) => { onRemoveGoal(id); setOpenGoalId(null); }}
          onRenameGoal={onRenameGoal}
          onSetGoalCategory={onSetGoalCategory}
          onSetGoalDeadline={onSetGoalDeadline}
          onAddGoal={onAddGoal}
          onAddMilestone={onAddMilestone}
          onRemoveMilestone={onRemoveMilestone}
          onRenameMilestone={onRenameMilestone}
          onSetMilestoneDueDate={onSetMilestoneDueDate}
          onAddAction={onAddAction}
          onMoveAction={onMoveAction}
          onSetActionDone={onSetActionDone}
          onRemoveAction={onRemoveAction}
          onRenameAction={onRenameAction}
          onSetActionDueDate={onSetActionDueDate}
          onRegenerateMilestone={onRegenerateMilestone}
          onOpenFocus={onOpenFocus}
          stressLightened={stressLightened}
        />
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 10 }}>
        <SectionHeader title="Goals" />
        {/* The one page in the app that's about something months out, not today's list —
            worth a beat of its own tone instead of reading exactly like every other
            page. Same hand-drawn icon the onboarding tour already uses for "Scaffold
            breaks it down" (ascending steps — the one visual idea this whole feature is
            built on), and the same italic-serif "a line worth saying" treatment the
            Focus Timer's own celebration screen already uses. */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
          <FreehandIcon name="stairs-ascend" size={22} />
          <div style={{ fontFamily: serifFont, fontStyle: "italic", fontSize: 14.5, color: PRIMARY_TEXT_ON_TINT }}>
            "small steps, but the kind that add up"
          </div>
        </div>
      </div>

      {!atGoalLimit && (
        <div data-tour="goals-add" style={{ background: CARD, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "24px 26px", marginBottom: 20 }}>
          {pendingPlan ? (
            // Used to create everything the instant "Break it down for me" came back —
            // this stages it for review first (edit or drop any step), same ProposalCard
            // the chat path already uses, same "nothing lands until you confirm" rule
            // BreakdownPreviewModal uses for tasks.
            <ProposalCard
              goals={pendingPlan.goals}
              categoryKeys={categoryKeys}
              created={false}
              creating={creatingPlan}
              onSetGoalField={setPlanGoalField}
              onRemoveGoal={removePlanGoal}
              onSetMilestoneTitle={setPlanMilestoneTitle}
              onRemoveMilestone={removePlanMilestone}
              onSetActionTitle={setPlanActionTitle}
              onRemoveAction={removePlanAction}
              onCreate={confirmPlan}
              onDismiss={() => setPendingPlan(null)}
              dismissLabel="Discard"
            />
          ) : builderActive ? (
            // "Break it down for me" builds milestones one at a time instead of handing
            // back a whole plan — review/edit/accept each here before the next gets
            // generated; the full goal above still gets one last look once they're all in.
            <MilestoneBuilderCard
              milestone={builderCurrent}
              loading={builderLoading}
              error={builderError}
              acceptedCount={builderAccepted.length}
              total={builderTotal}
              onSetTitle={setBuilderTitle}
              onSetActionTitle={setBuilderActionTitle}
              onRemoveAction={removeBuilderAction}
              onAccept={acceptMilestone}
              onRegenerate={regenerateMilestone}
              onDiscard={discardBuilder}
              feedback={builderFeedback}
              onSetFeedback={setBuilderFeedback}
            />
          ) : (
          <>
          {/* Same question the AI coach opens with (GoalCoachModal's own greeter) — one
              voice for "what do you want" everywhere it's asked, not a blunter form-field
              label here and a warmer one over there. */}
          <div style={{ fontFamily: serifFont, fontSize: 19, fontWeight: 500, letterSpacing: -0.2, marginBottom: 4 }}>
            What's something you want to work toward?
          </div>
          <div style={{ fontSize: 12.5, color: MUTED, marginBottom: 14 }}>
            Big or small, vague or clear. We'll shape it together.
          </div>
          <textarea
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            placeholder={`e.g. ${exampleGoal}`}
            rows={2}
            style={{ ...inputStyle, width: "100%", resize: "vertical", background: SURFACE, padding: "12px 14px", fontSize: 14.5, borderRadius: 12 }}
          />

          {/* Light-touch on purpose — a muted placeholder, same "optional, skip it if
              you want" visual language the Category/deadline toggle below already
              uses, not a second required field stacked under the first one. */}
          <input
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="Why does this matter to you? (optional)"
            style={{ ...inputStyle, width: "100%", marginTop: 8, background: FIELD_TINT, border: "none", fontSize: 13, padding: "9px 12px", borderRadius: 12 }}
          />

          <div style={{ display: "flex", gap: 8, marginTop: 16, alignItems: "center", flexWrap: "wrap" }}>
            <button onClick={() => setShowOptions((x) => !x)} className="hoverable" style={toggleBtn}>
              {showOptions ? <ChevronUp size={12} strokeWidth={2.5} /> : <Plus size={12} strokeWidth={2.5} />}
              {showOptions ? "Hide options" : "Category or deadline"}
            </button>
            <div style={{ flex: 1 }} />
            <button
              type="button"
              onClick={addGoalManually}
              disabled={!canAct}
              style={{
                background: "none", border: "none", padding: "0 2px", fontSize: 13, fontWeight: 500,
                color: MUTED, textDecoration: "underline", textUnderlineOffset: 2,
                opacity: canAct ? 1 : 0.4, cursor: canAct ? "pointer" : "default",
              }}
            >
              Just add it
            </button>
            <button
              onClick={breakItDown}
              disabled={!canAct}
              className="btn-primary"
              style={{ ...primaryBtn, opacity: canAct ? 1 : 0.4, cursor: canAct ? "pointer" : "default" }}
            >
              Break it down for me
            </button>
          </div>

          {showOptions && (
            <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
              <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ ...inputStyle, width: 130, background: SURFACE }}>
                {categoryKeys.map((c) => <option key={c}>{c}</option>)}
              </select>
              <DatePickerButton
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                title="Give it a deadline and every milestone/action gets a date spread automatically around your existing events and tasks, instead of landing undated"
                placeholder="Deadline"
              />
            </div>
          )}

          <div style={{ borderTop: `1px solid ${BORDER}`, marginTop: 16, paddingTop: 12 }}>
            <button
              onClick={() => setCoachOpen(true)}
              className="hoverable"
              style={{
                display: "inline-flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: 0,
                fontSize: 12.5, fontWeight: 500, color: MUTED, cursor: "pointer",
              }}
            >
              Not sure yet? Talk it through with AI instead
            </button>
          </div>
          </>
          )}
          {planError && <div style={{ fontSize: 12, color: "#B03A3A", marginTop: 8 }}>{planError}</div>}
        </div>
      )}

      {coachOpen && (
        <GoalCoachModal
          categoryKeys={categoryKeys}
          defaultCategory={category}
          onAddGoal={onAddGoal}
          onAddMilestone={onAddMilestone}
          onAddAction={onAddAction}
          onClose={() => setCoachOpen(false)}
          stressLightened={stressLightened}
        />
      )}

      {goals.length === 0 ? (
        <EmptyState text="No goals yet." icon="select-target-crosshair-1" />
      ) : (
          // A loose scatter of doodle tiles to tap into, not an expanding list — each
          // goal's own full page (milestones, actions, editing, everything GoalCard
          // does) opens on tap instead of unfolding in place. wrap/minmax so this reads
          // as a real grid once there's room for more than one across, single-column on
          // a narrow phone.
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 14 }}>
            {goals.map((g) => (
              <GoalTile key={g.id} goal={g} nextStep={nextGoalStep(g)} onOpen={() => setOpenGoalId(g.id)} />
            ))}
          </div>
      )}
    </div>
  );
}
