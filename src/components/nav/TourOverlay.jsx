import { useEffect, useRef, useState } from "react";
import { GripHorizontal, MonitorSmartphone } from "lucide-react";
import { PRIMARY, PRIMARY_TEXT_ON_TINT, SURFACE } from "../../lib/constants";
import { ghostBtn, primaryBtn } from "../../lib/styles";
import FreehandIcon from "../shared/FreehandIcon";

// Each step explains what Scaffold actually DOES for you rather than walking through
// pages one by one (the old 11-step version was a page-by-page tour and read like a
// feature list, not the reason the app exists). A step uses either `icon` (a FreehandIcon
// name — the hand-drawn set) or `lucideIcon` (a plain lucide-react component), never both;
// only the "install it" step below needs the latter, since no freehand phone/desktop
// icon exists in that set.
const STEPS = [
  {
    view: "dashboard", title: "Capture everything", icon: "notes-add",
    bullets: ["Brain dump catches whatever's on your mind (a task, a test, an errand) the moment you think of it. Sort it out later, not right now."],
  },
  {
    view: "education", title: "Scaffold breaks it down", icon: "stairs-ascend",
    bullets: ["A test, essay, or homework goes here, not in Tasks — add it with a due date and it splits into work sessions leading up to it, and tracks toward your grade. Tasks is for everything else."],
  },
  {
    view: "calendar", title: "Your workload is placed realistically", icon: "calendar-grid",
    bullets: ["Every session lands on a day based on how busy you already are. Nothing crammed on top of what's already there."],
  },
  {
    view: "tasks", title: "Ask \"What should I do now?\"", icon: "creativity-idea-bulb",
    bullets: ["Don't know where to start? One button picks the next thing for you, every time."],
  },
  {
    view: "dashboard", title: "Make it its own app", lucideIcon: MonitorSmartphone,
    bullets: [
      "iPhone: open this site in Safari, tap the Share icon in the toolbar, then tap \"Add to Home Screen.\" It opens full-screen from your home screen, no browser bar.",
      "Android: open this site in Chrome, tap the ⋮ menu in the top right, then tap \"Add to Home screen\" (it may say \"Install app\" instead).",
      "Computer: in Chrome or Edge, click the install icon at the right edge of the address bar, or open the browser's menu and choose \"Install Scaffold.\" It opens in its own window, like any other app.",
    ],
  },
  {
    view: "dashboard", title: "One more thing worth doing now", icon: "alert-alarm-bell",
    bullets: ["Turn on reminders in Settings so Scaffold can nudge you toward what's next, even when the app isn't open — that's the gear icon, highlighted in the sidebar right now."],
    spotlightTarget: "nav-settings",
  },
  {
    view: "dashboard", title: "Something's off, or you've got an idea?", icon: "notes-book",
    bullets: ["Send feedback any time from that speech-bubble icon, highlighted in the sidebar right now. It goes in anonymously — nothing ties it back to your account."],
    spotlightTarget: "nav-feedback",
  },
];

