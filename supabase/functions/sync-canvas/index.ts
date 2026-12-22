// Supabase Edge Function: pulls every upcoming assignment/quiz with a due date from a
// student's own Canvas LMS account, across every active course, so Scaffold doesn't
// need them typed in by hand. Read-only — this never writes anything back to Canvas.
// The client (see App.jsx's syncCanvas) is the one that actually creates/updates
// edu_items from whatever this returns; this function only talks to Canvas and shapes
// the result.
//
// Runs server-side (not from the browser) specifically because Canvas's API doesn't
// send CORS headers a browser would accept, and because the student's own access token
// should never sit in client-side network logs.
//
// Deploy with:  supabase functions deploy sync-canvas
// No secrets needed — domain and token come from the request body, straight from each
// student's own profile (see migration_canvas_sync.sql / useProfile.js), not a shared
// server-side credential.

import { serve } from "https://deno.land/std@0.190.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Accepts whatever shape a student might reasonably paste — a bare hostname, or one
// with "https://", a trailing slash, or a path after it — and reduces it to just the
// hostname Canvas's own API lives at. Rejects anything that still doesn't look like a
// real hostname, rather than silently trying to fetch garbage.
function cleanDomain(input: string): string | null {
  const trimmed = (input || "").trim().replace(/^https?:\/\//i, "").split("/")[0];
  if (!trimmed || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(trimmed)) return null;
  return trimmed;
}

type CanvasCourse = { id: number; name?: string; course_code?: string };
type CanvasAssignment = {
  id: number;
  name?: string;
  due_at?: string | null;
  submission_types?: string[];
  points_possible?: number | null;
  workflow_state?: string;
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const { domain, token } = await req.json();
    if (!token || !token.trim()) {
      return new Response(JSON.stringify({ error: "Missing Canvas access token." }), { status: 400, headers: corsHeaders });
    }
    const host = cleanDomain(domain);
    if (!host) {
      return new Response(JSON.stringify({ error: "That doesn't look like a Canvas domain (e.g. yourschool.instructure.com)." }), { status: 400, headers: corsHeaders });
    }

    const base = `https://${host}/api/v1`;
    const headers = { Authorization: `Bearer ${token.trim()}` };

    const coursesRes = await fetch(`${base}/courses?enrollment_state=active&per_page=100`, { headers });
    if (coursesRes.status === 401) {
      return new Response(JSON.stringify({ error: "Canvas rejected that access token. Generate a new one and try again." }), { status: 401, headers: corsHeaders });
    }
    if (!coursesRes.ok) {
      return new Response(JSON.stringify({ error: `Canvas returned an error (${coursesRes.status}) looking up your courses.` }), { status: 502, headers: corsHeaders });
    }
    const courses: CanvasCourse[] = await coursesRes.json();

    const nowMs = Date.now();
    const items: { externalId: string; title: string; type: string; subject: string | null; dueAt: string }[] = [];

    // One request per active course — a typical course load (a handful of classes) is
    // only a few requests; per_page=100 covers the assignment count any single course
    // realistically has, so this doesn't bother following pagination Link headers.
    for (const course of courses) {
      const subject = course.name || course.course_code || null;
      const assignmentsRes = await fetch(`${base}/courses/${course.id}/assignments?per_page=100&order_by=due_at`, { headers });
      if (!assignmentsRes.ok) continue; // a course this token can't see assignments for — skip it, not the whole sync
      const assignments: CanvasAssignment[] = await assignmentsRes.json();

      for (const a of assignments) {
        if (!a.due_at || a.workflow_state === "deleted" || a.workflow_state === "unpublished") continue;
        const dueMs = Date.parse(a.due_at);
        if (!Number.isFinite(dueMs) || dueMs < nowMs) continue; // already past — nothing to schedule
        if (!a.name || !a.name.trim()) continue;

        const types = a.submission_types || [];
        // A due date alone doesn't mean real work — some instructors put one on a pure
        // announcement/reading reminder with nothing to actually submit and no points
        // attached. submission_types of exactly "none" with no points is Canvas's own
        // signal for that; skip it here rather than importing a fake "assignment" with
        // nothing to do. The reviewer on the client side (see App.jsx's syncCanvas) is
        // still the real safety net for anything this heuristic doesn't catch.
        const isRealWork = !(types.length === 1 && types[0] === "none" && !a.points_possible);
        if (!isRealWork) continue;
        const isQuiz = types.includes("online_quiz");
        items.push({
          externalId: String(a.id),
          title: a.name.trim(),
          type: isQuiz ? "Assessment" : "Assignment",
          subject,
          dueAt: a.due_at,
        });
      }
    }

    return new Response(JSON.stringify({ items }), { status: 200, headers: { ...corsHeaders, "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: corsHeaders });
  }
});
