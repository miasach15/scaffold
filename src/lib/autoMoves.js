import { formatShortDate } from "./dateHelpers";

// Keeps track of what the app rescheduled on its own, so it can say so and take it back.
// A step that gets moved twice in a row counts once, from where it started to where it
// ended up, and one that lands back where it started drops out.
export function mergeMoves(previous, ops, tasks) {
  const byId = new Map(previous.map((m) => [m.taskId, m]));
  for (const op of ops) {
    if (op.type && op.type !== "move") continue;
    const task = tasks.find((t) => t.id === op.taskId);
    if (!task) continue;
    const fromDate = byId.get(op.taskId)?.fromDate ?? task.date;
    byId.delete(op.taskId);
    if (fromDate !== op.toDate) byId.set(op.taskId, { taskId: op.taskId, title: task.title, fromDate, toDate: op.toDate });
  }
  return [...byId.values()];
}

export function movesLabel(moves, todayISO) {
  // Say why when a missed day is what set it off, since the steps after it shift too.
  if (moves.length > 1 && moves.some((m) => m.fromDate < todayISO)) return `A step was missed, so ${moves.length} steps moved`;
  if (moves.length !== 1) return `Moved ${moves.length} steps to other days`;
  const { title, toDate } = moves[0];
  return `Moved "${title.length > 40 ? title.slice(0, 40).trim() + "..." : title}" to ${formatShortDate(toDate)}`;
}

// Work left over from a day that's already gone has nowhere to go back to, but the steps
// that shifted to make room for it do.
export const undoableMoves = (moves, todayISO) => moves.filter((m) => m.fromDate && m.fromDate >= todayISO);
