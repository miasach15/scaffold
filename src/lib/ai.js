import { supabase } from "./supabase";
import { addDays, dayBefore, toISO } from "./dateHelpers";

// Calls one of the AI edge functions and throws an Error whose message can be shown as is.
// supabase-js reports any failed call as "non-2xx status code" and leaves the function's
// own explanation unread in the response body, so that gets read here.
export async function askAI(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) {
    let message = null;
    try { message = (await error.context.json()).error; } catch { /* no readable body, use the line below */ }
    throw new Error(message || "Couldn't reach the planner. Check your connection and try again.");
  }
  if (data?.error) throw new Error(data.error);
  // An edge function from before photos existed ignores them without a word, and the plan
  // would look fine while missing everything on the sheet.
  if (body.images?.length > 0 && !data?.photosRead) {
    throw new Error("Photos aren't turned on yet. The planner needs its latest update deployed first.");
  }
  return data;
}

// What the AI functions expect for `images`, from PhotoPicker's photos.
export const photosForAI = (photos) => (photos || []).map((p) => ({ mediaType: "image/jpeg", data: p.preview.split(",")[1] }));

const MAX_DAYS = 21;

// How full each day from today to the day before `dueISO` already is, so the AI can size a
// plan to the time there is. Minutes only: titles never leave the app this way. Uses the
// same per-item fallbacks as distributeDatesByLoad, which picks the dates afterward.
export function daySchedule(dueISO, tasks, events, blockedDates, todayISO = toISO(new Date())) {
  if (!dueISO) return [];
  const blocked = new Set(blockedDates || []);
  const last = dayBefore(dueISO) < todayISO ? todayISO : dayBefore(dueISO);
  const days = [];
  for (let i = 0; i < MAX_DAYS; i++) {
    const date = toISO(addDays(new Date(todayISO + "T00:00:00"), i));
    if (date > last) break;
    const taskMinutes = (tasks || []).filter((t) => t.date === date && !t.done).reduce((sum, t) => sum + (t.duration ?? 30), 0);
    const eventMinutes = (events || []).filter((e) => e.date === date).reduce((sum, e) => sum + (e.duration ?? 60), 0);
    days.push({ date, busyMinutes: taskMinutes + eventMinutes, blocked: blocked.has(date) });
  }
  return days;
}
