import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useBackgroundInert } from "../../hooks/useBackgroundInert";

// Every full-screen modal (Settings, Brain Dump, Weekly Review, Search, task/session
// detail, etc.) renders through this instead of inline — it portals to document.body
// (a sibling of #root, so it stays interactive while #root goes inert) and makes the
// rest of the app unreachable by click OR keyboard for as long as it's mounted.
export default function ModalPortal({ children }) {
  useBackgroundInert();
  // Escape closes the top modal by clicking its own backdrop, so each one keeps whatever
  // it already does on close. A field that uses Escape itself (cancelling an inline edit)
  // is left to handle it.
  const ref = useRef(null);
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target.matches?.("input, textarea, select")) return;
      const open = document.querySelectorAll(".modal-portal-enter");
      if (open[open.length - 1] !== ref.current) return;
      (ref.current.querySelector(".sheet-overlay") || ref.current.firstElementChild)?.click();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
  // The fade-in itself lives in App.jsx's global stylesheet (.modal-portal-enter) so
  // every modal gets it for free just by going through this one shared wrapper.
  return createPortal(<div ref={ref} className="modal-portal-enter" role="dialog" aria-modal="true">{children}</div>, document.body);
}
