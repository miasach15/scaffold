import { useEffect, useRef, useState } from "react";

// Half coral, half blue-purple — the brand kit's own two accent colors (Coral #FF9286,
// Blue-Purple #8290D8), hardcoded rather than read from constants.js since this burst
// is always these two exact brand colors, never the user's own chosen accent theme.
const BURST_COLORS = ["#FF9286", "#8290D8"];
const BURST_COUNT = 8;

// A little satisfying "pop" the moment something flips to done — not just an instant
// state swap. Small positive feedback like this matters more than it sounds for ADHD
// motivation, where task completion often needs its own little reward to register. The
// tick itself draws on (not an instant icon swap) and a small ring of brand-colored dots
// flies outward, same "every checkbox is a small win" as the marketing site's own
// icons-pop-in/underline-draws-itself motion. `prefers-reduced-motion` is handled by the
// app-wide catch-all in App.jsx (every animation/transition here collapses to ~0ms), so
// nothing extra is needed for that beyond the haptic, which isn't CSS and needs its own
// check. `size` defaults to the standard 18px list-row checkbox everywhere; a tighter
// spot (a calendar block, barely taller than that) can pass a smaller value and still
// get the same rounded-square/pop-on-complete language instead of a bespoke toggle.
export default function Checkbox({ checked, onClick, color, size = 18, title }) {
  const [pop, setPop] = useState(false);
  const wasChecked = useRef(checked);
  const iconSize = Math.round(size * 0.67);
  const radius = Math.max(3, Math.round(size * 0.28));

  useEffect(() => {
    if (checked && !wasChecked.current) {
      setPop(true);
      const t = setTimeout(() => setPop(false), 300);
      // Vibration isn't a CSS animation/transition, so the global reduced-motion rule
      // doesn't touch it — check directly before firing it.
      if (navigator.vibrate && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(10);
      wasChecked.current = checked;
      return () => clearTimeout(t);
    }
    wasChecked.current = checked;
  }, [checked]);

  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        width: size, height: size, borderRadius: radius, border: `1.5px solid ${checked ? color.border : "var(--check-border, #D1D5DB)"}`,
        background: checked ? color.border : "var(--check-bg, #fff)", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
        position: "relative", transform: pop ? "scale(1.2)" : "scale(1)",
        transition: "transform 300ms cubic-bezier(.34,1.56,.64,1), background-color 150ms, border-color 150ms",
      }}
    >
      {checked && (
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" style={{ overflow: "visible", display: "block" }}>
          <path
            d="M4 12.5l5 5L20 6" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"
            style={{ strokeDasharray: 24, strokeDashoffset: 24, animation: "checkboxTickDraw 240ms ease-out forwards" }}
          />
        </svg>
      )}
      {pop && Array.from({ length: BURST_COUNT }, (_, i) => (
        <span
          key={i}
          style={{
            position: "absolute", left: "50%", top: "50%", width: Math.max(3, Math.round(size * 0.18)), height: Math.max(3, Math.round(size * 0.18)),
            borderRadius: "50%", background: BURST_COLORS[i % BURST_COLORS.length],
            "--burst-angle": `${(360 / BURST_COUNT) * i}deg`, "--burst-dist": `${Math.round(size * 0.9)}px`,
            animation: "checkboxBurst 420ms ease-out forwards", pointerEvents: "none",
          }}
        />
      ))}
    </button>
  );
}
