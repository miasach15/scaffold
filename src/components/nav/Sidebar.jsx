import { useEffect, useState } from "react";
import {
  Home, Calendar as CalendarIcon, CheckSquare, GraduationCap, Percent, Target, Repeat,
  Search, ListChecks, List, MessageCircle, Settings, LogOut, Menu, X,
} from "lucide-react";
import { BORDER, INK, MUTED, PAPER_BG, PRIMARY_DARK, PRIMARY_TEXT_ON_TINT, serifFont } from "../../lib/constants";
import { Monogram } from "../shared/Misc";

// Education sits right under Tasks (the "what am I working on" cluster), Grades right
// under Habits.
const NAV_ITEMS = [
  { key: "dashboard", label: "Dashboard", icon: Home },
  { key: "calendar", label: "Calendar", icon: CalendarIcon },
  { key: "tasks", label: "Tasks", icon: CheckSquare },
  { key: "education", label: "School", icon: GraduationCap },
  { key: "goals", label: "Goals", icon: Target },
  { key: "habits", label: "Habits", icon: Repeat },
  { key: "grades", label: "Grades", icon: Percent },
  { key: "lists", label: "Lists", icon: List },
];

// On a phone, these four get a persistent one-tap bottom tab (matched to the Figma
// iPhone mockups' bottom nav pattern) instead of living inside the hamburger drawer —
// they're the pages people jump into constantly. Everything else (Goals/Habits/Grades)
// plus search/settings/weekly review/log out stays in the "More" drawer, which is the
// exact same slide-in panel the old hamburger button opened — tapping the bottom bar's
// own Menu icon just reuses it instead of introducing a separate mobile UI.
const TAB_BAR_ITEMS = [
  { key: "dashboard", label: "Home", icon: Home },
  { key: "calendar", label: "Calendar", icon: CalendarIcon },
  { key: "tasks", label: "Tasks", icon: CheckSquare },
  { key: "education", label: "School", icon: GraduationCap },
];
const MORE_DRAWER_VIEWS = ["goals", "habits", "grades", "lists"];

