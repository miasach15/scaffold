// Supabase Edge Function: generates ONE milestone (with its own actions) at a time for
// "Break it down for me" on the Goals page, instead of generate-goal-plan's one-shot
// "here's the whole thing" approach. The client walks through milestones one by one —
// review/edit/accept each before asking for the next — rather than reviewing a whole
// batch after the fact. The first call decides how many milestones this deserves and
// hands back the first one; every call after that is told the total already decided and
// asked for the next in line, given what's already been accepted.
//
// Deploy with:  supabase functions deploy generate-goal-milestone
// Requires an ANTHROPIC_API_KEY secret:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");

const MILESTONE_SCHEMA = {
  type: "object",
  properties: {
    totalMilestones: { type: "integer", description: "How many milestones this whole goal deserves, decided once on the first call and never changed after." },
    milestone: {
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
  required: ["totalMilestones", "milestone"],
  additionalProperties: false,
};

type PriorMilestone = { title: string; actions: { title: string }[] };

function buildPrompt(outcome: string, category: string | undefined, priorMilestones: PriorMilestone[], milestoneIndex: number, totalMilestones: number | null, lightened: boolean | undefined, rejectedMilestone: PriorMilestone | null, feedback: string | null) {
  const priorLine = priorMilestones.length === 0
    ? "This is the FIRST milestone — nothing's been decided yet."
    : `Already locked in, in order: ${priorMilestones.map((m, i) => `${i + 1}. "${m.title}" (${m.actions.map((a) => a.title).join(", ") || "no actions yet"})`).join("; ")}. Give the NEXT one in the sequence — don't repeat or overlap with any of these.`;

  // "Try again" on the client re-sends the exact same outcome/priorMilestones/index as
  // the call it's retrying — with nothing telling the model its last answer for this
  // same slot was turned down, it had no reason to land anywhere different, which is
  // why pressing it so often just handed back a reworded copy of the same milestone.
  const rejectedLine = rejectedMilestone
    ? `\n\nThe student asked to try again on THIS milestone — their last suggestion, "${rejectedMilestone.title}" (${rejectedMilestone.actions.map((a) => a.title).join(", ") || "no actions"}), wasn't what they wanted. Give a genuinely different take on this same slot in the sequence — a different angle or approach, not just the same actions reworded.`
    : "";

  // `feedback` is the student's own words on what to change, typed next to "Try again" —
  // kept as its OWN block and appended at the very end of the whole prompt (see the
  // return below), deliberately separate from rejectedLine above and placed after every
  // other instruction (word counts, days-needed estimates, title-length rules, etc.) —
  // a specific instruction buried in the middle of a long, detail-heavy prompt is far
  // more likely to get lost among all of that than one that's the last thing the model
  // reads before it actually writes the milestone.
  //
  // Explicitly allowed to override the 4-5-action-count/sizing guidance above, not just
  // sit alongside it — a request like "one action per episode, repeated" for an 8-episode
  // show genuinely needs more than 5 actions, and without this the model kept trying to
  // satisfy both at once, compressing several episodes into one action ("Watch 2 key
  // episodes") instead of actually giving one action per episode like asked.
  const feedbackLine = feedback && feedback.trim()
    ? `\n\nIMPORTANT: the student told you directly what they want changed about this milestone: "${feedback.trim()}". This is a direct instruction, not a suggestion to weigh against the guidance above. If it conflicts with the usual action count (4-5) or sizing rules — for instance, asking for one action per episode/item/person, repeated — follow their instruction exactly instead: let the action count and shape flex to match what they actually asked for, don't compress or merge items together just to stay near 5 actions.`
    : "";

  const countLine = totalMilestones == null
    ? "Decide how many milestones this whole goal deserves (3-5 — lean toward 5, each reading like a real project phase in order, for a substantial undertaking: starting a business, building and shipping something, launching a club, a real research or portfolio project; lean toward 3 for something smaller). This number is final — it won't change on later calls, so pick it carefully now."
    : `The total was already decided as ${totalMilestones}. You're generating milestone ${milestoneIndex} of ${totalMilestones} — echo totalMilestones back unchanged.`;

  return `The user wants to achieve this outcome: "${outcome}"${category ? ` (category: ${category})` : ""}.

You're building this goal's milestones ONE AT A TIME, not all at once — the student reviews and accepts each one before you're asked for the next, so get this one right rather than rushing toward a full plan.

${priorLine}

${countLine}${rejectedLine}

Order milestones so an early one is reachable within the first week or two — most long-term goals die from losing momentum before the first visible win, not from a bad plan, so don't front the hardest or slowest-to-show-results phase first unless it genuinely has to come first (e.g. it's a hard prerequisite for everything after it).

For the milestone you're giving now: 4-5 next actions (things that could go on a to-do list, not vague advice). Small, specific actions beat fewer big ones — a step someone can look at and immediately know exactly what to do, with no "figuring out" left before starting, is far more doable than a vague multi-hour chunk, which matters most of all for ADHD. Each action should be roughly a 20-45 minute sitting, not a vague multi-hour chunk. Sanity-check each one both ways: if it's really several sittings' worth, split it smaller instead of one big line; if it's a genuinely trivial errand ("check email", "look something up", "set a reminder", "pick a date"), fold it into whichever real chunk of work it supports instead of giving it its own line. Size the count to the milestone's real scope — don't inflate it to hit 5 if it only needs 3 or 4.${priorMilestones.length === 0 ? `

The ONE deliberate exception: since this is the first milestone, its very first action must be a tiny, ~2-minute kickoff — not real progress, just physically starting on the goal (e.g. "Open a doc and write the goal"), something with zero resistance. Every other action still follows the real-sitting-of-work rule above.` : ""}

For each action, give daysNeeded — your honest estimate of how many calendar days it needs end to end, not how long one focused sitting on it takes. Most multi-step or wait-on-someone/something actions (drafting something that needs revision, recruiting/outreach, building a guide or handbook, running a multi-day thing) often span several days even if no single session is long — don't default everything to 1. A same-day, one-sitting action (send a form, host an event, make a decision) is genuinely 1. Be honest and varied; this directly controls how far apart due dates land.

Titles matter because they're shown as small chips on a calendar:
- Milestone title: max ~6 words.
- Action titles: max ~4-5 words (aim under 30 characters). Lead with a verb ("Book flights", "Email advisor", "Draft outline") — no filler words like "consider" or "try to", no sub-clauses, no trailing detail after a comma or "for"/"about".${lightened ? `

The user told Scaffold they're feeling overwhelmed this week. Lean toward fewer actions for this milestone (3-4 rather than 5), each closer to 20 minutes than 45 — the goal right now is "this feels manageable," not maximum thoroughness.` : ""}${feedbackLine}`;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { outcome, category, priorMilestones, milestoneIndex, totalMilestones, lightened, rejectedMilestone, feedback } = await req.json();
    if (!outcome || !outcome.trim()) {
      return new Response(JSON.stringify({ error: "missing outcome" }), { status: 400, headers: corsHeaders });
    }
    if (!ANTHROPIC_API_KEY) {
      return new Response(JSON.stringify({ error: "ANTHROPIC_API_KEY not set" }), { status: 500, headers: corsHeaders });
    }

    const prompt = buildPrompt(outcome.trim(), category, Array.isArray(priorMilestones) ? priorMilestones : [], milestoneIndex || 1, totalMilestones ?? null, !!lightened, rejectedMilestone || null, feedback || null);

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
          max_tokens: 1200,
          output_config: {
            effort: "medium",
            format: { type: "json_schema", schema: MILESTONE_SCHEMA },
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
      return new Response(JSON.stringify({ error: "no milestone returned" }), { status: 502, headers: corsHeaders });
    }

    const parsed = JSON.parse(textBlock.text);
    return new Response(JSON.stringify(parsed), { status: 200, headers: { ...corsHeaders, "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: corsHeaders });
  }
});
