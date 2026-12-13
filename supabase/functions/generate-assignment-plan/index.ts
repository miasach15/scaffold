// Supabase Edge Function: breaks a pasted-in assignment prompt/instructions into an
// ordered list of concrete work steps using Claude, returned as structured JSON.
//
// Deploy with:  supabase functions deploy generate-assignment-plan
// Requires an ANTHROPIC_API_KEY secret (same one used by generate-goal-plan):
//   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");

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
  },
  required: ["steps"],
  additionalProperties: false,
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { title, type, details, dueDate, stepHint, lightened } = await req.json();
    if (!details || !details.trim()) {
      return new Response(JSON.stringify({ error: "missing assignment details" }), { status: 400, headers: corsHeaders });
    }
    if (!ANTHROPIC_API_KEY) {
      return new Response(JSON.stringify({ error: "ANTHROPIC_API_KEY not set" }), { status: 500, headers: corsHeaders });
    }

    // An Assessment (studying for a test) gets a materially different prompt than an
    // Assignment (producing and turning in a deliverable) — the risk here isn't pacing,
    // it's the model confidently inventing specific exam content (topics, formulas,
    // chapter numbers) it has no real basis for, which could send a student studying the
    // wrong thing entirely. The anti-hallucination instruction below is the point of
    // this whole branch; everything else just carries over the same sizing/title rules.
    const isAssessment = type === "Assessment";
    const prompt = isAssessment ? `A student is studying for${title ? ` "${title}"` : " a test"}${dueDate ? `, on ${dueDate}` : ""}. Here's what they gave as context:

"""
${details.trim()}
"""

Break this into an ordered list of study sessions leading up to the test.

Ground every session strictly in what's actually in the context above — if it names real topics, chapters, problem types, or material to review, build the sessions around THAT content specifically. But if what's there is thin (e.g. just the test's name/subject, or a vague one-liner with no real content to go on), do NOT guess or invent what might be covered — never fabricate specific topics, formulas, chapter numbers, or content the student didn't actually give you. In that case, fall back to plain, generic session titles instead (e.g. "Study session 1", "Review notes", "Practice problems", "Final review") rather than confidently-sounding but made-up specifics. When in doubt, be more generic, not more specific.

Each session should be sized as ONE real sitting, roughly 30 minutes for an early/light review session up to 90 minutes for the night-before cram — sessions should genuinely intensify as the test gets closer, not stay flat.
${stepHint ? `\nThe student has about ${stepHint} day${stepHint === 1 ? "" : "s"} of runway before it, so aim for around ${stepHint} sessions if that genuinely fits — but never pad the list with filler just to hit that number.` : ""}

For EACH session, also give a realistic "minutes" estimate (30-90) for that specific session, ramping up as the test approaches — don't reuse the same number for every one.

Titles matter a lot here because they get shown as small chips on a calendar, so keep them short:
- Max ~4-5 words, under 30 characters. Lead with a verb (e.g. "Review chapter 3", "Practice problems", "Final review") — no filler words like "consider" or "try to", no sub-clauses, no trailing detail after a comma or "for"/"about".
- Never use a comma anywhere in a title — that reads as several separate items elsewhere in the app, not one. Pick the single most important verb+object instead, and drop the rest.${lightened ? `

The student told Scaffold they're feeling overwhelmed this week. Lean shorter on the early/light sessions (closer to 20-30 minutes) and keep the schedule from ramping up too aggressively — still intensify toward the test, just more gently.` : ""}` : `A student has this assignment${title ? ` titled "${title}"` : ""}${dueDate ? `, due ${dueDate}` : ""}. Here are the assignment details/instructions:

"""
${details.trim()}
"""

Break this into an ordered list of concrete work steps a student would do in sequence to complete and turn in the assignment — from the first step to final submission.

Each step should be sized as ONE sitting of about 20 to 45 minutes of real, focused work — small enough to feel like a quick, doable chunk, not a big looming block of time. This still isn't a trivia checklist item: things like "open the doc", "read the prompt", "check requirements", or "inspect checklist" are all too small on their own — fold trivial steps like that into the smallest adjacent piece of real work they support. Size the NUMBER of steps to the actual scope of the assignment, same as you always would — a short assignment might only need 2-3 steps, a substantial one might need many more — just with each individual step now sized smaller per the rule above. Don't inflate the count just to fill the calendar or hit some target; some assignments honestly only need a few steps, and that's fine.

