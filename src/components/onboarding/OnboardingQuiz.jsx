import { useState } from "react";
import { CATEGORY_COLOR_SWATCHES, DEFAULT_CATEGORY_KEYS, FALLBACK_CATEGORY_COLOR_ROTATION, HABIT_COLOR, INK, MUTED, PRIMARY_TINT, THEME_PRESETS, serifFont } from "../../lib/constants";
import { decimalToTimeInput, timeToDecimal } from "../../lib/dateHelpers";
import { useCategoryColors } from "../../hooks/CategoryColorsContext";
import { Monogram } from "../shared/Misc";
import { primaryBtn } from "../../lib/styles";
import CategoryEditor from "../shared/CategoryEditor";

const FOCUS_TIME_OPTIONS = ["Morning", "Afternoon", "Evening", "Late night"];
const STRUGGLE_OPTIONS = ["Getting started", "Staying focused", "Procrastination", "Time management", "Remembering things"];

// A translucent "glass" surface for anything that needs to sit readably on top of this
// screen's flat brand-tint backdrop — the capsule input, the habit-pick cards, the
// category editor's own panel, the Back button. Deliberately the one place in the app
// that uses a pill/glass look instead of the usual flat opaque surface — this screen
// borrows a different, more expressive reference on purpose (see the user's request),
// everywhere else stays flat. A flat tint, not a blurred gradient — kept to the brand's
// own colors, no ombre.
const glassSurface = { background: "rgba(255,255,255,0.6)", backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" };

// Same opening-flow accent as AuthScreen — Sky, matching the dedicated "scaffold-opening"
// launch screen in Figma — not the user's own app theme (which doesn't exist yet at this
// point anyway).
const SKY = THEME_PRESETS.sky.primary;

// A small, broadly-appealing slice of the full SUGGESTED_HABITS pool (see constants.js) —
// onboarding is a first impression, not the place to dump all 30 options on someone.
// HabitsView's own "suggested" picker still offers the full list later, once they're
// actually looking for more.
const ONBOARDING_HABIT_SUGGESTIONS = ["Drink 8 glasses of water", "Stretch", "Journal", "Read 10 pages", "Walk outside", "Go to bed by 11", "Plan tomorrow", "Move your body"];

export default function OnboardingQuiz({ onComplete }) {
  // No CategoryColorsProvider exists yet at this point (onboarding happens before one is
  // ever set up), so this is just the plain default palette — fine for the original 4,
  // but a brand-new custom category needs its own fallback color below.
  const CATEGORY_COLORS = useCategoryColors();
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [categoryKeys, setCategoryKeys] = useState(DEFAULT_CATEGORY_KEYS);
  const [habitPicks, setHabitPicks] = useState([]);
  const [bestFocusTime, setBestFocusTime] = useState(null);
  const [biggestStruggle, setBiggestStruggle] = useState(null);
  const [bedtimeHour, setBedtimeHour] = useState(null);
  // Whichever category plays the Education/Grades role — starts as "School" (the
  // permanent one, see CategoryEditor's protectedKey) but tracks a rename here too, same
  // as App.jsx's renameCategory does post-onboarding.
  const [eduKey, setEduKey] = useState(DEFAULT_CATEGORY_KEYS[0]);

  const colorFor = (key, i) => CATEGORY_COLORS[key] || CATEGORY_COLOR_SWATCHES[FALLBACK_CATEGORY_COLOR_ROTATION[i % FALLBACK_CATEGORY_COLOR_ROTATION.length]];
  const categoryColorMap = Object.fromEntries(categoryKeys.map((k, i) => [k, colorFor(k, i)]));

  const renameCategory = (oldKey, newKey) => {
    const trimmed = newKey.trim();
    if (!trimmed || trimmed === oldKey || categoryKeys.includes(trimmed)) return;
    setCategoryKeys((ks) => ks.map((k) => (k === oldKey ? trimmed : k)));
    if (oldKey === eduKey) setEduKey(trimmed);
  };
  const addCategory = (name2) => {
    const trimmed = name2.trim();
    if (!trimmed || categoryKeys.includes(trimmed)) return;
    setCategoryKeys((ks) => [...ks, trimmed]);
  };
  const removeCategory = (key) => {
    if (categoryKeys.length <= 1) return;
    if (key === eduKey) return; // permanent — Education/Grades tasks always need somewhere to land
    setCategoryKeys((ks) => ks.filter((k) => k !== key));
  };

  const toggleHabit = (h) => setHabitPicks((hs) => (hs.includes(h) ? hs.filter((x) => x !== h) : [...hs, h]));

  const steps = ["Name", "Categories", "Habits", "About you", "Done"];
  const lastStep = steps.length - 1;
  const finish = () => onComplete({ name: name.trim(), categoryKeys, habitPicks, workStyle: "Mix of both", educationCategory: eduKey, bestFocusTime, biggestStruggle, bedtimeHour });
  const skip = () => onComplete({ name: "", categoryKeys: DEFAULT_CATEGORY_KEYS, habitPicks: [], workStyle: "Mix of both", educationCategory: DEFAULT_CATEGORY_KEYS[0], bestFocusTime: null, biggestStruggle: null, bedtimeHour: null });

  const glassBtn = { padding: "10px 16px", borderRadius: 14, border: "none", fontSize: 13, fontWeight: 500, color: INK, whiteSpace: "nowrap", minHeight: 40, ...glassSurface };

  return (
    <div style={{ fontFamily: "'DM Sans', -apple-system, sans-serif", background: PRIMARY_TINT, minHeight: "100dvh", position: "relative", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400;1,700&display=swap');
        * { box-sizing: border-box; }
        button { font-family: inherit; cursor: pointer; transition: transform .12s ease, box-shadow .15s ease, background-color .15s ease; }
        button:active:not(:disabled) { transform: scale(0.97); }
        input { font-family: inherit; }
        input:focus { outline: none; box-shadow: 0 0 0 3px rgba(130,144,216,0.18); }
        .onboard-habit-scroll { scrollbar-width: none; }
        .onboard-habit-scroll::-webkit-scrollbar { display: none; }

        @keyframes onboardIn { from { opacity: 0; transform: translateY(10px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
        .onboard-card { animation: onboardIn 0.5s cubic-bezier(.16,1,.3,1) both; }
        @media (prefers-reduced-motion: reduce) {
          .onboard-card { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; }
        }
      `}</style>
      <div className="onboard-card" style={{ position: "relative", width: 460, maxWidth: "100%", padding: 28 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 24 }}>
          <Monogram size={26} />
          <div style={{ fontFamily: serifFont, fontSize: 22, color: INK, letterSpacing: -0.3 }}>Scaffold</div>
        </div>
        <div style={{ display: "flex", gap: 5, marginBottom: 26 }}>
          {steps.map((s, i) => (
            <div key={s} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= step ? SKY : "rgba(26,26,46,0.12)", transition: "background-color .2s ease" }} />
          ))}
        </div>

        {step === 0 && (
          <div>
            <div style={{ fontFamily: serifFont, fontStyle: "italic", fontWeight: 500, fontSize: 28, color: INK, letterSpacing: -0.3, marginBottom: 8, lineHeight: 1.15 }}>What should we call you?</div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 20 }}>Just for a personal touch, totally optional.</div>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              style={{ ...glassSurface, width: "100%", padding: "12px 18px", borderRadius: 999, border: "none", color: INK, fontSize: 14 }}
              onKeyDown={(e) => e.key === "Enter" && setStep(1)}
            />
          </div>
        )}

        {step === 1 && (
          <div>
            <div style={{ fontFamily: serifFont, fontStyle: "italic", fontWeight: 500, fontSize: 28, color: INK, letterSpacing: -0.3, marginBottom: 8, lineHeight: 1.15 }}>Your categories</div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 16 }}>Rename, add, or remove: these are yours. School can be renamed, just not removed.</div>
            <div style={{ ...glassSurface, borderRadius: 18, padding: 16 }}>
              <CategoryEditor categoryKeys={categoryKeys} categoryColors={categoryColorMap} onRename={renameCategory} onAdd={addCategory} onRemove={removeCategory} protectedKey={eduKey} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <div style={{ fontFamily: serifFont, fontStyle: "italic", fontWeight: 500, fontSize: 28, color: INK, letterSpacing: -0.3, marginBottom: 8, lineHeight: 1.15 }}>Any habits you want to start with?</div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 16 }}>These'll already be in your Habits list. You can always add more later.</div>
            <div className="onboard-habit-scroll" style={{ display: "flex", gap: 10, overflowX: "auto", scrollSnapType: "x mandatory", margin: "0 -28px", padding: "2px 28px 8px" }}>
              {ONBOARDING_HABIT_SUGGESTIONS.map((h) => {
                const picked = habitPicks.includes(h);
                return (
                  <button
                    key={h}
                    onClick={() => toggleHabit(h)}
                    style={{
                      textAlign: "left", display: "flex", alignItems: "flex-end", flexShrink: 0, scrollSnapAlign: "start",
                      width: 128, height: 160, padding: 14, borderRadius: 18, fontSize: 14, fontWeight: 500, border: "none",
                      background: picked ? HABIT_COLOR.bg : "rgba(255,255,255,0.6)",
                      backdropFilter: picked ? "none" : "blur(8px)", WebkitBackdropFilter: picked ? "none" : "blur(8px)",
                      color: picked ? HABIT_COLOR.text : INK,
                    }}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div>
            <div style={{ fontFamily: serifFont, fontStyle: "italic", fontWeight: 500, fontSize: 28, color: INK, letterSpacing: -0.3, marginBottom: 8, lineHeight: 1.15 }}>A bit about how you work</div>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 18 }}>Helps Scaffold tailor things to you. Skip anything that doesn't fit.</div>

            <div style={{ fontSize: 13, fontWeight: 600, color: INK, marginBottom: 8 }}>When do you focus best?</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
              {FOCUS_TIME_OPTIONS.map((o) => (
                <button
                  key={o}
                  onClick={() => setBestFocusTime((cur) => (cur === o ? null : o))}
                  style={{
                    padding: "9px 16px", borderRadius: 999, border: "none", fontSize: 13, fontWeight: 500,
                    background: bestFocusTime === o ? SKY : "rgba(255,255,255,0.6)",
                    backdropFilter: bestFocusTime === o ? "none" : "blur(8px)", WebkitBackdropFilter: bestFocusTime === o ? "none" : "blur(8px)",
                    color: bestFocusTime === o ? "#fff" : INK,
                  }}
                >
                  {o}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 13, fontWeight: 600, color: INK, marginBottom: 8 }}>What's your biggest struggle?</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
              {STRUGGLE_OPTIONS.map((o) => (
                <button
                  key={o}
                  onClick={() => setBiggestStruggle((cur) => (cur === o ? null : o))}
                  style={{
                    padding: "9px 16px", borderRadius: 999, border: "none", fontSize: 13, fontWeight: 500,
                    background: biggestStruggle === o ? SKY : "rgba(255,255,255,0.6)",
                    backdropFilter: biggestStruggle === o ? "none" : "blur(8px)", WebkitBackdropFilter: biggestStruggle === o ? "none" : "blur(8px)",
                    color: biggestStruggle === o ? "#fff" : INK,
                  }}
                >
                  {o}
                </button>
              ))}
            </div>

            <div style={{ fontSize: 13, fontWeight: 600, color: INK, marginBottom: 8 }}>What time do you usually go to bed?</div>
            <input
              type="time"
              value={decimalToTimeInput(bedtimeHour)}
              onChange={(e) => setBedtimeHour(e.target.value ? timeToDecimal(e.target.value) : null)}
              style={{ ...glassSurface, padding: "10px 16px", borderRadius: 999, border: "none", color: INK, fontSize: 14 }}
            />
          </div>
        )}

        {step === 4 && (
          <div>
            <div style={{ fontFamily: serifFont, fontStyle: "italic", fontWeight: 500, fontSize: 28, color: INK, letterSpacing: -0.3, marginBottom: 8, lineHeight: 1.15 }}>{name ? `You're all set, ${name}.` : "You're all set."}</div>
            {habitPicks.length > 0 && (
              <div style={{ fontSize: 13.5, color: MUTED, lineHeight: 1.6 }}>
                Starting with {habitPicks.length} habit{habitPicks.length === 1 ? "" : "s"}.
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, marginTop: 26 }}>
          {step > 0 && <button onClick={() => setStep((s) => s - 1)} style={glassBtn}>Back</button>}
          <div style={{ flex: 1 }} />
          {step < lastStep ? (
            <button onClick={() => setStep((s) => s + 1)} className="btn-primary" style={primaryBtn}>Next</button>
          ) : (
            <button onClick={finish} className="btn-primary" style={primaryBtn}>Get started</button>
          )}
        </div>
        {step < lastStep && (
          <button onClick={skip} style={{ border: "none", background: "none", marginTop: 10, fontSize: 12, color: MUTED, padding: 0 }}>Skip for now</button>
        )}
      </div>
    </div>
  );
}
