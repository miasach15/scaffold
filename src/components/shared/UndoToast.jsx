import { Undo2 } from "lucide-react";

export default function UndoToast({ label, onUndo }) {
  return (
    <>
      {/* Below 861px, Sidebar's fixed-height bottom tab bar (see Sidebar.jsx) would
          otherwise sit on top of this toast — lift it clear on narrow screens only. */}
      <style>{`
        @media (max-width: 860px) {
          .undo-toast-mobile-lift { bottom: calc(78px + env(safe-area-inset-bottom)) !important; }
        }
      `}</style>
      <div
        className="undo-toast-mobile-lift"
        role="status"
        style={{
          position: "fixed", bottom: "calc(22px + env(safe-area-inset-bottom))", left: "50%", zIndex: 200,
          width: "max-content", maxWidth: "calc(100vw - 32px)",
          animation: "toastSlideIn 180ms ease-out both",
          display: "flex", alignItems: "center", gap: 12, background: "#232833", color: "#fff",
          padding: onUndo ? "10px 10px 10px 16px" : "12px 16px", borderRadius: 12, boxShadow: "0 12px 30px rgba(0,0,0,0.28)",
          fontSize: 13.5, fontFamily: "'DM Sans', sans-serif",
        }}
      >
        <span>{label}</span>
        {onUndo && <button
          onClick={onUndo}
          style={{
            display: "inline-flex", alignItems: "center", gap: 4, background: "rgba(255,255,255,0.14)",
            border: "none", borderRadius: 8, color: "#fff", fontWeight: 600, fontSize: 12.5, padding: "6px 10px", cursor: "pointer", flexShrink: 0,
          }}
        >
          <Undo2 size={13} strokeWidth={2.3} /> Undo
        </button>}
      </div>
    </>
  );
}
