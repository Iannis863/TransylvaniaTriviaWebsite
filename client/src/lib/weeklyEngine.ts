import { getFullSchedule, type ScheduleEdition } from "../../../shared/schedule.js";
import { bucharestParts } from "../../../shared/event-time.js";
import { getRealCurrentWeekIndex, puzzleSchedule, weekReference } from "../../../shared/puzzle-week.js";
export { EPOCH_START, getRealCurrentWeekIndex, getWeekDateRange, getPuzzleWeekId } from "../../../shared/puzzle-week.js";

export function getPreviewWeekIndex(): number | null {
  try {
    const requested = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("previewWeek") : null;
    const value = requested ?? sessionStorage.getItem("admin_preview_week");
    if (value === null || !/^\d+$/.test(value)) return null;
    const index = Number(value);
    return Number.isSafeInteger(index) && index <= 10000 ? index : null;
  } catch { return null; }
}

export function getCurrentWeekIndex(now = new Date()): number {
  return getPreviewWeekIndex() ?? getRealCurrentWeekIndex(now);
}

export function getEditionForWeek(weekIndex: number): ScheduleEdition | null {
  const date = weekReference(weekIndex);
  return puzzleSchedule(getFullSchedule(bucharestParts(date).year, date)).week(weekIndex).edition;
}
