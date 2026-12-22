import { useCallback, useRef } from "react";

// Fires `onLongPress` after holding a press still for `delay`ms, without touching
// whatever plain `onClick` already sits on the same element — a quick tap (released, or
// moved far enough to read as a scroll/drag, before the delay's up) falls straight
// through to that click handler untouched; a long-press instead swallows the click that
// follows its own pointerup so the two don't both fire off one gesture. Pointer events
// cover touch and mouse with one implementation, which is all `onLongPress`-using call
// sites need — spread the returned handlers onto the same element as the click.
export function useLongPress(onLongPress, delay = 500) {
  const timerRef = useRef(null);
  const firedRef = useRef(false);
  const startRef = useRef({ x: 0, y: 0 });

  const clear = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);

  const onPointerDown = useCallback((e) => {
    firedRef.current = false;
    startRef.current = { x: e.clientX, y: e.clientY };
    clear();
    timerRef.current = setTimeout(() => {
      firedRef.current = true;
      onLongPress(e);
    }, delay);
  }, [onLongPress, delay, clear]);

  // A moving finger/pointer is scrolling or dragging, not holding still on this one
  // spot — cancels the pending long-press rather than firing it on whatever the
  // pointer happened to end up over.
  const onPointerMove = useCallback((e) => {
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (Math.hypot(dx, dy) > 10) clear();
  }, [clear]);

  const onClickCapture = useCallback((e) => {
    if (firedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      firedRef.current = false;
    }
  }, []);

  return { onPointerDown, onPointerMove, onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear, onClickCapture };
}
