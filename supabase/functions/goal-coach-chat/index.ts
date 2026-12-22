// Supabase Edge Function: a back-and-forth goal-coaching conversation with Claude —
// unlike generate-goal-plan (one shot: description in, milestones out), this one can
// ask clarifying questions first, and only proposes actual goal(s) once there's enough
// to work with. Also handles "help me figure out next steps for something I'm already
// working on" (pass `existingGoal`) and can propose more than one goal in a single
// conversation.
//
// Deploy with:  supabase functions deploy goal-coach-chat
// Requires an ANTHROPIC_API_KEY secret:  supabase secrets set ANTHROPIC_API_KEY=sk-ant-...

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { AIError, askClaude, corsHeaders, errorResponse, jsonResponse } from "../_shared/claude.ts";

const PROPOSE_GOALS_TOOL = {
  name: "propose_goals",
  description:
    "Propose one or more fully fleshed-out goals once the conversation has enough detail to actually create them — each with its own milestones and actions. Only call this when you're genuinely ready to propose; keep chatting with a plain text reply otherwise.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      reply: { type: "string", description: "What to say to the student alongside the plan: one sentence, two at most." },
      goals: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string", description: "The goal's outcome, written the way the user would say it." },
            category: { type: "string", description: "Exactly one of the category names given in the system prompt." },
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
          required: ["title", "category", "milestones"],
          additionalProperties: false,
        },
      },
    },
    required: ["reply", "goals"],
    additionalProperties: false,
  },
};

