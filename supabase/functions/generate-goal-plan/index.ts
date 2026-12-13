// Supabase Edge Function: breaks a free-text goal description into milestones
// and small actions using Claude, returned as structured JSON.
//
// Deploy with:  supabase functions deploy generate-goal-plan
// Requires an ANTHROPIC_API_KEY secret:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    milestones: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: { type: "string" },
          actions: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                daysNeeded: { type: "integer", description: "Realistic calendar days this needs end to end, not minutes of focused work — see the prompt." },
              },
              required: ["title", "daysNeeded"],
              additionalProperties: false,
            },
          },
        },
        required: ["title", "actions"],
        additionalProperties: false,
      },
    },
  },
  required: ["milestones"],
  additionalProperties: false,
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { outcome, category, lightened } = await req.json();
    if (!outcome || !outcome.trim()) {
      return new Response(JSON.stringify({ error: "missing outcome" }), { status: 400, headers: corsHeaders });
    }
    if (!ANTHROPIC_API_KEY) {
      return new Response(JSON.stringify({ error: "ANTHROPIC_API_KEY not set" }), { status: 500, headers: corsHeaders });
    }

    const prompt = `The user wants to achieve this outcome: "${outcome.trim()}"${category ? ` (category: ${category})` : ""}.

Break this into 3-5 concrete milestones that build toward the outcome in order. For each milestone, give 4-5 next actions — things that could go on a to-do list, not vague advice. Small, specific actions beat fewer big ones here: a step someone can look at and immediately know exactly what to do, with no "figuring out" left before starting, is far more doable than a vague multi-hour chunk — this matters most of all for ADHD, where a big fuzzy step is often the whole reason something never gets started.

If this is a substantial undertaking — starting a business, building and shipping an app, launching a nonprofit or club, a real research or portfolio project — lean toward the upper end of both ranges (5 milestones, 5 actions each) and make the milestones read like real project phases in order (e.g. validate the idea, build the first version, launch, grow/sustain it), not a flat checklist. A goal that size deserves a real plan, not a to-do list pretending to be one.

Each action should be a single sitting's worth of real, concrete work — aim for roughly 20-45 minutes, not a vague multi-hour chunk. Before finalizing each action, sanity-check it in BOTH directions: "could a person plausibly sit down and finish just this in one go?" (if it's really several sittings' worth, split it into smaller pieces instead of one big line) and "is this an actual piece of work, not just a 2-minute errand?" (fold a genuinely trivial errand — "check email", "look something up", "set a reminder", "pick a date" — into whichever real chunk of work it supports, rather than giving it its own line). Size the NUMBER of actions to the real scope of the milestone — don't inflate the count just to hit 5 if the milestone genuinely only needs 3 or 4.

The ONE deliberate exception to all of that: the very first action of the very first milestone must be a tiny, ~2-minute kickoff — not real progress, just physically starting on the goal (e.g. "Open a doc and write the goal", "Write down why this matters"), something with zero resistance. Starting is usually the actual barrier. Every other action still follows the real-sitting-of-work rule above.

For each action, also give daysNeeded — your honest estimate of how many real CALENDAR days it needs end to end, not how long one focused sitting on it takes. Most multi-step or wait-on-someone/something actions (drafting something that needs revision, recruiting/outreach, building a guide or handbook, running a multi-day thing) realistically span several days even if no single session is long — don't default everything to 1. A same-day, one-sitting action (send a form, host an event, make a decision) is genuinely 1. Be honest and varied here; this directly controls how far apart due dates land, so calling everything 1 day crowds a real project's actions on top of each other.

Titles matter a lot here because they get shown as small chips on a calendar, so keep them short:
- Milestone titles: max ~6 words.
- Action titles: max ~4-5 words (aim under 30 characters). Lead with a verb (e.g. "Book flights", "Email advisor", "Draft outline") — no filler words like "consider" or "try to", no sub-clauses, no trailing detail after a comma or "for"/"about". If the full idea needs more words, cut it down to the core verb + object and drop the rest. A short title is still fine even though the underlying action is a big chunk of work — the title doesn't need to describe every sub-step, just the headline.${lightened ? `

The user told Scaffold they're feeling overwhelmed this week. Lean toward fewer milestones and fewer actions per milestone (the lower end of every range above), each one closer to 20 minutes than 45 — the goal right now is a plan that feels manageable to even look at, not maximum thoroughness.` : ""}`;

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
          max_tokens: 2000,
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
      return new Response(JSON.stringify({ error: "The request was declined. Try rephrasing the outcome." }), { status: 422, headers: corsHeaders });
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
