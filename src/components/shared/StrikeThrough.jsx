import { useEffect, useRef, useState } from "react";

// Wraps a row's title so finishing it draws a coral line through the text left to
// right, instead of the line-through just appearing — the same "the underline draws
// itself on" feel as the marketing site's own coral scribble. Takes over the
// opacity/line-through styling a done title already got — callers stop setting those
// directly and pass `done` here instead. `inline-block` (not the parent's own flex
// item) is what keeps the line's right edge lined up with wherever the text/ellipsis
// actually ends, including a title too long for its row.
export default function StrikeThrough({ done, children, fontSize, fontWeight, color, style }) {
  const [justDone, setJustDone] = useState(false);
  const wasDone = useRef(done);

  useEffect(() => {
    if (done && !wasDone.current) {
      setJustDone(true);
      const t = setTimeout(() => setJustDone(false), 320);
      wasDone.current = done;
      return () => clearTimeout(t);
    }
    wasDone.current = done;
  }, [done]);

  return (
    <span
      style={{
        position: "relative", display: "inline-block", maxWidth: "100%", verticalAlign: "bottom",
        overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        fontSize, fontWeight, color, opacity: done ? 0.5 : 1, ...style,
      }}
    >
      {children}
      {done && (
        <span
          style={{
            position: "absolute", left: 0, right: 0, top: "54%", height: 1.5, background: "#FF9286",
            transformOrigin: "left", transform: "scaleX(1)",
            animation: justDone ? "strikeDraw 300ms ease-out forwards" : "none", pointerEvents: "none",
          }}
        />
      )}
    </span>
  );
}
