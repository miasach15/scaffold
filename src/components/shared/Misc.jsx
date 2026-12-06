import { useRef } from "react";
import { Calendar } from "lucide-react";
import { FIELD_TINT, INK, MUTED, PRIMARY, PRIMARY_TEXT_ON_TINT, PRIMARY_TINT, SURFACE, serifFont } from "../../lib/constants";
import { formatShortDate } from "../../lib/dateHelpers";
import { noTypeDateProps } from "../../lib/styles";
import FreehandIcon from "./FreehandIcon";

// The brand kit's monogram — the "S" mark, transparent background. Shared so every
// wordmark (Sidebar, AuthScreen, OnboardingQuiz) uses the exact same mark.
// `recolor`: once signed in, the Sidebar's copy (top-left, every page) tracks the
// user's chosen accent color instead of staying the fixed brand purple/coral — masks the
// PNG's alpha channel with the current --primary CSS var so the whole mark becomes one
// solid theme color. The pre-login mark (AuthScreen/OnboardingQuiz) stays native-colored,
// since there's no "your color" yet at that point.
export function Monogram({ size = 28, recolor = false }) {
  if (recolor) {
    return (
      <div
        role="img"
        aria-label="Scaffold"
        style={{
          // The true accent color, not PRIMARY_TEXT_ON_TINT's contrast-darkened variant —
          // that's meant for small TEXT sitting on a pale tint, and darkening a bright
          // preset like Coral down to clear a text-contrast bar turns a solid brand mark
          // this size muddy/brownish instead of just... Coral.
          width: size, height: size, flexShrink: 0, background: PRIMARY,
          WebkitMaskImage: "url(/logo-mark.png)", maskImage: "url(/logo-mark.png)",
          WebkitMaskSize: "contain", maskSize: "contain",
          WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat",
          WebkitMaskPosition: "center", maskPosition: "center",
        }}
      />
    );
  }
  return <img src="/logo-mark.png" width={size} height={size} alt="" style={{ display: "block", flexShrink: 0 }} />;
}

// A date field that shows only a calendar icon (plus the picked date once there is one)
// instead of a typeable mm/dd/yyyy box — a lot of people don't realize that box has a
// clickable picker and just try to type the date out, which is slower and easy to get
// wrong. The real `<input type="date">` stays in the DOM (still needed for the native
// picker and for form semantics) but is fully invisible and un-clickable; the button
// calls `showPicker()` on it directly. Falls back to focusing it on browsers without
// `showPicker` (older Safari/Firefox) — typing is still blocked there too via
// `noTypeDateProps`, so at worst you fall back to the icon-only look without the popup.
export function DatePickerButton({ value, onChange, title, placeholder = "Add date", style, inputRef }) {
  const ownRef = useRef(null);
  const ref = inputRef || ownRef;
  const open = () => {
    const el = ref.current;
    if (!el) return;
    if (typeof el.showPicker === "function") {
      try { el.showPicker(); } catch { el.focus(); }
    } else {
      el.focus();
    }
  };
  return (
    <button
      type="button"
      onClick={open}
      title={title}
      style={{
        position: "relative", display: "inline-flex", alignItems: "center", gap: 6,
        padding: "8px 10px", borderRadius: 8, border: "none", background: FIELD_TINT,
        fontSize: 13, color: value ? "#1A1A2E" : MUTED, cursor: "pointer", whiteSpace: "nowrap",
        ...style,
      }}
    >
      <Calendar size={14} strokeWidth={2.2} color={PRIMARY_TEXT_ON_TINT} style={{ flexShrink: 0 }} />
      {value ? formatShortDate(value) : placeholder}
      <input
        ref={ref}
        type="date"
        value={value || ""}
        onChange={onChange}
        {...noTypeDateProps}
        tabIndex={-1}
        aria-hidden="true"
        // Sized to cover the whole button (not a 1x1px speck) — showPicker() needs a
        // real, rendered anchor to position its popup against, and on iOS Safari it
        // silently no-ops instead of throwing when the input it's called on is
        // effectively zero-size, which is why tapping this button did nothing on phone.
        // pointerEvents stays "none" so the tap is still handled by the button itself
        // (and opens the picker from anywhere in it, not just wherever a real date
        // input's own tiny calendar-icon hit area happens to be).
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", margin: 0, opacity: 0, pointerEvents: "none", border: "none", padding: 0 }}
      />
    </button>
  );
}

