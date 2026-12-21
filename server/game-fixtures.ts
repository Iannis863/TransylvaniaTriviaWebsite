import { getWeeklyGameData } from "../client/src/lib/weeklyGames.js";
import { getRealCurrentWeekIndex } from "../shared/puzzle-week.js";

export function solution(game: string, index = getRealCurrentWeekIndex(), language: "ro" | "en" = "ro") {
  const puzzle = getWeeklyGameData(index, language);
  switch (game) {
    case "WORDLE": return { solution: puzzle.wordleWord };
    case "TARGET": return { moves: puzzle.targetPuzzle.solution };
    case "TIMELINE": return { order: [...puzzle.timelineEvents].sort((a,b) => a.year-b.year).map(e => e.id) };
    case "CONNECTIONS": return { groups: puzzle.connectionsGroups.map(group => group.items) };
    case "GLOBLE": return { country: puzzle.globleTarget };
  }
}
