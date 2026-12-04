import { BORDER, INK, MUTED, PAPER_BG, PRIMARY_BTN_BG, SURFACE } from "./constants";

// Explicit background/color — without them a native <input>/<select> just falls back
// to the browser's own white-box rendering, which stands out as a flat white hole once
// the rest of the page has a real dark theme (see useDarkMode).
// A flat tinted fill, not a white box outlined in gray — a thin hairline border around
// an otherwise-white shape is the single most obvious "generic AI-made UI" tell there
// is (see cardStyle/ghostBtn/suggestionChip below, same fix). FIELD_TINT reads as a
// real, filled form field without needing a visible line to say so.
const FIELD_TINT = "#F1F2F6";
export const inputStyle = { padding: "9px 11px", borderRadius: 12, border: "none", background: FIELD_TINT, color: INK, fontSize: 14, outline: "none" };
export const labelStyle = { fontSize: 11.5, fontWeight: 600, color: MUTED, display: "block", marginBottom: 4 };
// Bigger, rounder hit targets than a typical web button — minHeight matches the ~40-44px
// touch-target floor the rest of the app already uses for anything tappable (see
// TodaySection's overdue-row controls), so every shared button reads as genuinely easy
// to hit, not just visually soft. Tinted fill instead of a bordered white box, same
// reasoning as inputStyle above.
export const ghostBtn = { padding: "10px 16px", borderRadius: 14, border: "none", background: FIELD_TINT, fontSize: 13, fontWeight: 600, color: MUTED, whiteSpace: "nowrap", minHeight: 40 };
// Flat, not a gradient — a solid-color button reads as a real, considered product;
// a diagonal gradient slapped on every button is the single most obvious "made by an
// AI, in a hurry" tell there is. The user's own accent color, not a flat black Ink
// fill — a black "primary" button everywhere regardless of what color someone actually
// picked read as too corporate. The label is always the brand's cream — never swapped
// for Ink depending on the color — so PRIMARY_BTN_BG (see constants.js's
// fillForLightText) is the accent darkened just enough for cream to stay legible,
// not the raw, lighter PRIMARY_DARK everything else reads.
export const primaryBtn = { padding: "11px 20px", borderRadius: 14, border: "none", background: PRIMARY_BTN_BG, color: PAPER_BG, fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", minHeight: 40 };
export const suggestionChip = { padding: "7px 13px", borderRadius: 10, border: "none", background: FIELD_TINT, fontSize: 12, fontWeight: 600, color: MUTED };
export const deleteBtn = { border: "none", background: "none", fontSize: 16, color: "#9CA3AF", padding: "6px 8px", borderRadius: 8, cursor: "pointer" };
export const rowStyle = { display: "flex", alignItems: "center", gap: 10, padding: "9px 4px", borderBottom: `1px solid ${BORDER}` };
// backdropFilter turns the scrim into a real translucent material (content blurring
// through it) instead of a flat tinted rectangle — every modal gets this for free since
// they all share overlayStyle. Falls back gracefully (no blur, just the tint) on browsers
// without backdrop-filter support, and index.css raises the opacity / drops it entirely
// under prefers-reduced-transparency.
export const overlayStyle = { position: "fixed", inset: 0, background: "rgba(26,26,46,0.35)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 };
export const modalStyle = { background: SURFACE, borderRadius: 14, padding: 20, width: 360, maxWidth: "100%", boxShadow: "0 20px 50px rgba(26,26,46,0.18)" };

// Spread onto every native `<input type="date">` — blocks typing a date out by hand (no
// keyboard entry, no paste) while leaving the calendar-picker icon fully clickable. A lot
// of people don't realize that icon opens a picker and try to type the date instead,
// which is slower and easy to fumble; this makes the icon the only way in.
export const noTypeDateProps = {
  onKeyDown: (e) => { if (e.key !== "Tab") e.preventDefault(); },
  onPaste: (e) => e.preventDefault(),
};
