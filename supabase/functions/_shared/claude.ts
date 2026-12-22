// Everything the six AI functions have in common: which model they use, how a request is
// sent and retried, and what the student is told when something goes wrong. The Supabase
// CLI bundles this file into each function that imports it, so there is nothing to
// deploy on its own, but a change here only goes live once those functions are redeployed.

const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY");
const MODEL = "claude-opus-5-6";
// A ceiling, not a target: only what gets used is billed. The model's own thinking counts
// toward it, so a tight number cuts plans off halfway.
const MAX_TOKENS = 16000;
// Supabase drops a request that has been quiet for 150 seconds, so stop before that and
// send back a message the app can show.
const TIME_LIMIT_MS = 130_000;

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

export const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

// An error whose message is written for the student to read.
export class AIError extends Error {
  status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.status = status;
  }
}

export const errorResponse = (e: unknown) => {
  if (e instanceof AIError) return jsonResponse({ error: e.message }, e.status);
  console.error("unexpected error", e);
  return jsonResponse({ error: "Something went wrong on our end. Try again." }, 500);
};

type Block = { type: string; text?: string; name?: string; input?: unknown };
type Reply = { stop_reason: string; content: Block[] };

function apiError(status: number, body: string): AIError {
  console.error("Claude API error", status, body.slice(0, 1000));
  if (status === 429 || status === 529 || body.includes("overloaded_error")) {
    return new AIError("The AI is busy right now. Try again in a few seconds.", 503);
  }
  if (status === 401 || status === 403) return new AIError("The AI key isn't working. Check ANTHROPIC_API_KEY in Supabase.");
  if (body.includes("credit balance")) return new AIError("The AI account is out of credits.");
  if (body.includes("data retention")) return new AIError("The AI account's data retention setting doesn't allow this model.");
  if (status === 413) return new AIError("Those photos are too big. Try fewer.", 413);
  return new AIError(`The AI couldn't handle that request (error ${status}).`);
}

export async function askClaude(request: Record<string, unknown>): Promise<Reply> {
  if (!ANTHROPIC_API_KEY) throw new AIError("The AI isn't set up yet: ANTHROPIC_API_KEY is missing.", 500);
  const signal = AbortSignal.timeout(TIME_LIMIT_MS);
  let failure = new AIError("Couldn't reach the AI. Try again.");

  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 600 * attempt * attempt)); // 600ms, 2400ms
    let res: Response;
    let body: string;
    try {
      res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        signal,
        headers: {
          "x-api-key": ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
          // If the model's safety check declines a request by mistake, the API retries it
          // on another model within the same call.
          "anthropic-beta": "server-side-fallback-2026-07-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, fallbacks: "default", ...request }),
      });
      body = await res.text();
    } catch (e) {
      if (signal.aborted) throw new AIError("That took too long. Try again, or give it less to read.", 504);
      console.error("fetch failed", e);
      continue;
    }

    if (!res.ok) {
      failure = apiError(res.status, body);
      if (res.status === 429 || res.status >= 500) continue;
      throw failure;
    }

    const reply = JSON.parse(body) as Reply;
    if (reply.stop_reason === "refusal") throw new AIError("The AI declined that one. Try rewording it.", 422);
    if (reply.stop_reason === "max_tokens") throw new AIError("That plan came out too long to finish. Try breaking off a smaller piece.");
    if (reply.stop_reason === "schema_enforcement_failed") {
      failure = new AIError("The AI's answer came back garbled. Try again.");
      continue;
    }
    return reply;
  }
  throw failure;
}

export type Photo = { mediaType: string; data: string };

// One question in, one JSON answer (matching `schema`) out. Photos go before the text.
export async function askForJSON(prompt: string, schema: unknown, photos: Photo[] = []) {
  const reply = await askClaude({
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    messages: [{
      role: "user",
      content: [
        ...photos.map((p) => ({ type: "image", source: { type: "base64", media_type: p.mediaType, data: p.data } })),
        { type: "text", text: prompt },
      ],
    }],
  });
  const text = reply.content.filter((b) => b.type === "text").pop()?.text;
  if (!text) throw new AIError("Nothing came back. Try again.");
  return JSON.parse(text);
}

const MAX_PHOTOS = 4;
const MAX_PHOTO_CHARS = 5_000_000; // base64 characters, about 3.7 MB of image

export function readPhotos(raw: unknown): Photo[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > MAX_PHOTOS) throw new AIError(`Up to ${MAX_PHOTOS} photos at a time.`, 400);
  return raw.map((p) => {
    if (!p || !["image/jpeg", "image/png", "image/webp"].includes(p.mediaType) || typeof p.data !== "string" || !p.data) {
      throw new AIError("One of those photos couldn't be read. Try taking it again.", 400);
    }
    if (p.data.length > MAX_PHOTO_CHARS) throw new AIError("One of those photos is too big.", 413);
    return { mediaType: p.mediaType, data: p.data };
  });
}

// Goes at the end of a planning prompt when photos came with it.
export const photoNote = (count: number) =>
  count === 0
    ? `\n\nSet "problem" to null.`
    : `\n\nThe student attached ${count === 1 ? "a photo" : `${count} photos`} (above) of the instructions. Read everything in ${count === 1 ? "it" : "them"}, handwriting included, and build the plan from what it asks for: required parts, page or word counts, question numbers, checkpoints. Where typed details and a photo disagree, go with the typed details. If the photo can't be read or has nothing in it to plan from, and the typed details aren't enough on their own, return an empty "steps" list and put one short plain sentence in "problem" telling the student what to fix (e.g. "The bottom half is too blurry to read. Try taking it closer."). Otherwise set "problem" to null.`;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// How full each day before the deadline already is. Only minutes come over, never what
// the plans are. The app still picks the dates; this is so the plan fits the time there is.
export function scheduleNote(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  const lines = raw
    .filter((d) => d && typeof d.date === "string" && ISO_DATE.test(d.date))
    .slice(0, 21)
    .map((d) => {
      const weekday = new Date(`${d.date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
      const busy = Math.max(0, Math.round(Number(d.busyMinutes) || 0));
      return `- ${weekday} ${d.date}: ${d.blocked ? "blocked off, no work this day" : busy === 0 ? "nothing planned" : `${busy} minutes already planned`}`;
    });
  if (lines.length === 0) return "";
  return `\n\nHere's what the days before it's due already look like:\n${lines.join("\n")}\nUse this to judge how much fits. Never count on a blocked day. If the open days are few or already heavy, plan fewer, tighter steps that still finish the work; if there's plenty of room, keep steps comfortably small. Scaffold picks the date for each step itself, so don't put days or dates in titles.`;
}