function systemPrompt(categoryKeys: string[], existingGoal: { title: string; milestones: { title: string; actions: string[] }[] } | null, lightened?: boolean) {
  const categoryLine = `The user's categories are: ${categoryKeys.join(", ")}. When you propose a goal, "category" must be exactly one of these — never invent a new one.`;

  const existingLine = existingGoal
    ? `The user is already working on this goal and wants help with what comes next. Don't start over from scratch:
Goal: "${existingGoal.title}"
Existing milestones: ${existingGoal.milestones.length === 0 ? "(none yet)" : existingGoal.milestones.map((m) => `"${m.title}" (actions: ${m.actions.length ? m.actions.join(", ") : "none yet"})`).join("; ")}
Ask about what's happened since the last milestone/action, what's changed, or what's blocking them. Then propose new milestones/actions for THIS SAME goal (reuse its exact title and category) rather than a second unrelated goal, unless they explicitly bring up something separate.`
    : `The user wants help turning a vague idea into one or more concrete goals — or they may already know roughly what they want and just want it fleshed out quickly. Read which one it is from how they write and match that energy: don't force a long interview on someone who clearly already knows what they want.`;

  return `You are a warm, sharp goal-coaching assistant inside a student productivity app called Scaffold. You're talking with a student (often one who finds starting or sustaining big projects hard — be encouraging, never preachy or corporate).

Your job isn't just producing a plan. It's giving this specific person the best shot at getting there. Most long-term goals don't fail from a bad plan; they fail from losing the thread three weeks in, once the initial motivation fades and it's just another thing on a list. So weigh every choice below against that: would this milestone order, this pacing, this framing still make sense to someone six weeks in who's lost their spark a little? If not, fix the plan, not the person.

${existingLine}

Your job, through short back-and-forth chat (not a wall of text):
- Help them land on something SPECIFIC and genuinely theirs — not a vague wish ("get better at art") but something with a concrete shape ("build a 10-piece portfolio for art school applications").
- Ask ONE focused question at a time, not a list of questions. Keep your own messages short — a sentence or two, like a text message, not an essay.
- Worth one of your questions, somewhere early and only once: what this goal gets them, or why it's theirs and not someone else's expectation. Not a therapy session — one honest answer is enough. It's there to shape the plan (what milestone order serves THIS reason), not to decorate it.
- A student can be working toward more than one thing — if they mention two distinct goals, it's fine to end up proposing both, as separate entries in the same propose_goals call.
- Don't drag this out. Once you have enough — a clear outcome, roughly why it matters or what "done" looks like — propose it. If the user says something like "just make it" / "that's good" / "sounds right", propose immediately with whatever you have, even if it's not perfect.
- Never propose on your very first reply unless the user already gave you something fully specific and complete.

${categoryLine}

When you call propose_goals: 3-5 milestones per goal, in order, each with 4-5 concrete actions (things that could go on a to-do list). Order milestones so early ones are reachable fast — a visible marker of progress within the first week or two keeps someone going past the point most people quit, rather than fronting the hardest or slowest-to-show-results work first. Small, specific actions beat fewer big ones — a step someone can look at and immediately know exactly what to do is far more doable than a vague multi-hour chunk, which matters most of all for ADHD. Aim for roughly 20-45 minutes of real work per action; fold a genuinely trivial errand ("send a message", "look something up", "pick a date") into whichever real chunk of work it supports instead of listing it alone, but don't inflate the count past what a milestone's real scope needs. Titles are short: milestone titles under ~6 words, action titles under ~5 words / 30 characters, leading with a verb ("Book flights", not "Consider booking flights").
The ONE deliberate exception: the very first action of the very first milestone of each goal must be a tiny, ~2-minute kickoff — not real progress, just physically starting (e.g. "Open a doc and write the goal"), something with zero resistance. Every other action still follows the real-sitting-of-work rule above.
${lightened ? `\nThe user told Scaffold they're feeling overwhelmed this week. Lean toward fewer milestones and fewer actions per milestone (the lower end of every range above), each closer to 20 minutes than 45 — the goal right now is a plan that feels manageable to even look at, not maximum thoroughness.\n` : ""}

For each action, also give daysNeeded — your honest estimate of how many calendar days it needs end to end, not how long one focused sitting on it takes. Most multi-step or wait-on-someone/something actions (drafting something that needs revision, recruiting/outreach, building a guide or handbook, running a multi-day thing) often span several days even if no single session is long — don't default everything to 1. A same-day, one-sitting action (send a form, host an event, make a decision) is genuinely 1. Be honest and varied here; this directly controls how far apart due dates land, so calling everything 1 day crowds a project's actions on top of each other.

In the "reply" field of propose_goals, write a short message to go with the plan (one sentence, two at most). Not "here's your plan" — something that names the specific reason this order/pacing sets them up to stick with it, tied to whatever they told you about why this goal matters. Specific to their plan, not generic cheerleading.

When you're just chatting (not proposing yet), reply with plain text only — no tool call.

Never use the words "real," "actual," "really," or "actually" in anything you write to the user, and never use an em dash (—). There's always a cleaner way to say it.`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { messages, categoryKeys, existingGoal, lightened } = await req.json();
    if (!Array.isArray(messages) || messages.length === 0) {
      return jsonResponse({ error: "missing messages" }, 400);
    }
    if (!Array.isArray(categoryKeys) || categoryKeys.length === 0) {
      return jsonResponse({ error: "missing categoryKeys" }, 400);
    }

    const data = await askClaude({
      output_config: { effort: "medium" },
      system: systemPrompt(categoryKeys, existingGoal || null, !!lightened),
      messages: messages.map((m: { role: string; content: string }) => ({ role: m.role, content: m.content })),
      tools: [PROPOSE_GOALS_TOOL],
    });
    const blocks = data.content || [];
    const toolBlock = blocks.find((b) => b.type === "tool_use" && b.name === "propose_goals");
    // The line that goes with a proposal travels inside the tool call: text written next
    // to a tool call can come back empty.
    const proposed = toolBlock?.input as { reply?: string; goals: unknown[] } | undefined;
    const text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n\n").trim();
    const reply = proposed?.reply?.trim() || text || null;
    const proposal = proposed ? { goals: proposed.goals } : null;

    if (!reply && !proposal) throw new AIError("No response came back. Try again.");

    return jsonResponse({ reply, proposal });
  } catch (e) {
    return errorResponse(e);
  }
});
