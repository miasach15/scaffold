import { PRIMARY, PRIMARY_TINT } from "../../lib/constants";

// A soft, static field of blurred color behind a reflective question moment — onboarding's
// "what should we call you" opener and Weekly Review's new "how was your week" opener (see
// both call sites). Reserved for exactly those two moments: everywhere else in the app
// stays flat per the house style, so this only reads as special because it's rare. Static
// (no drift/motion) on purpose — nothing here needs a prefers-reduced-motion guard.
// CORAL (#FF9286) is the brand kit's mark-only accent color; used here as a literal since
// it's not yet a shared constants.js export anywhere else.
const CORAL = "#FF9286";

// `accent` defaults to the user's own theme color (PRIMARY), but onboarding runs before
// any theme is set up — it passes its own fixed Sky accent instead so this doesn't render
// an unresolved CSS var.
export default function GradientBlobs({ accent = PRIMARY }) {
  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "hidden", borderRadius: "inherit" }}>
      <div style={{ position: "absolute", width: 220, height: 220, borderRadius: "50%", background: accent, top: -50, right: -60, filter: "blur(60px)", opacity: 0.45 }} />
      <div style={{ position: "absolute", width: 200, height: 200, borderRadius: "50%", background: CORAL, bottom: 40, left: -70, filter: "blur(60px)", opacity: 0.35 }} />
      <div style={{ position: "absolute", width: 180, height: 180, borderRadius: "50%", background: PRIMARY_TINT, top: "40%", right: -50, filter: "blur(50px)", opacity: 0.8 }} />
    </div>
  );
}
