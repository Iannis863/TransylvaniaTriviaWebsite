import { bucharestDateKey, bucharestParts, eventDateInBucharest } from "./event-time.js";
import { getEditionDateTime, getFullSchedule, type ScheduleEdition } from "./schedule.js";

const DAY = 86400000;
const epoch = Date.UTC(2026, 8, 2);
export const EPOCH_START = new Date("2026-09-02T00:00:00+03:00");
export const gameTypes = ["WORDLE", "TARGET", "TIMELINE", "CONNECTIONS", "GLOBLE"] as const;
export type GameType = typeof gameTypes[number];

function dayNumber(date: Date) {
  const { year, month, day } = bucharestParts(date);
  return (Date.UTC(year, month - 1, day) - epoch) / DAY;
}

function midnight(day: number) {
  const d = new Date(epoch + day * DAY);
  // All boundaries fall on Wednesday or Thursday, away from DST changes.
  return new Date(+eventDateInBucharest(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 20 * 3600000);
}

export function weekReference(index: number) {
  if (!Number.isSafeInteger(index) || index < 0 || index > 10000) throw new RangeError("Invalid puzzle week");
  return midnight(index * 7 + 3);
}

export function getPuzzleWeekId(index: number = getRealCurrentWeekIndex()): string {
  // Permanent storage keys follow the original calendar, even after an event is moved.
  weekReference(index);
  return "week-" + bucharestDateKey(midnight(index * 7 + (index === 13 ? 1 : 0)));
}

export function eligibleEdition(ed: ScheduleEdition) {
  return ed.isPublished !== false && !ed.cancelled && !ed.isCancelled;
}

export function defaultWeek(date: Date) {
  const day = dayNumber(date);
  const position = day % 7;
  if (position === 6) return Math.floor(day / 7);
  if (position === 0 && day >= 7) return day / 7 - 1;
  return null;
}

export function puzzleSchedule(editions: ScheduleEdition[]) {
  const byIndex = new Map<number, ScheduleEdition[]>();
  const shifted = new Set<number>();
  const links = new Map<string, number>();
  for (const ed of editions) {
    if (!eligibleEdition(ed)) continue;
    const date = getEditionDateTime(ed);
    const index = ed.gameWeekIndex === undefined ? defaultWeek(date) : ed.gameWeekIndex;
    if (index == null || index < 0 || index > 10000) continue;
    const group = byIndex.get(index) ?? [];
    group.push(ed);
    byIndex.set(index, group);
    links.set(ed.id, index);
    if (dayNumber(date) === (index + 1) * 7) shifted.add(index + 1);
  }
  const boundary = (index: number) => midnight(index * 7 + Number(shifted.has(index)));
  function week(index: number) {
    const weekId = getPuzzleWeekId(index);
    const startDate = boundary(index);
    const nextResetAt = boundary(index + 1);
    const candidates = byIndex.get(index) ?? [];
    const ed = candidates[0];
    const edition = candidates.length === 1 && getEditionDateTime(ed) >= startDate && getEditionDateTime(ed) < nextResetAt ? ed : null;
    return { weekIndex: index, weekId, startDate, endDate: new Date(+nextResetAt - 1), nextResetAt,
      edition, conflict: !!candidates.length && !edition, candidates };
  }
  function current(now = new Date()) {
    const index = Math.max(0, Math.floor(dayNumber(now) / 7));
    return week(index > 0 && now < boundary(index) ? index - 1 : index);
  }
  return { week, current, links };
}

function defaults(date: Date) {
  return puzzleSchedule(getFullSchedule(bucharestParts(date).year, date));
}

export function getRealCurrentWeekIndex(now = new Date()): number {
  return defaults(now).current(now).weekIndex;
}

export function getWeekDateRange(index: number) {
  const { startDate, endDate, nextResetAt } = defaults(weekReference(index)).week(index);
  return { startDate, endDate, nextResetAt };
}

export type PuzzleWeek = ReturnType<ReturnType<typeof puzzleSchedule>["week"]>;
export interface WeekView {
  weekIndex: number; weekId: string; startDate: string; endDate: string; nextResetAt: string;
  edition: Pick<ScheduleEdition,"id"|"seasonNumber"|"editionNumber"> | null;
  conflict: boolean;
}
export function weekView(week: PuzzleWeek): WeekView {
  const { weekId, weekIndex, startDate, endDate, nextResetAt, edition, conflict } = week;
  return { weekId, weekIndex, startDate: startDate.toISOString(), endDate: endDate.toISOString(), nextResetAt: nextResetAt.toISOString(),
    edition: edition && { id: edition.id, seasonNumber: edition.seasonNumber, editionNumber: edition.editionNumber }, conflict };
}