export default function TourOverlay({ setView, onCloseModals, onFinish, onSpotlightChange }) {
  const steps = STEPS;
  const [i, setI] = useState(0);
  const step = steps[i];
  const isLast = i === steps.length - 1;

  // Drag support — the box defaults to bottom-center, which can sit over page content on
  // a small screen. Dragging it by the grip moves it out of the way; once moved, it stays
  // put for the rest of the tour instead of snapping back each step.
  const [dragPos, setDragPos] = useState(null); // null = default bottom-center position
  const boxRef = useRef(null);
  const startDrag = (e) => {
    const rect = boxRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origLeft = rect.left;
    const origTop = rect.top;
    const onMove = (ev) => {
      const left = Math.min(Math.max(8, origLeft + (ev.clientX - startX)), window.innerWidth - rect.width - 8);
      const top = Math.min(Math.max(8, origTop + (ev.clientY - startY)), window.innerHeight - rect.height - 8);
      setDragPos({ left, top });
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  };

  useEffect(() => {
    onCloseModals();
    setView(step.view);
    onSpotlightChange?.(step.spotlightTarget || null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  // Clears the spotlight the instant the tour itself goes away (Skip tour, Done, or
  // this component unmounting some other way) — without this, finishing the tour on the
  // spotlighted step would leave the Settings button glowing forever. Mount/unmount only
  // by design (onSpotlightChange is a plain setState setter, stable across renders).
  useEffect(() => () => onSpotlightChange?.(null), [onSpotlightChange]);

  const finish = () => {
    onCloseModals();
    onSpotlightChange?.(null);
    onFinish();
  };

  return (
    <>
      {/* Below 861px, Sidebar's fixed-height bottom tab bar (see Sidebar.jsx) sits right
          where this tooltip's default bottom-anchored position would otherwise crowd it. */}
      <style>{`
        @media (max-width: 860px) {
          .tour-box-mobile-lift { bottom: calc(84px + env(safe-area-inset-bottom)) !important; }
        }
      `}</style>
      <div
      ref={boxRef}
      className={dragPos ? undefined : "tour-box-mobile-lift"}
      style={
        dragPos
          ? { position: "fixed", top: dragPos.top, left: dragPos.left, zIndex: 200, background: SURFACE, borderRadius: 16, boxShadow: "0 12px 40px rgba(15,23,42,0.18)", padding: "18px 22px", width: 340, maxWidth: "calc(100vw - 32px)" }
          : { position: "fixed", bottom: "calc(28px + env(safe-area-inset-bottom))", left: "50%", transform: "translateX(-50%)", zIndex: 200, background: SURFACE, borderRadius: 16, boxShadow: "0 12px 40px rgba(15,23,42,0.18)", padding: "18px 22px", width: 340, maxWidth: "calc(100vw - 32px)" }
      }
    >
      <div
        onMouseDown={startDrag}
        title="Drag to move this out of the way"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, cursor: "grab" }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: PRIMARY_TEXT_ON_TINT }}>
          <GripHorizontal size={13} strokeWidth={2.3} color="#B4BCC5" />
          {i + 1} of {steps.length}
        </div>
        <button onClick={finish} style={{ background: "none", border: "none", fontSize: 12.5, color: "#9CA3AF", cursor: "pointer" }}>Skip tour</button>
      </div>
      {/* A bar reads as "almost there" at a glance, without having to do the math on
          "3 of 4" — a small thing, but one less thing to process. */}
      <div style={{ height: 4, borderRadius: 2, background: "#EEF0F4", marginBottom: 14, overflow: "hidden" }}>
        <div
          style={{
            height: "100%", width: "100%", background: PRIMARY, borderRadius: 2,
            transform: `scaleX(${(i + 1) / steps.length})`, transformOrigin: "left",
            transition: "transform .2s ease",
          }}
        />
      </div>
      {step.lucideIcon ? (
        <step.lucideIcon size={34} color={PRIMARY_TEXT_ON_TINT} strokeWidth={1.6} style={{ marginBottom: 8 }} />
      ) : (
        <FreehandIcon name={step.icon} size={36} color={PRIMARY_TEXT_ON_TINT} style={{ marginBottom: 8 }} />
      )}
      <div style={{ fontSize: 19, fontWeight: 700, marginBottom: 10 }}>{step.title}</div>
      <ul style={{ margin: 0, marginBottom: 18, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 7 }}>
        {step.bullets.map((b, idx) => (
          <li key={idx} style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 15, color: "#2A2A2A", lineHeight: 1.4 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: PRIMARY, marginTop: 7, flexShrink: 0 }} />
            {b}
          </li>
        ))}
      </ul>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        {i > 0 && <button onClick={() => setI((n) => n - 1)} style={ghostBtn}>Back</button>}
        <button onClick={() => (isLast ? finish() : setI((n) => n + 1))} style={primaryBtn}>{isLast ? "Done" : "Next"}</button>
      </div>
      </div>
    </>
  );
}
