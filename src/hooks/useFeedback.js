import { useCallback } from "react";
import { supabase } from "../lib/supabase";

// Write-only on purpose — see migration_feedback.sql. The feedback table has no user_id
// and its one RLS policy only ever grants insert, so nothing here (or anywhere else in
// the app) reads a submission back; there's no "my feedback" list to build. Submissions
// are reviewed directly in the Supabase dashboard.
export function useFeedback() {
  const addFeedback = useCallback(async (message, category) => {
    const { error } = await supabase.from("feedback").insert({ message, category: category || null });
    return { error };
  }, []);
  return { addFeedback };
}
