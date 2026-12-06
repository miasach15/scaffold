// Shared swatch palette a user can assign to any category (see CategoryColorsContext +
// SettingsModal) — the same named colors as the accent-color picker's THEME_PRESETS, so
// a category color and an app accent color always mean the same "Sky"/"Coral"/etc.
// Keys are stable identifiers stored per-user; the actual {bg,border,text} triples live
// here in one place, each derived from that swatch's own THEME_PRESETS primary hue (a
// pale bg, a mid-tone border, a dark readable text — same hue carried through all three).
export const CATEGORY_COLOR_SWATCHES = {
  pink: { bg: "#FFE9EF", border: "#FFC8D5", text: "#8C2144" },
  peach: { bg: "#FFEAE6", border: "#FFC8BD", text: "#8B2B22" },
  coral: { bg: "#FFE0DD", border: "#FFB1A8", text: "#8C2C21" },
  amber: { bg: "#FFF2DE", border: "#FFDFAB", text: "#885525" },
  emerald: { bg: "#E7F6E6", border: "#C3E8BD", text: "#5E7B5A" },
  teal: { bg: "#D0EAF0", border: "#85C8D7", text: "#2B8278" },
  sky: { bg: "#DCE0F4", border: "#A5AFE3", text: "#3B4473" },
  lilac: { bg: "#F1EBFF", border: "#DBCCFF", text: "#583D70" },
  slate: { bg: "#E7E9EE", border: "#C0C6D3", text: "#52555C" },
  beige: { bg: "#FCF7EF", border: "#F6E9D7", text: "#655949" },
  mocha: { bg: "#DFD6D1", border: "#AB9488", text: "#4C3B32" },
  charcoal: { bg: "#CCCDD2", border: "#7D808A", text: "#292B33" },
  midnight: { bg: "#CACFDF", border: "#7685AD", text: "#242F4E" },
};

// The starting set before a user renames/adds/removes any — after that, the live list
// lives on the profile (categoryKeys) and flows through CategoryColorsContext instead.
// CATEGORY_KEYS is kept as an alias for any pre-load/fallback rendering. "School" is the
// one permanent category — see profile.educationCategory / CategoryEditor's protectedKey
// — since Education/Grades tasks always need somewhere to land; it can be renamed but
// never removed.
export const DEFAULT_CATEGORY_KEYS = ["School", "Personal", "Health", "Social", "Extracurriculars"];
export const CATEGORY_KEYS = DEFAULT_CATEGORY_KEYS;
export const DEFAULT_CATEGORY_COLOR_KEYS = { School: "sky", Personal: "pink", Health: "emerald", Social: "lilac", Extracurriculars: "coral" };
// Colors assigned to a custom category that isn't one of the 5 defaults and hasn't been
// explicitly recolored yet — cycles through so several new categories don't all end up
// the same color. Skips whichever swatches the 5 defaults above already use.
export const FALLBACK_CATEGORY_COLOR_ROTATION = ["amber", "teal", "slate", "peach", "beige", "mocha", "charcoal", "midnight"];

// Education used to get its own fixed color (EDU_TYPE_COLORS) regardless of type —
// every consumer now instead reads the user's actual School category color live via
// `useCategoryColors()`/`educationCategory` (Education's own rows, Calendar, Tasks'
// "from Education" tag, Grades, Weekly Review), so an item stays in sync if that color
// is ever changed. Nothing reads a fixed Education color anymore.
export const EVENT_COLOR = { bg: "#FCFEFF", border: "#E6F2F8", text: "#3A7796" };
export const TASK_COLOR = { bg: "#FBEAF0", border: "#F0B9CE", text: "#8A3A5C" };
export const HABIT_COLOR = { bg: "#DCF2E3", border: "#8FCBA3", text: "#2E6B44" };
export const LIST_COLOR = { bg: "#FFF2DE", border: "#FFDFAB", text: "#885525" };
// PRIMARY/PRIMARY_DARK/PRIMARY_TINT resolve to whatever accent theme is currently
// applied (see THEME_PRESETS + ScaffoldApp, which sets these as CSS custom
// properties on the root element). The fallback values are the default "Sky" theme —
// the connected Figma identity kit's own "Core Colors" section (Ink/Sky/Coral/Paper)
// names Sky as the brand's main indigo/blue-purple accent; the picker's old "Ocean"
// preset no longer exists in the kit.
// PRIMARY_DARK intentionally equals PRIMARY here — the exact hex sampled from Figma,
// left alone rather than synthetically darkened.
export const PRIMARY = "var(--primary, #8C99DB)";
export const PRIMARY_DARK = "var(--primary-dark, #8C99DB)";
export const PRIMARY_TINT = "var(--primary-tint, #E8EBF8)";
// The accent, modestly darkened for use as small TEXT on its own pale PRIMARY_TINT
// (a quiet suggestion like Dashboard's "Get a head start on X," not a big filled
// block) — see ensureReadable's own comment for why this is the right tool here.
// Set as a CSS var the same way as the others above.
export const PRIMARY_TEXT_ON_TINT = "var(--primary-text-on-tint, #818DC9)";
// A filled button/block itself (primaryBtn, Education's accent buttons, Calendar's
// event/task blocks) used to always get a fixed cream label regardless of theme — broke
// down for a light preset like Beige (#F4E3CB), where cream-on-beige is nearly
// unreadable. The fill stays the real, undarkened accent color either way; only the
// label picks whichever of ink/cream actually contrasts, via textColorForFill.
export const PRIMARY_ON_FILL = "var(--primary-on-fill, #FDFCFB)";

