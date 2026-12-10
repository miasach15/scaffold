// Shared by StepNotes.jsx and every row that renders it, so a row's own main checkbox
// can tell whether more than one comma-joined micro-step is bundled into its one task —
// checking off "the first step" must never silently finish every other step bundled in
// alongside it. Kept in its own file (not inside StepNotes.jsx) purely so that component
// file can stay a pure component export for fast refresh.
const stepParts = (notes, title) => {
  if (!notes) return [];
  return notes.split(",").map((s) => s.trim()).filter(Boolean).filter((p) => p.toLowerCase() !== (title || "").toLowerCase());
};

export const remainingNoteSteps = (notes, title, checkedSteps) => {
  const checked = checkedSteps || [];
  return stepParts(notes, title).filter((p) => !checked.includes(p));
};