export default function Sidebar({ view, setView, onOpenWeeklyReview, onOpenSettings, onOpenSearch, onOpenFeedback, onSignOut, highlightTarget }) {
  const [open, setOpen] = useState(false);
  // The tour points at the real Settings/Feedback buttons instead of just describing
  // them — on a phone the rail is a closed drawer by default, so there's nothing to
  // point at until it's actually open.
  useEffect(() => {
    if (highlightTarget === "nav-settings" || highlightTarget === "nav-feedback") setOpen(true);
  }, [highlightTarget]);
  // The bottom bar's own Menu/"More" tab stands in for whichever page it's covering —
  // active either while the drawer is actually open, or while sitting on one of the
  // pages that only lives inside it.
  const moreActive = open || MORE_DRAWER_VIEWS.includes(view);

  const go = (key) => {
    setView(key);
    setOpen(false);
  };

  return (
    <>
      <style>{`
        .sb-bottom-tabbar { display: none; }
        .sb-backdrop { display: none; }
        .sb-icon-btn:hover { background: var(--cell-drop, #F0F1F4) !important; color: ${INK} !important; }
        .sb-menu-row:hover { background: var(--cell-drop, #F0F1F4) !important; }
        /* The tour's "one more thing" step points at this exact button instead of just
           describing it — a pulsing ring, not a static one, so it still reads as "look
           here" even sitting still in a row of otherwise-identical icon buttons. Backs
           off to a plain static ring under the app's existing catch-all reduced-motion
           rule (App.jsx), same as every other animation. */
        .sb-tour-spotlight { position: relative; z-index: 201; border-radius: 10px; animation: sbSpotlightPulse 1.4s ease-in-out infinite; }
        @keyframes sbSpotlightPulse {
          0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, ${PRIMARY_DARK} 45%, transparent); }
          50% { box-shadow: 0 0 0 6px color-mix(in srgb, ${PRIMARY_DARK} 0%, transparent); }
        }
        @media (max-width: 860px) {
          .sb-rail {
            position: fixed; top: 0; bottom: 0; left: 0; z-index: 200; width: 250px;
            transform: translateX(-100%); transition: transform .25s ease;
            padding-top: calc(24px + env(safe-area-inset-top));
            padding-bottom: calc(24px + env(safe-area-inset-bottom));
            padding-left: calc(24px + env(safe-area-inset-left));
          }
          .sb-rail.sb-open { transform: translateX(0); }
          .sb-bottom-tabbar {
            display: flex; align-items: stretch; justify-content: space-around; flex-shrink: 0;
            border-top: 1px solid ${BORDER}; background: ${PAPER_BG};
            padding: 6px 4px calc(6px + env(safe-area-inset-bottom));
            /* Sidebar renders before the page content in the DOM (so the rail sits on
               the left on desktop), and this bar is a fixed:none, real-flow sibling of
               that content within .app-shell's mobile column — without this it would
               render above the page instead of below it. order pushes it after content
               (order 0) purely visually, with no DOM/JSX restructuring needed. */
            order: 1;
          }
          .sb-tab-btn {
            display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
            background: none; border: none; padding: 6px 4px; flex: 1; min-width: 0;
          }
          .sb-backdrop.sb-open {
            display: block; position: fixed; inset: 0; background: rgba(26,26,46,0.35); z-index: 190;
          }
          .sb-close-mobile-only { display: inline-flex !important; }
        }
        @media (prefers-reduced-motion: reduce) {
          .sb-rail { transition-duration: 0.001ms !important; }
        }
      `}</style>

      <div className={`sb-backdrop${open ? " sb-open" : ""}`} onClick={() => setOpen(false)} />

      <div
        className={`sb-rail${open ? " sb-open" : ""}`}
        style={{
          width: 240, flexShrink: 0, background: PAPER_BG, borderRight: `1px solid ${BORDER}`,
          padding: 24, display: "flex", flexDirection: "column", justifyContent: "space-between", height: "100%",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Monogram size={30} recolor />
              <div style={{ fontFamily: serifFont, fontSize: 28, color: INK, letterSpacing: -0.3 }}>Scaffold</div>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="sb-close-mobile-only"
              aria-label="Close menu"
              style={{ border: "none", background: "none", padding: 4, display: "none", color: MUTED }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Text, not an icon per row — eight short, distinct words don't need a picture
              each to stay scannable, and a plain icon-plus-label list in a rounded active
              pill is the one nav treatment nearly every generated dashboard reaches for.
              A rule on the left marks the current page instead of a filled box around it. */}
          <nav style={{ display: "flex", flexDirection: "column" }}>
            {NAV_ITEMS.map((item) => {
              const active = view === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => go(item.key)}
                  style={{
                    display: "flex", alignItems: "center", padding: "9px 14px", marginLeft: -14,
                    background: "none", borderTop: "none", borderRight: "none", borderBottom: "none",
                    borderLeft: `2px solid ${active ? PRIMARY_DARK : "transparent"}`,
                    color: active ? INK : MUTED,
                    fontSize: 14.5, fontWeight: active ? 600 : 500, textAlign: "left", width: "calc(100% + 14px)",
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, borderTop: `1px solid ${BORDER}`, paddingTop: 14 }}>
          {/* Each of these closes the mobile drawer before opening its own modal — left
              open, the drawer's full-screen backdrop (z-index 190) sits on top of a modal
              (z-index 100), so on a phone Settings/Search/Weekly Review would open
              underneath it, effectively invisible. */}
          <button onClick={() => { setOpen(false); onOpenSearch(); }} title="Search everything (⌘K or /)" className="sb-icon-btn" style={iconBtnStyle}>
            <Search size={16} />
          </button>
          <button data-tour="nav-weekly-review" onClick={() => { setOpen(false); onOpenWeeklyReview(); }} title="Weekly Review" className="sb-icon-btn" style={iconBtnStyle}>
            <ListChecks size={16} />
          </button>
          {onOpenFeedback && (
            <button
              data-tour="nav-feedback"
              onClick={() => { setOpen(false); onOpenFeedback(); }}
              title="Send feedback — report a bug or share an idea, anonymously"
              aria-label="Send feedback"
              className={`sb-icon-btn${highlightTarget === "nav-feedback" ? " sb-tour-spotlight" : ""}`}
              style={iconBtnStyle}
            >
              <MessageCircle size={16} />
            </button>
          )}
          <div style={{ flex: 1 }} />
          <button
            data-tour="nav-settings"
            onClick={() => { setOpen(false); onOpenSettings(); }}
            title="Settings"
            className={`sb-icon-btn${highlightTarget === "nav-settings" ? " sb-tour-spotlight" : ""}`}
            style={iconBtnStyle}
          >
            <Settings size={16} />
          </button>
          <button onClick={onSignOut} title="Sign out" className="sb-icon-btn" style={iconBtnStyle}>
            <LogOut size={16} />
          </button>
        </div>
      </div>

      <div className="sb-bottom-tabbar">
        {TAB_BAR_ITEMS.map((item) => {
          const active = view === item.key;
          return (
            <button
              key={item.key}
              onClick={() => go(item.key)}
              className="sb-tab-btn"
              style={{ color: active ? PRIMARY_TEXT_ON_TINT : MUTED }}
            >
              <item.icon size={21} strokeWidth={active ? 2.4 : 2} />
              <span style={{ fontSize: 10, fontWeight: active ? 600 : 500 }}>{item.label}</span>
            </button>
          );
        })}
        <button onClick={() => setOpen(true)} className="sb-tab-btn" style={{ color: moreActive ? PRIMARY_TEXT_ON_TINT : MUTED }}>
          <Menu size={21} strokeWidth={moreActive ? 2.4 : 2} />
          <span style={{ fontSize: 10, fontWeight: moreActive ? 600 : 500 }}>More</span>
        </button>
      </div>
    </>
  );
}

const iconBtnStyle = {
  width: 32, height: 32, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center",
  borderRadius: 8, border: "none", background: "transparent", color: MUTED,
};
