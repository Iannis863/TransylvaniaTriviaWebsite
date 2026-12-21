import { useEffect, useState } from "react";
import { getPreviewWeekIndex } from "@/lib/weeklyEngine";
import type { WeekView } from "@shared/puzzle-week";

type Clock = WeekView & { serverTime: string; analyticsEnabled: boolean };

export function usePuzzleWeek() {
  const [clock, setClock] = useState<Clock>();
  const [preview, setPreview] = useState(getPreviewWeekIndex);
  const [error, setError] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let disposed = false;
    let version = 0;
    let deadline = Infinity;
    const update = async () => {
      const current = ++version;
      setPreview(getPreviewWeekIndex());
      const now = Date.now();
      if (now >= deadline) setClock(undefined);
      try {
        const response = await fetch("/api/puzzles/week", { cache: "no-store", signal: AbortSignal.timeout?.(8000) });
        if (!response.ok) throw new Error();
        const data: Clock = await response.json();
        if (disposed || version !== current) return;
        const remaining = Date.parse(data.nextResetAt) - Date.parse(data.serverTime);
        if (!Number.isSafeInteger(data.weekIndex) || !Number.isFinite(remaining) || remaining <= 0) throw new Error();
        clearTimeout(timer);
        deadline = now + remaining;
        // Never keep a previous unlock while waiting for the server at midnight.
        timer = setTimeout(() => { setClock(undefined); void update(); }, Math.max(1, deadline - Date.now()));
        setError(false);
        setClock(data);
      } catch {
        if (!disposed && version === current) setError(true);
      }
    };
    void update();
    const poll = setInterval(update, 15000);
    const events = ["focus", "storage", "online", "pageshow"];
    events.forEach(event => window.addEventListener(event, update));
    document.addEventListener("visibilitychange", update);
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(poll);
      events.forEach(event => window.removeEventListener(event, update));
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return { weekIndex: preview ?? clock?.weekIndex, isPreview: preview !== null, clock, error };
}
