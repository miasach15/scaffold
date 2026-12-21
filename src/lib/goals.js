// Finds the next not-done action to actually work on for a goal — walks its milestones
// in order and returns the first not-done action of the first milestone that has one,
// same "work through it in order" idea the rest of the app already uses for a
// breakdown/Education series. Returns null once every action in every milestone is done
// (or there are no actions at all yet) — the caller decides what that reads as ("All
// done!" vs "No milestones yet").
export function nextGoalStep(goal) {
  for (const m of goal.milestones) {
    const action = (m.actions || []).find((a) => !a.done);
    if (action) return { milestoneTitle: m.title, actionTitle: action.title };
  }
  return null;
}