// `right` is an optional slot for a page-specific stat/badge next to the title (e.g.
// Habits' "Weekly Completion: N%") — every other page just leaves it out.
export function SectionHeader({ title, subtitle, right }) {
  return (
    <div style={{ marginBottom: 20, display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
      <div>
        <div style={{ fontFamily: serifFont, fontSize: 34, fontWeight: 400, color: INK, letterSpacing: -0.3, lineHeight: 1.1 }}>{title}</div>
        {subtitle && <div style={{ fontSize: 13.5, color: "#8B95A1", marginTop: 4 }}>{subtitle}</div>}
      </div>
      {right && <div style={{ flexShrink: 0 }}>{right}</div>}
    </div>
  );
}
// A plain, normal-case label with a hairline underneath — a section break made of type
// and a line, not an uppercase-tracked pill. The pill read as a stock template signature
// repeated on every page; a rule under the text does the same "here's a new group" job
// without looking manufactured.
export function SubHeader({ children }) {
  return <div style={{ fontSize: 13.5, fontWeight: 700, color: "#4A5568", margin: "20px 0 10px", paddingBottom: 6, borderBottom: "1px solid #EDEDED" }}>{children}</div>;
}
export function AddRow({ children }) {
  return <div style={{ display: "flex", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>{children}</div>;
}
export function List({ children }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>;
}
// `icon` is optional — a hand-drawn Freehand icon name (see FreehandIcon), only worth
// passing for a page's one main empty state, not every small "nothing here" line in the
// app, so it stays a rare, deliberate touch instead of visual noise everywhere.
export function EmptyState({ text, icon }) {
  if (!icon) return <div style={{ fontSize: 13, color: "#B4BCC5", padding: "14px 0" }}>{text}</div>;
  return (
    <div style={{ textAlign: "center", padding: "28px 0 18px" }}>
      <FreehandIcon name={icon} size={56} color="#D7DBE2" style={{ marginBottom: 10 }} />
      <div style={{ fontSize: 13, color: "#B4BCC5" }}>{text}</div>
    </div>
  );
}
export function ProgressBar({ done, total, color, track }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div>
      <div style={{ height: 5, borderRadius: 3, background: track || "rgba(0,0,0,0.06)", overflow: "hidden" }}>
        <div style={{ height: "100%", width: "100%", background: color.text, borderRadius: 3, transform: `scaleX(${pct / 100})`, transformOrigin: "left", transition: "transform .2s" }} />
      </div>
      <div style={{ fontSize: 10.5, color: color.text, opacity: 0.8, marginTop: 3, fontWeight: 600 }}>{done} of {total} done</div>
    </div>
  );
}
// Active = a light tinted chip with dark text, not a solid fill — a filter can list any
// number of options and wrap across lines, so (unlike a 2-3-option segmented control) it
// never gets a shared track to sit on; a solid black chip repeated down a wrapped list
// of filters was too much black on its own. Rounded rect, never a pill. `color` is
// unused now (kept so existing call sites don't need to drop the prop) — filtering by
// category doesn't need the category's own color repeated here; the label already says
// which one it is.
// `color` (optional) is a resolved category/swatch color ({bg, border, text}) — passed
// when the filter is actually filtering by a real category (a goal's category, a
// subject that lives entirely under School), so every chip stays visibly that
// category's own color even at rest, instead of every category flattening to the same
// generic gray until clicked (a plain gray rest state was also too close to the white
// card it sat in to read as a chip at all). Active = the stronger `border` tone;
// resting = the pale `bg` tint — same color family, just less of it. Never the
// category's `text` hue for the label itself, though — same "color is a mark, not
// text" rule as everywhere else; the label stays a neutral, always-readable ink.
export function FilterPill({ label, active, color, onClick }) {
  const bg = color ? color.bg : PRIMARY_TINT;
  return (
    <button onClick={onClick} style={{ padding: "7px 13px", borderRadius: 10, fontSize: 12.5, fontWeight: 500, border: "none", background: active ? bg : FIELD_TINT, color: active ? "#1A1A2E" : "#6B7280" }}>
      {label}
    </button>
  );
}

// An iOS-style toggle switch — a label-plus-switch row reads as one settings item at a
// glance, where a full-width "Turn on/off X" button makes the viewer read the whole
// label just to find out which state it's already in.
export function Switch({ on, onChange, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => !disabled && onChange(!on)}
      disabled={disabled}
      style={{
        position: "relative", width: 46, height: 27, borderRadius: 14, border: "none", padding: 0, flexShrink: 0,
        background: on ? PRIMARY : "#D9DEE4",
        transition: "background-color .2s ease", cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.55 : 1,
      }}
    >
      <span
        style={{
          position: "absolute", top: 2, left: on ? 21 : 2, width: 23, height: 23, borderRadius: "50%",
          background: SURFACE, boxShadow: "0 1px 3px rgba(0,0,0,0.28)",
          transition: "left .22s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
    </button>
  );
}