// Matched 1:1 to the Figma kit's accent picker (settings-accent-color-picker's
// color-grid), hex-sampled directly from its color-dot assets. Re-synced against the
// live file: "Ocean" is gone, "Mocha"/"Charcoal"/"Midnight" are new darker/neutral
// options, and one node the file mislabeled "Teal" (a green hue, distinct from the
// existing cyan "Teal") is carried in here as "Emerald" instead, since that's the color
// family it actually replaces.
// primaryDark deliberately equals primary — the sampled color used as-is, not darkened.
// primaryTint (a pale wash, not in the kit) is derived from each swatch's own hue, same
// relationship as the prior preset set.
export const THEME_PRESETS = {
  pink: { label: "Pink", primary: "#FFB8CA", primaryDark: "#FFB8CA", primaryTint: "#FFF1F4" },
  peach: { label: "Peach", primary: "#FFB9AB", primaryDark: "#FFB9AB", primaryTint: "#FFF1EE" },
  coral: { label: "Coral", primary: "#FF9B90", primaryDark: "#FF9B90", primaryTint: "#FFEBE9" },
  amber: { label: "Amber", primary: "#FFD693", primaryDark: "#FFD693", primaryTint: "#FFF7E9" },
  emerald: { label: "Emerald", primary: "#B2E2AB", primaryDark: "#B2E2AB", primaryTint: "#F0F9EE" },
  teal: { label: "Teal", primary: "#64B9CC", primaryDark: "#64B9CC", primaryTint: "#E0F1F5" },
  sky: { label: "Sky", primary: "#8C99DB", primaryDark: "#8C99DB", primaryTint: "#E8EBF8" },
  lilac: { label: "Lilac", primary: "#D1BEFF", primaryDark: "#D1BEFF", primaryTint: "#F6F2FF" },
  slate: { label: "Slate", primary: "#AFB6C7", primaryDark: "#AFB6C7", primaryTint: "#EFF0F4" },
  beige: { label: "Beige", primary: "#F4E3CB", primaryDark: "#F4E3CB", primaryTint: "#FDF9F5" },
  mocha: { label: "Mocha", primary: "#947767", primaryDark: "#947767", primaryTint: "#EAE4E1" },
  charcoal: { label: "Charcoal", primary: "#585C6A", primaryDark: "#585C6A", primaryTint: "#DEDEE1" },
  midnight: { label: "Midnight", primary: "#506396", primaryDark: "#506396", primaryTint: "#DCE0EA" },
};
export const DEFAULT_THEME = "sky";

