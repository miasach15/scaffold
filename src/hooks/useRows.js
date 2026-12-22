import { useCallback, useEffect, useRef, useState } from "react";
import { reportSaveError } from "../lib/saveErrors";

const MAX_RETRIES = 5;

// The one place every data hook loads its rows through. Three rules live here:
//  - A failed refresh never replaces what's on screen. Reloads happen on every tab
//    focus, so a phone waking up with no signal used to swap the whole list for nothing.
//  - `loading` is only true until the first successful load. Background refreshes update
//    in place.
//  - Only the newest request gets applied, so a slow older one can't land last and put
//    stale rows back.
// `query` returns a Supabase result ({ data, error }); `apply` puts its rows into state.
export function useRows(userId, query, apply) {
  const [loading, setLoading] = useState(true);
  const latest = useRef({ query, apply });
  useEffect(() => { latest.current = { query, apply }; });
  const seqRef = useRef(0);
  const triesRef = useRef(0);
  const timerRef = useRef(null);

  const reload = useCallback(async () => {
    if (!userId) return;
    clearTimeout(timerRef.current);
    const seq = ++seqRef.current;
    let result;
    try {
      result = await latest.current.query();
    } catch (error) {
      result = { data: null, error };
    }
    if (seq !== seqRef.current) return;
    if (result.error) {
      console.error("Load failed:", result.error);
      if (triesRef.current === 0) reportSaveError("Couldn't load your latest changes. Trying again.");
      if (triesRef.current < MAX_RETRIES) {
        timerRef.current = setTimeout(reload, 2000 * 2 ** triesRef.current);
        triesRef.current += 1;
      } else {
        triesRef.current = 0;
        setLoading(false);
      }
      return;
    }
    triesRef.current = 0;
    latest.current.apply(result.data);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    reload();
    return () => {
      seqRef.current += 1;
      clearTimeout(timerRef.current);
    };
  }, [reload]);

  return { loading, reload };
}
