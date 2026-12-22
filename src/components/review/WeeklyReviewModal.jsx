import { useState } from "react";
import { ListChecks } from "lucide-react";
import { FIELD_TINT, HABIT_COLOR, INK, MUTED, PRIMARY_TEXT_ON_TINT, PRIMARY_TINT, TASK_COLOR, serifFont } from "../../lib/constants";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { addDays, formatDuration, startOfWeek, toISO } from "../../lib/dateHelpers";
import { ghostBtn, modalStyle, overlayStyle } from "../../lib/styles";
import { EmptyState } from "../shared/Misc";
import ModalPortal from "../shared/ModalPortal";
import Confetti from "../shared/Confetti";

// Same reflective-moment treatment as onboarding's opener — asked once, every time the
// review opens, before the stats. Not persisted anywhere: it's a beat to land on before
// the numbers, not a tracked mood metric. Flat brand tint, translucent glass cards —
// no gradient blur, stays in the brand's own colors.
const MOOD_OPTIONS = ["Pretty good", "Kind of a lot", "Rough one", "Not sure"];

function StatTile({ value, label }) {
  return (
    <div style={{ flex: 1, borderRadius: 12, padding: "10px 8px", textAlign: "center", background: FIELD_TINT }}>
      <div style={{ fontFamily: serifFont, fontSize: 19, color: INK }}>{value}</div>
      <div style={{ fontSize: 10, color: MUTED, marginTop: 2 }}>{label}</div>
    </div>
  );
}

function InsightCard({ title, body }) {
  return (
    <div style={{ borderRadius: 12, padding: "10px 12px", marginBottom: 8, background: FIELD_TINT }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: PRIMARY_TEXT_ON_TINT, marginBottom: 2 }}>{title}</div>
      <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.4 }}>{body}</div>
    </div>
  );
}