// One-tap theme bundles — sets the accent, every category's color, and light/dark mode
// together, instead of picking each one separately. `accent` and each entry in
// `categories` are either a THEME_PRESETS/CATEGORY_COLOR_SWATCHES key, or a one-off
// "custom:#rrggbb" (same convention resolveTheme/resolveCategoryColor already read for
// a user's own color-wheel pick — a bundle is just as free to reach for an exact hue
// the 13 named presets don't have, e.g. an actual pine green or holly red instead of
// the pastel emerald/coral presets, rather than being limited to the preset palette).
// `categories` is applied to the user's own categories in whatever order they currently
// have them (see App.jsx's applyBundledTheme) — cycling if there are more categories
// than colors listed, so a custom sixth category just picks back up at the start of
// the list rather than going uncolored. Doesn't touch anything else about a category
// (its name, whether it's the School role) — purely a color/light-dark shortcut, and
// every value it sets still goes through the exact same custom-color readability guard
// (ensureReadable, above) and the same accent/category-color/dark-mode fields the
// picker below already edits one at a time, so nothing stops someone from picking a
// bundle and then nudging one piece of it afterward.
export const BUNDLED_THEMES = {
  classic: { label: "Classic", accent: "sky", categories: ["sky", "pink", "teal", "lilac", "coral"], dark: false },
  sunset: { label: "Sunset", accent: "coral", categories: ["coral", "amber", "peach", "pink", "mocha"], dark: false },
  ocean: {
    label: "Ocean", accent: "custom:#1C7293",
    categories: ["custom:#1C7293", "sky", "emerald", "slate", "midnight"], dark: false,
  },
  monochrome: {
    label: "Monochrome", accent: "custom:#2B2B2E",
    categories: ["custom:#1E1E21", "custom:#3A3A3E", "custom:#55555A", "custom:#707075", "custom:#8B8B90"], dark: false,
  },
  // No gold — two blues and two reds instead, in blue/green/red/blue/red order: a deep
  // navy, pine green, cranberry red, a brighter royal blue, then a deep burgundy red.
  holiday: {
    label: "Holiday", accent: "custom:#2F4A80",
    categories: ["custom:#2F4A80", "custom:#2E6F52", "custom:#C13C4A", "custom:#5B86C4", "custom:#8C2F42"], dark: false,
  },
  // Soft, muted, nothing saturated enough to read as a corporate brand color — a dusty
  // blue accent (like a ribbon or ticking stripe), a worn blush, an antique mauve, a
  // second paler blue, and charcoal for a grounding neutral. Deliberately stays in the
  // blue/pink/mauve family — no sage/gold/taupe, which read as greenish-yellow or muddy
  // brown once darkened for contrast.
  heirloom: {
    label: "Heirloom", accent: "custom:#6E93A8",
    categories: ["custom:#6E93A8", "custom:#D29C97", "custom:#9C7B94", "custom:#A9C4D4", "charcoal"], dark: false,
  },
};

// Mixes a hex color toward white by `amount` (0 = unchanged, 1 = white) — used to derive
// a pale "tint" wash for a user's own custom accent color, the same role each preset's
// hand-picked primaryTint plays above.
function lightenHex(hex, amount) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16) || 0;
  const g = parseInt(h.slice(2, 4), 16) || 0;
  const b = parseInt(h.slice(4, 6), 16) || 0;
  const mix = (c) => Math.round(c + (255 - c) * amount);
  const toHex = (c) => c.toString(16).padStart(2, "0");
  return `#${toHex(mix(r))}${toHex(mix(g))}${toHex(mix(b))}`;
}

// WCAG relative luminance / contrast ratio against white — used by ensureReadable below
// to tell whether a color is too pale to read as text/an icon on a light page, not just
// eyeballed by how light it "looks".
function relativeLuminance(hex) {
  const h = hex.replace("#", "");
  const chans = [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) || 0) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const [r, g, b] = chans.map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastAgainstWhite(hex) {
  return (1.05) / (relativeLuminance(hex) + 0.05);
}
function contrastRatio(hexA, hexB) {
  const a = relativeLuminance(hexA), b = relativeLuminance(hexB);
  const lighter = Math.max(a, b), darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}
