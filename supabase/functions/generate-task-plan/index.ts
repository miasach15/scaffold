// Supabase Edge Function: breaks a plain task/project (with an optional description) into
// an ordered list of concrete work steps using Claude — the lightweight version of
// generate-assignment-plan for things that aren't school assignments or full Goals
// (e.g. a work deliverable like "marketing analysis for my internship").
//
// Deploy with:  supabase functions deploy generate-task-plan
// Requires an ANTHROPIC_API_KEY secret (same one used by the other planners):
//   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { askForJSON, corsHeaders, errorResponse, jsonResponse, photoNote, readPhotos, scheduleNote } from "../_shared/claude.ts";

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, minutes: { type: "integer" } },
        required: ["title", "minutes"],
        additionalProperties: false,
      },
    },
    problem: { type: ["string", "null"] },
  },
  required: ["steps", "problem"],
  additionalProperties: false,
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { title, details, dueDate, lightened, images, schedule } = await req.json();
    const photos = readPhotos(images);
    if (!title || !title.trim()) {
      return jsonResponse({ error: "missing task title" }, 400);
    }

    const prompt = `Someone has this task/project to get done: "${title.trim()}"${dueDate ? `, due ${dueDate}` : ""}.${details && details.trim() ? `\n\nMore details:\n"""\n${details.trim()}\n"""` : ""}

Break this into an ordered list of concrete work steps to get it fully done — from the first step to the finished result. If there's not much detail given, use your best judgement about what a task like this usually involves.

Each step should be sized as ONE sitting of about 20 to 45 minutes of real, focused work — small enough to feel like a quick, doable chunk, not a big looming block of time. This still isn't a trivia checklist item: things like "open a doc", "gather links", "check requirements", or "make a list" are too small to stand on their own — fold trivial steps like that into the smallest adjacent piece of real work they support. Size the NUMBER of steps to the actual scope of the task, same as you always would — a genuinely small task might only need 2-3 steps, a bigger one might need many more — just with each individual step now sized smaller per the rule above. Don't inflate the count just to fill the calendar or hit some target; some tasks honestly only need a few steps, and that's fine.

The ONE deliberate exception to all of that: the very FIRST step in the list must be a tiny, ~2-minute kickoff action — not real progress on the task, just physically starting it, something with zero resistance (e.g. "Open the doc and write the title", "Open a blank file and name it", "Open your notes app and jot the topic"). Starting is usually the actual barrier, not the work itself — give that moment its own trivially-easy step instead of folding it into the real first chunk of work.

Balance effort, not just step count: don't let an early, lighter phase (research, planning, gathering material) soak up several steps while the heaviest phase (the actual execution/building/writing) gets compressed into just one or two steps right before the deadline. If that execution phase is the biggest piece of real work — it usually is — give IT the most steps, and keep prep phases to as few steps as they honestly need. Each step in the list should represent roughly the same amount of substantive effort as the others, not wildly different amounts dressed up as equal-looking line items.

For EACH step, also give a realistic "minutes" estimate for that specific step — don't just reuse the same number for every step. The tiny kickoff step is the one exception to the 20-45 range: give it 2. A step that's mostly reading/organizing/light editing genuinely runs shorter (20-30) than one that's real drafting/building/problem-solving from scratch (35-45), even though both clear the 20-minute floor above. Estimate each one on its own merits, the way an honest person would if asked "how long will THIS part actually take me."

Titles matter a lot here because they get shown as small chips on a calendar, so keep them short:
- Max ~4-5 words, under 30 characters. Lead with a verb (e.g. "Draft outline", "Analyze survey data", "Build first slides") — no filler words like "consider" or "try to", no sub-clauses, no trailing detail after a comma or "for"/"about".
- Never use a comma anywhere in a title, including a list like "Revise, format, and submit" — that reads as several separate items elsewhere in the app, not one. Pick the single most important verb+object instead (e.g. "Proofread and submit"), and drop the rest.${lightened ? `

The student told Scaffold they're feeling overwhelmed this week. Lean toward the smaller, lighter end of everything above: steps closer to 15-25 minutes rather than up near 45, and fewer of them overall where the scope genuinely allows it — the goal right now is "this feels doable," not maximum thoroughness.` : ""}${scheduleNote(schedule)}${photoNote(photos.length)}`;

    const plan = await askForJSON(prompt, PLAN_SCHEMA, photos);
    return jsonResponse({ ...plan, photosRead: photos.length });
  } catch (e) {
    return errorResponse(e);
  }
});