function ReviewSection({ title, items, color }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--body-text, #5A6472)", marginBottom: 6 }}>{title}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {items.map((it, i) => (
          <div key={i} style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ width: 6, height: 6, borderRadius: 3, background: color.border, flexShrink: 0 }} />
            <div>{it}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function WeeklyReviewModal({ tasks, goals, habits, onClose }) {
  const [moodStep, setMoodStep] = useState(true);
  const CATEGORY_COLORS = useCategoryColors();
  const weekStart = toISO(startOfWeek(new Date()));
  const weekEnd = toISO(addDays(startOfWeek(new Date()), 6));
  const inWeek = (iso) => iso && iso >= weekStart && iso <= weekEnd;

  // Education deadlines (the assignment/test itself) used to get their own separate
  // "Education items completed" section here, alongside "Tasks completed" — but every
  // Education work session IS a task, so this just doubled up on the same underlying
  // work with a second, differently-worded list. One list now.
  const tasksDone = tasks.filter((t) => t.done && inWeek(t.date));
  const actionsDone = [];
  goals.forEach((g) => g.milestones.forEach((m) => m.actions.forEach((a) => {
    if (a.done && inWeek(a.dueDate)) actionsDone.push({ goal: g.title, title: a.title });
  })));
  const habitStats = habits.map((h) => ({ title: h.title, count: h.doneDates.filter((d) => inWeek(d)).length })).filter((h) => h.count > 0);

  const totalWins = tasksDone.length + actionsDone.length;
  const isSunday = new Date().getDay() === 0;

  // Time actually focused this week — only tasks finished through a Focus Session carry
  // a real actualMinutes (see setTaskDone), so this is real elapsed time, not a guess.
  const focusedMin = tasksDone.reduce((sum, t) => sum + (t.actualMinutes || 0), 0);
  const habitCheckIns = habitStats.reduce((sum, h) => sum + h.count, 0);

  // "How close were your estimates" — only over the subset of this week's finished tasks
  // that actually have both a planned duration AND a real tracked time, so it's never
  // computed from a guess on either side.
  const tracked = tasksDone.filter((t) => t.duration > 0 && t.actualMinutes != null);
  const paceInsight = (() => {
    if (tracked.length === 0) return null;
    const avgRatio = tracked.reduce((sum, t) => sum + t.actualMinutes / t.duration, 0) / tracked.length;
    if (avgRatio >= 0.85 && avgRatio <= 1.15) return "Your estimates were close to how long things took this week.";
    if (avgRatio > 1.15) return `Tracked sessions ran about ${Math.round((avgRatio - 1) * 100)}% longer than planned this week. Worth padding your estimates a little.`;
    return `Tracked sessions wrapped up about ${Math.round((1 - avgRatio) * 100)}% faster than planned this week.`;
  })();

  return (
    <ModalPortal>
    <div className="sheet-overlay" style={overlayStyle} onClick={onClose}>
      <style>{`.mood-card-scroll::-webkit-scrollbar { display: none; }`}</style>
      {isSunday && !moodStep && <Confetti />}
      {moodStep ? (
        <div className="sheet-surface" style={{ ...modalStyle, background: PRIMARY_TINT, width: 420, maxHeight: "80dvh", overflow: "hidden", position: "relative" }} onClick={(e) => e.stopPropagation()}>
          <div style={{ padding: "20px 4px 4px" }}>
            <div style={{ fontSize: 11, letterSpacing: "0.06em", color: MUTED, marginBottom: 10 }}>WEEKLY REVIEW</div>
            <div style={{ fontFamily: serifFont, fontStyle: "italic", fontWeight: 500, fontSize: 26, color: INK, letterSpacing: -0.3, lineHeight: 1.2, marginBottom: 22 }}>How was your week?</div>
            <div className="mood-card-scroll" style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", margin: "0 -4px", padding: "2px 4px 8px", scrollbarWidth: "none" }}>
              {MOOD_OPTIONS.map((m) => (
                <button
                  key={m}
                  onClick={() => setMoodStep(false)}
                  style={{ textAlign: "left", display: "flex", alignItems: "flex-end", flexShrink: 0, scrollSnapAlign: "start", width: 120, height: 150, padding: 14, borderRadius: 18, fontSize: 14, fontWeight: 500, border: "none", background: "rgba(255,255,255,0.6)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", color: INK, cursor: "pointer" }}
                >
                  {m}
                </button>
              ))}
            </div>
            <button onClick={() => setMoodStep(false)} style={{ border: "none", background: "none", marginTop: 10, fontSize: 12, color: MUTED, padding: 0, cursor: "pointer" }}>Skip to my numbers</button>
          </div>
        </div>
      ) : (
      <div className="sheet-surface" style={{ ...modalStyle, width: 420, maxHeight: "80dvh", overflowY: "auto" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ fontFamily: serifFont, fontSize: 24, fontWeight: 500, letterSpacing: -0.25, marginBottom: 2, display: "flex", alignItems: "center", gap: 8 }}><ListChecks size={20} color={PRIMARY_TEXT_ON_TINT} strokeWidth={2} /> Weekly Review</div>
        <div style={{ fontSize: 12.5, color: "#93A0AD", marginBottom: 16 }}>{weekStart} to {weekEnd}</div>

        {totalWins === 0 && habitStats.length === 0 ? (
          <EmptyState text="Nothing marked done this week yet. Come back once you've checked a few things off." />
        ) : (
          <>
            <div style={{ marginBottom: 14 }}>
              <div style={{ fontFamily: serifFont, fontSize: 32, color: INK, lineHeight: 1 }}>{totalWins}</div>
              <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>{totalWins === 1 ? "thing" : "things"} finished this week</div>
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              <StatTile value={tasksDone.length} label="tasks done" />
              <StatTile value={focusedMin > 0 ? formatDuration(focusedMin) : "–"} label="focused" />
              <StatTile value={habitCheckIns} label="habit check-ins" />
            </div>

            {paceInsight && <InsightCard title="A plan that learns your pace" body={paceInsight} />}

            {tasksDone.length > 0 && (
              <ReviewSection title={`Tasks completed (${tasksDone.length})`} items={tasksDone.map((t) => t.title)} color={TASK_COLOR} />
            )}
            {actionsDone.length > 0 && (
              <ReviewSection title={`Goal actions completed (${actionsDone.length})`} items={actionsDone.map((a) => `${a.title} · ${a.goal}`)} color={CATEGORY_COLORS.Personal} />
            )}
            {habitStats.length > 0 && (
              <ReviewSection title="Habits kept up" items={habitStats.map((h) => `${h.title} · ${h.count}x this week`)} color={HABIT_COLOR} />
            )}
          </>
        )}

        <button onClick={onClose} style={{ ...ghostBtn, width: "100%", marginTop: 12 }}>Close</button>
      </div>
      )}
    </div>
    </ModalPortal>
  );
}