// A filled block/button (background: PRIMARY_DARK, the user's own accent) always gets
// cream text by deliberate past decision ("always cream text, true color," confirmed via
// a direct side-by-side of Sky and Coral — see git history) and that stays the default
// here: picking "whichever of ink/cream has strictly more contrast" was tried and wrong —
// ink technically out-contrasts cream against Sky (#8C99DB) too, but cream is what was
// actually chosen and looks right there. Only override to ink when cream is genuinely
// unreadable (Beige #F4E3CB, Amber #FFD693 — both nearly as light as the cream text
// itself), not merely "less than ideal" — the threshold sits between Amber's contrast
// against cream (~1.35) and Coral's (~1.97, confirmed fine), so Coral/Sky/Pink/Peach/
// Lilac/Slate/Teal/the rest keep their established cream label untouched.
const MIN_CREAM_CONTRAST = 1.6;
export function textColorForFill(hex) {
  return contrastRatio(hex, "#FDFCFB") < MIN_CREAM_CONTRAST ? "#1A1A2E" : "#FDFCFB";
}
// A preset swatch is hand-picked to already read clearly as text/an icon/a checkbox
// fill, but a custom color (picked from a raw color wheel, see resolveTheme/
// resolveCategoryColor below) has no such guarantee — someone can pick a near-white
// yellow and every place that reads it as a foreground color goes illegible. Darkens it
// in small steps (reusing darkenHex) until it clears a minimum contrast ratio against a
// white/near-white page, or gives up after enough steps (true black always passes, so
// this always terminates) — the hue stays whatever they picked, just not so light it
// disappears. Exported too: also the right call for an accent/category color used as
// small TEXT on its own pale tint (not a big filled block, where textOnColor's
// adapt-the-label approach is the one that keeps the true color — see Calendar's
// CalBlock) — a modest one-or-two-step darken here reads as "a slightly deeper version
// of the same color," not the mud a block-sized fill would risk.
const MIN_CONTRAST_ON_WHITE = 3;
export function ensureReadable(hex) {
  let c = hex;
  for (let i = 0; i < 20 && contrastAgainstWhite(c) < MIN_CONTRAST_ON_WHITE; i++) {
    c = darkenHex(c, 0.08);
  }
  return c;
}

// A custom accent color (picked via the settings color wheel) is stored as the plain
// string "custom:#rrggbb" right in profile.themeColor — no separate DB column needed,
// since that column already just holds a string and every reader already treats an
// unrecognized value as "fall back to default" rather than crashing. This is the one
// place that has to know about the "custom:" prefix; everywhere else just calls this
// instead of indexing THEME_PRESETS directly.
export function resolveTheme(themeColor) {
  if (typeof themeColor === "string" && themeColor.startsWith("custom:")) {
    const hex = ensureReadable(themeColor.slice(7));
    return { label: "Custom", primary: hex, primaryDark: hex, primaryTint: lightenHex(hex, 0.8) };
  }
  return THEME_PRESETS[themeColor] || THEME_PRESETS[DEFAULT_THEME];
}

