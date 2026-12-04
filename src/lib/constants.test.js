// Tests for the "a custom color someone picks from a raw color wheel shouldn't be so
// pale it disappears as text/an icon" guard inside resolveTheme/resolveCategoryColor
// (see constants.js's ensureReadable) — a preset swatch is hand-picked to already read
// clearly, but a custom hex has no such guarantee going in.
import { describe, it, expect } from "vitest";
import { resolveTheme, resolveCategoryColor } from "./constants";

// Re-derives the same WCAG relative-luminance contrast-against-white check constants.js
// uses internally, so these tests assert the actual readability property (not a brittle
// exact hex the implementation happens to land on).
function contrastAgainstWhite(hex) {
  const h = hex.replace("#", "");
  const chans = [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) || 0) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const [r, g, b] = chans.map(lin);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (lum + 0.05);
}

describe("resolveTheme — custom accent color readability", () => {
  it("darkens a too-pale custom color enough to clear a minimum contrast against white", () => {
    const theme = resolveTheme("custom:#FFFEF0"); // a near-white cream
    expect(contrastAgainstWhite(theme.primaryDark)).toBeGreaterThanOrEqual(3);
  });

  it("leaves an already-readable custom color untouched", () => {
    const theme = resolveTheme("custom:#5849C4");
    expect(theme.primaryDark).toBe("#5849C4");
  });

  it("still falls back to a preset for a non-custom key", () => {
    const theme = resolveTheme("sky");
    expect(theme.label).toBe("Sky");
  });
});

describe("resolveCategoryColor — custom category color readability", () => {
  it("darkens a too-pale custom color's accent enough to clear a minimum contrast against white", () => {
    const col = resolveCategoryColor("custom:#FFFEF0");
    expect(contrastAgainstWhite(col.accent)).toBeGreaterThanOrEqual(3);
  });

  it("leaves an already-readable custom color's accent untouched", () => {
    const col = resolveCategoryColor("custom:#5849C4");
    expect(col.accent).toBe("#5849C4");
  });
});