The ONE deliberate exception to all of that: the very FIRST step must be a tiny, ~2-minute kickoff action — not real progress, just physically starting (e.g. "Open the doc and write the title", "Open a blank file and name it"), something with zero resistance. Starting is usually the actual barrier, not the work itself.

Balance effort, not just step count: don't let an early, lighter phase (gathering sources, picking quotes, outlining) soak up several steps while the heaviest phase (drafting, writing, building) gets compressed into just one step right before the deadline. If drafting/writing is the biggest piece of real work — it usually is — give IT the most steps (e.g. one step per section/paragraph/part), and keep prep phases to as few steps as they honestly need. Each step in the list should represent roughly the same amount of substantive effort as the others, not wildly different amounts dressed up as equal-looking line items.
${stepHint ? `\nThe student has ${stepHint} work day${stepHint === 1 ? "" : "s"} available before it's due, so aim for around ${stepHint} steps if that genuinely fits the assignment's scope — but never pad the list with filler or merge unrelated work just to hit that number. Go with fewer or more steps if the real scope calls for it.` : ""}

For EACH step, also give a realistic "minutes" estimate for that specific step — don't just reuse the same number for every step. The tiny kickoff step is the one exception to the 20-45 range: give it 2. A step that's mostly reading/organizing/light editing genuinely runs shorter (20-30) than one that's real drafting/writing/problem-solving from scratch (35-45), even though both clear the 20-minute floor above. Estimate each one on its own merits, the way an honest student would if asked "how long will THIS part actually take me."

Titles matter a lot here because they get shown as small chips on a calendar, so keep them short:
- Max ~4-5 words, under 30 characters. Lead with a verb (e.g. "Outline the essay", "Draft intro paragraph", "Cite sources", "Proofread and submit") — no filler words like "consider" or "try to", no sub-clauses, no trailing detail after a comma or "for"/"about".
- Never use a comma anywhere in a title, including a list like "Revise, format, and submit" — that reads as several separate items elsewhere in the app, not one. Pick the single most important verb+object instead (e.g. "Proofread and submit"), and drop the rest.${lightened ? `

The student told Scaffold they're feeling overwhelmed this week. Lean toward the smaller, lighter end of everything above: steps closer to 15-25 minutes rather than up near 45, and fewer of them overall where the scope genuinely allows it — the goal right now is "this feels doable," not maximum thoroughness.` : ""}`;

    // Anthropic's API occasionally returns a transient overloaded_error / 429 —
    // retry a couple times with backoff before giving up.
    let res: Response | null = null;
    let lastErrText = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: "claude-opus-5",
          max_tokens: 1500,
          output_config: {
            effort: "medium",
            format: { type: "json_schema", schema: PLAN_SCHEMA },
          },
          messages: [{ role: "user", content: prompt }],
        }),
      });

      if (res.ok) break;

      lastErrText = await res.text();
      const retryable = res.status === 429 || res.status === 529 || lastErrText.includes("overloaded_error");
      if (!retryable || attempt === 2) break;
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1) * (attempt + 1))); // 600ms, 2400ms
    }

    if (!res || !res.ok) {
      const friendly = lastErrText.includes("overloaded_error")
        ? "Claude is a bit overloaded right now. Try again in a few seconds."
        : lastErrText;
      return new Response(JSON.stringify({ error: friendly }), { status: 502, headers: corsHeaders });
    }

    const data = await res.json();

    if (data.stop_reason === "refusal") {
      return new Response(JSON.stringify({ error: "The request was declined. Try rephrasing the details." }), { status: 422, headers: corsHeaders });
    }

    const textBlock = (data.content || []).find((b: { type: string }) => b.type === "text");
    if (!textBlock) {
      return new Response(JSON.stringify({ error: "no plan returned" }), { status: 502, headers: corsHeaders });
    }

    const plan = JSON.parse(textBlock.text);
    return new Response(JSON.stringify(plan), { status: 200, headers: { ...corsHeaders, "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: corsHeaders });
  }
});