function hexToHsl(hex) {
  const h = hex.replace("#", "");
  const r = (parseInt(h.slice(0, 2), 16) || 0) / 255;
  const g = (parseInt(h.slice(2, 4), 16) || 0) / 255;
  const b = (parseInt(h.slice(4, 6), 16) || 0) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue;
  if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) hue = ((b - r) / d + 2) / 6;
  else hue = ((r - g) / d + 4) / 6;
  return [hue, s, l];
}
function hslToHex(h, s, l) {
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let r, g, b;
  if (s === 0) { r = g = b = l; }
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (c) => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
// Mixes a hex color toward black by `amount` (0 = unchanged, 1 = black) — used to derive
// a readable dark "text"/contrast-safe shade for a color, the same role each preset's
// hand-picked text color plays below. Works in HSL, not naive RGB channel scaling — RGB
// scaling keeps the exact same hue AND saturation, but a pastel's own (low) saturation
// reads as dusty/muddy once pulled down to a darker lightness, the same way a dimmed mint
// looks muddy where a true forest green (same hue, higher saturation) looks rich. Nudges
// saturation up toward a jewel-tone level as lightness drops, so a bright preset like
// Coral darkens into a deeper, still-vivid red instead of a muddy terracotta.
function darkenHex(hex, amount) {
  const [h, s, l] = hexToHsl(hex);
  const newL = Math.max(0, l * (1 - amount));
  const newS = Math.min(1, s + (0.72 - s) * amount * 1.5);
  return hslToHex(h, Math.max(s, newS), newL);
}

// A category's own color (picked per-category in Settings) is either one of the 11
// preset keys, or — same "custom:#rrggbb" convention as resolveTheme above — a color
// picked via that category's own color wheel. Derives the same {bg,border,text,accent}
// shape CATEGORY_COLOR_SWATCHES already provides per preset, just computed from the raw
// hex instead of hand-picked.
export function resolveCategoryColor(key) {
  if (typeof key === "string" && key.startsWith("custom:")) {
    const hex = ensureReadable(key.slice(7));
    return { bg: lightenHex(hex, 0.85), border: lightenHex(hex, 0.35), text: darkenHex(hex, 0.45), accent: hex };
  }
  const swatch = CATEGORY_COLOR_SWATCHES[key] || CATEGORY_COLOR_SWATCHES.slate;
  const accent = (THEME_PRESETS[key] || THEME_PRESETS[DEFAULT_THEME]).primary;
  return { ...swatch, accent };
}

// Default-theme category colors, used as the CategoryColorsContext fallback and
// anywhere rendered before a user's customization has loaded.
// `accent` (the swatch's own raw, undarkened hex — same as the accent-color picker) is
// added on top of each {bg,border,text} triple here so a short bold label always has a
// recognizable color to reach for, even before a real profile/provider has loaded.
const withAccent = (key) => ({ ...CATEGORY_COLOR_SWATCHES[key], accent: THEME_PRESETS[key].primary });
export const CATEGORY_COLORS = {
  School: withAccent(DEFAULT_CATEGORY_COLOR_KEYS.School),
  Personal: withAccent(DEFAULT_CATEGORY_COLOR_KEYS.Personal),
  Health: withAccent(DEFAULT_CATEGORY_COLOR_KEYS.Health),
  Social: withAccent(DEFAULT_CATEGORY_COLOR_KEYS.Social),
  Extracurriculars: withAccent(DEFAULT_CATEGORY_COLOR_KEYS.Extracurriculars),
};

// Surface + ink/muted/border tones. INK replaces pure black for headline/body text,
// MUTED is secondary text, BORDER is the standard hairline. PAPER_BG is the one
// background color for the whole app — every page, the sidebar, auth/onboarding, all of
// it. SURFACE sits a shade DARKER than PAPER_BG (#FAFAF9 vs #FDFCFB) — right for an
// inline chip/field/popover that should read as recessed into the page, wrong for a card
// that's meant to stand out as its own lifted surface (it reads as muddy, barely
// distinguishable from the page, not lifted). For that, use CARD — real white, resolves
// through --card (index.css) so dark mode gets a real dark card instead of a white slab.
// Light-mode values below are the Figma kit's real neutrals (Background/Surface/Ink
// Black/Muted Gray/Border Light); each resolves through a CSS var (see index.css) so dark
// mode can swap in real dark values instead of running a CSS invert filter over the whole
// page — same pattern PRIMARY/PRIMARY_DARK/PRIMARY_TINT already use for the accent color.
export const PAPER_BG = "var(--paper-bg, #FDFCFB)";
export const SURFACE = "var(--surface, #FAFAF9)";
export const CARD = "var(--card, #fff)";
// The flat neutral fill used on almost every chip/row/button app-wide (a flat tinted
// fill instead of a white box with a hairline border — see styles.js's ghostBtn/
// inputStyle/suggestionChip for why). Used to be a bare "#F1F2F6" literal duplicated
// across dozens of files, which never adapted for dark mode — a bright light-gray chip
// on every single flat surface in the app, regardless of theme. Now a real CSS var like
// the other neutrals above, with its own dark-mode value in index.css.
export const FIELD_TINT = "var(--field-tint, #F1F2F6)";
// A soft, close, neutral lift for the handful of CARD surfaces that need to visibly
// float above the page (Today's steps, a goal card, the add-goal form) — replaces a
// hard 1px border, which read as a hairline outline rather than an actually-lifted
// surface. Kept subtle and colorless (no tinted/blurred glow) so it reads as one calm
// elevation across every card that uses it, not a separate effect per screen. A real
// shadow isn't perfectly symmetric, though — zero offset on both layers (an earlier
// version of this) reads as a flat halo pasted under the card rather than something
// actually lifted off the page. A small downward offset, smaller than the blur radius,
// still wraps the top/sides softly while reading as lit from above like a real shadow
// would. Any container this renders inside needs real padding to spare — clipping the
// blur partway through its falloff (not letting it fade all the way to nothing) is what
// makes a soft shadow look like a hard-edged box instead.
export const CARD_SHADOW = "0 1px 2px rgba(26,26,46,0.05), 0 4px 14px rgba(26,26,46,0.08)";
export const INK = "var(--ink, #1A1A2E)";
export const MUTED = "var(--muted, #6B7280)";
export const BORDER = "var(--border, #D9D3E6)";
export const TONE = {
  danger: { bg: "#FBEAEA", border: "#EFB4B4", text: "#B03A3A" },
  // A soft, warm "pay attention" tone for something that isn't an error — never yellow/
  // amber (reads as a caution-tape color no part of this app's palette otherwise uses),
  // so it's a muted rust/terracotta instead, still clearly distinct from danger's red.
  warn: { bg: "#F6E4DE", border: "#DDA08C", text: "#9C4F33" },
  soon: { bg: "#F1F3F5", border: "#DCE1E6", text: "#5A6472" },
  neutral: { bg: "transparent", border: "transparent", text: "#93A0AD" },
  // Overdue-but-not-forgotten — deliberately NOT a stoplight color. Something that
  // slipped is still visibly held onto (it rolls onto Today automatically either way),
  // but it's framed as the app carrying it forward for you, not as a red mark against
  // you — hence the brand color instead of an alarm color.
  carried: { bg: "#E0E2EB", border: "#A1A9CE", text: "#4A5BA8" },
};
// Display/headline accent — DM Sans, per the brand kit's typography update (was
// Adamina). Every screen that already reads this constant (TodaySection, MonthView,
// CalendarView, WhatNowModal, Misc.jsx empty states, WeeklyReviewModal,
// HabitHistoryModal, SettingsModal, Goals, Habits) picks up the change automatically.
// Unlike Adamina, DM Sans actually ships the weights it's loaded at (400/500/600/700/800
// + italic 400/700 — see the @import in App.jsx/AuthScreen.jsx/OnboardingQuiz.jsx), so a
// fontWeight set alongside serifFont now has a real face to switch to.
export const serifFont = "'DM Sans', -apple-system, sans-serif";
// No border, no shadow — just a flat, slightly-warmer-than-the-page fill. Either a
// drawn border or a drop shadow around an otherwise-plain card reads as the same
// generic/AI-made chrome; the background tint alone is enough to read as a distinct
// surface.
export const cardStyle = {
  background: SURFACE,
  border: "none",
  borderRadius: 18,
  boxShadow: "none",
  transition: "box-shadow .15s ease, transform .15s ease",
};

// Outcome-shaped goals (a finish line, not an ongoing daily habit — recurring things
// like "drink more water" or "read every day" belong on the Habits page instead).
// Goals is for the big things — a real project, not a stray errand (that's what Tasks
// is for). One flat list rather than keyed by category, since categories are now fully
// user-defined (see useCategoryKeys) and can't be reliably matched to fixed keys anymore.
export const SUGGESTED_GOALS = [
  "Launch a small business", "Build and ship an app", "Start a nonprofit or community org",
  "Start a club at school", "Publish original research", "Win a hackathon or case competition",
  "Build a portfolio for college apps", "Launch a podcast or YouTube channel",
  "Organize a fundraiser for a cause", "Get a research position with a professor",
  "Start a tutoring or small side business", "Write and publish a book or zine",
  "Build an online presence/brand", "Lead a major school event", "Land an internship",
  "Earn a certification or credential", "Start a passion project you'd put on a resume",
];

// pre-filled starter checklist for a new packing list, organized loosely by category
export const PACKING_LIST_TEMPLATE = [
  "Passport / ID",
  "Wallet, cards, cash",
  "Phone + charger",
  "Laptop + charger",
  "Headphones",
  "Travel adapter",
  "Portable battery pack",
  "Toothbrush + toothpaste",
  "Deodorant",
  "Shampoo / body wash",
  "Skincare / sunscreen",
  "Medications",
  "Underwear",
  "Socks",
  "Pajamas",
  "Comfortable shoes",
  "Jacket / layer for weather",
  "Swimsuit",
  "Sunglasses",
  "Reusable water bottle",
  "Snacks for the trip",
  "Book or entertainment",
  "Travel pillow",
  "Umbrella",
];

export const SUGGESTED_BUCKET_LIST = [
  "See the northern lights",
  "Learn a new language",
  "Go skydiving",
  "Visit every continent",
  "Run a marathon",
  "Learn to play an instrument",
  "Watch a meteor shower",
  "Go on a solo trip",
  "Write a book",
  "Learn to cook a signature dish",
  "Go camping under the stars",
  "Take a road trip with no plan",
  "Learn to surf",
  "See the pyramids",
  "Swim in the ocean at night",
];
export const SUGGESTED_HABITS = [
  "Drink 8 glasses of water", "Stretch", "Journal", "No phone before bed", "Read 10 pages", "Make your bed", "Tidy desk", "Walk outside",
  "Meditate 5 minutes", "Eat a vegetable", "Take your vitamins", "Floss", "Go to bed by 11", "No phone first hour awake",
  "Do 10 pushups", "Write 3 gratitudes", "Plan tomorrow", "Check in with a friend", "Practice an instrument", "Study a language",
  "Pack lunch", "Declutter one thing", "Get sunlight", "Stretch before bed", "No sugar today",
  "Move your body", "Save a little money", "Say something kind", "Unplug for an hour",
];
export const ROW_H = 44; // px per hour
