import { useEffect, useRef, useState } from "react";
import { GripHorizontal, MonitorSmartphone } from "lucide-react";
import { PRIMARY, PRIMARY_TEXT_ON_TINT, SURFACE } from "../../lib/constants";
import { ghostBtn, primaryBtn } from "../../lib/styles";
import FreehandIcon from "../shared/FreehandIcon";

// Each step explains what Scaffold actually DOES for you rather than walking through
// pages one by one (the old 11-step version was a page-by-page tour and read like a
// feature list, not the reason the app exists). Written to be understood by someone
// seeing the app for the very first time, with no assumed context: plain words, short
// sentences, and the exact button/page name to look for, not a clever one-liner that
// only makes sense once you already know what the feature does. A step uses either
// `icon` (a FreehandIcon name — the hand-drawn set) or `lucideIcon` (a plain lucide-react
// component), never both; only the "install it" step below needs the latter, since no
// freehand phone/desktop icon exists in that set.
const STEPS = [
  {
    view: "dashboard", title: "Write down anything on your mind", icon: "notes-add",
    bullets: [
      "See the \"Brain dump\" button on your Dashboard? Tap it any time you think of something — a task, an idea, anything.",
      "You don't have to figure out where it goes right away. You can sort it out later.",
    ],
  },
  {
    view: "education", title: "We'll turn homework into small steps", icon: "stairs-ascend",
    bullets: [
      "Go to the School page and add a test or assignment, with its due date.",
      "Scaffold automatically splits it into smaller steps and spreads them across your days, so you're never cramming everything at once.",
    ],
  },
  {
    view: "calendar", title: "Check the Calendar to see your days", icon: "calendar-grid",
    bullets: [
      "Everything you have to do gets placed on a specific day for you.",
      "It looks at how busy each day already is, so new work never gets piled on top of what you're already doing.",
    ],
  },
  {
    view: "tasks", title: "Not sure what to do? Just ask", icon: "creativity-idea-bulb",
    bullets: ["On the Tasks page, tap the button that says \"What should I do right now?\" and Scaffold picks one task for you to start."],
  },
  {
    view: "dashboard", title: "Put Scaffold on your home screen", lucideIcon: MonitorSmartphone,
    bullets: [
      "iPhone: Safari → Share → \"Add to Home Screen.\"",
      "Android: Chrome → ⋮ menu → \"Add to Home screen.\"",
      "Computer: click the install icon in the address bar.",
    ],
  },
  {
    view: "dashboard", title: "Turn on reminders", icon: "alert-alarm-bell",
    bullets: ["Tap the gear icon (it's glowing right now) to open Settings, then turn on notifications. You'll get a reminder even when the app is closed."],
    spotlightTarget: "nav-settings",
  },
  {
    view: "dashboard", title: "Something wrong, or an idea for us?", icon: "notes-book",
    bullets: ["Tap the speech-bubble icon (it's glowing right now) any time to tell us. It's completely anonymous, and we read every message."],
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
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: PRIMARY_TEXT_ON_TINT }}>
          <GripHorizontal size={13} strokeWidth={2.3} color="#B4BCC5" />
          {i + 1} of {steps.length}
        </div>
        <button onClick={finish} style={{ background: "none", border: "none", fontSize: 12.5, color: "#9CA3AF", cursor: "pointer" }}>Skip tour</button>
      </div>
      {/* A bar reads as "almost there" at a glance, without having to do the math on
          "3 of 4" — a small thing, but one less thing to process. */}
      <div style={{ height: 4, borderRadius: 2, background: "var(--track, #EEF0F4)", marginBottom: 14, overflow: "hidden" }}>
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
      <div style={{ fontSize: 19, fontWeight: 600, marginBottom: 10 }}>{step.title}</div>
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
