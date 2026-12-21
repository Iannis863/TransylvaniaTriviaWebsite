import { createHmac, randomBytes } from "node:crypto";
import type { Express, RequestHandler } from "express";
import { z } from "zod";
import { gameTypes, getPuzzleWeekId, weekView, type GameType } from "../shared/puzzle-week.js";
import type { GameActivity, InsertPuzzleProgress, User } from "../shared/schema.js";
import { isTargetSolution } from "../shared/target-game.js";
import { activeGameWeek } from "./calendar.js";
import { gameContent } from "./content.js";
import { databaseSessionSecret } from "./db.js";
import { notifications, gamesEmailScope } from "./notifications.js";
import { requireUser, rateLimit, safeEqual } from "./security.js";
import { storage } from "./storage.js";

const tracking = () => process.env.GAME_ANALYTICS_ENABLED === "true";
const localSecret = randomBytes(32);
function digest(...parts: string[]) {
  return createHmac("sha256", databaseSessionSecret ?? process.env.SESSION_SECRET ?? localSecret)
    .update(JSON.stringify(["weekly-games", ...parts])).digest("base64url");
}
const optionalUser: RequestHandler = (req, res, next) => req.session?.userId ? requireUser(req, res, next) : next();
const play = z.object({
  teamId: z.string().min(1).max(100).optional(), guestId: z.string().uuid().optional(),
  weekId: z.string().min(1).max(100), gameType: z.enum(gameTypes),
  isSolved: z.boolean(), data: z.unknown().optional(),
});

async function validSolve(index: number, input: z.infer<typeof play>) {
  const puzzle = await gameContent(index);
  const data = z.record(z.unknown()).parse(input.data);
  switch (input.gameType) {
    case "WORDLE": return data.solution === puzzle.wordleWord;
    case "TARGET": return isTargetSolution(puzzle.targetPuzzle, data.moves);
    case "GLOBLE": return data.country === puzzle.globleTarget;
    case "TIMELINE": {
      const order = z.array(z.string()).length(puzzle.timelineEvents.length).parse(data.order);
      const years = order.map(id => puzzle.timelineEvents.find(e => e.id === id)?.year ?? NaN);
      return new Set(order).size === order.length && years.every((year,i) => Number.isFinite(year) && (!i || years[i-1] <= year));
    }
    case "CONNECTIONS": {
      const groups = z.array(z.array(z.string().max(120)).length(4)).length(4).parse(data.groups);
      const normalize = (sets: string[][]) => JSON.stringify(sets.map(set => JSON.stringify([...set].sort())).sort());
      return normalize(groups) === normalize(puzzle.connectionsGroups.map(group => group.items));
    }
  }
}

function nameOnly(name?: string) {
  return name && !/@|(?:\d[\s()+.\-]*){7}/.test(name) ? name : undefined;
}

async function stats(weekId: string) {
  const [activity, progress, teams, users] = await Promise.all([
    storage.getActivity(weekId), storage.getSolvedGames(weekId), storage.getAllTeams(), storage.getAllUsers(),
  ]);
  const names = new Map(users.map(user => [user.id, nameOnly(user.name)]));
  const teamNames = new Map(teams.map(team => [team.id, nameOnly(team.name)]));
  // Existing team progress can prove a completion, never a measured start.
  const now = new Date();
  const entries: Omit<GameActivity, "expiresAt">[] = activity.filter(row => row.expiresAt > now).sort((a,b) => a.actorId.localeCompare(b.actorId));
  const observed = new Set(entries.filter(row => row.kind === "team" && row.solved)
    .map(row => row.actorId + ":" + row.gameType));
  for (const row of progress) {
    const gameType = gameTypes.find(type => type === row.gameType);
    if (!gameType || observed.has(row.teamId + ":" + gameType)) continue;
    entries.push({ kind: "team", actorId: row.teamId, gameType, started: false, solved: true,
      solverId: row.solvedByUserId, weekId });
  }
  function section(kind: GameActivity["kind"]) {
    const byActor = new Map<string, Partial<Record<GameType, { started: boolean; solved: boolean; solver?: string }>>>();
    for (const entry of entries) {
      if (entry.kind !== kind) continue;
      const games = byActor.get(entry.actorId) ?? {};
      games[entry.gameType] = { started: entry.started, solved: entry.solved,
        solver: entry.solverId ? names.get(entry.solverId) : undefined };
      byActor.set(entry.actorId, games);
    }
    const rows = Array.from(byActor, ([id, games], i) => ({
      name: kind === "guest" ? "Browser " + (i+1) : (kind === "team" ? teamNames : names).get(id) ?? "—",
      games, count: gameTypes.filter(type => games[type]?.solved).length,
    }));
    return { kind, rows, finished: rows.filter(row => row.count === 5).length,
      starts: rows.filter(row => Object.values(row.games).some(game => game.started)).length,
      totals: gameTypes.map(type => ({ type, starts: rows.filter(row => row.games[type]?.started).length,
        solves: rows.filter(row => row.games[type]?.solved).length })) };
  }
  return { tracking: tracking(), sections: [section("team"), section("solo"), section("guest")] };
}
export type WeeklyStats = Awaited<ReturnType<typeof stats>>;

export function registerGameRoutes(app: Express, checkAuth: RequestHandler) {
  app.get("/api/puzzles/week", async (_req, res) => {
    const now = new Date();
    res.set("Cache-Control", "no-store").json({ ...weekView(await activeGameWeek(storage, now)),
      serverTime: now.toISOString(), analyticsEnabled: tracking() });
  });

  app.get("/api/admin/games/:week/stats", checkAuth, async (req, res) => {
    const index = z.coerce.number().int().min(0).max(10000).safeParse(req.params.week);
    if (!index.success) return void res.status(400).json({ message: "Soluție invalidă." });
    res.set("Cache-Control","no-store").json(await stats(getPuzzleWeekId(index.data)));
  });

  app.get("/api/games/progress/:weekId", async (req, res) => {
    const teamId = res.locals.user.teamId;
    if (!teamId || (req.query.teamId && req.query.teamId !== teamId)) return void res.status(403).json({ message: "Acces interzis" });
    const week = await activeGameWeek(storage);
    if (req.params.weekId !== week.weekId) return void res.status(409).json({ message: "Săptămâna jocurilor s-a schimbat. Reîncarcă jocurile." });
    const list = await storage.getPuzzleProgress(teamId, week.weekId);
    const games = Object.fromEntries(gameTypes.map(type => {
      const row = list.find(game => game.gameType === type);
      return [type, { isSolved: !!row?.isSolved, data: row?.data ?? null, solvedAt: row?.solvedAt ?? null }];
    }));
    const solvedCount = Object.values(games).filter(game => game.isSolved).length;
    const allCompleted = solvedCount === gameTypes.length;
    res.set("Cache-Control", "no-store").json({ weekId: week.weekId, teamId, games, solvedCount,
      totalGames: gameTypes.length, allCompleted, secretClueUnlocked: allCompleted && !!week.edition });
  });

  const accept: RequestHandler = async (req, res, next) => {
    try {
      const input = play.parse(req.body);
      const { teamId, weekId, gameType, isSolved, guestId } = input;
      const user: User | undefined = res.locals.user;
      if (teamId !== (user?.teamId ?? undefined) || (!user && !guestId) ||
          (req.path === "/api/games/progress" ? !teamId : teamId && isSolved)) return void res.status(403).json({ message: "Acces interzis" });
      const week = await activeGameWeek(storage);
      if (week.weekId !== weekId) return void res.status(409).json({ message: "Săptămâna jocurilor s-a schimbat. Reîncarcă jocurile." });
      if (isSolved && !await validSolve(week.weekIndex, input)) return void res.status(400).json({ message: "Soluție invalidă." });
      if (+week.nextResetAt <= Date.now()) return void res.status(409).json({ message: "Săptămâna jocurilor s-a schimbat. Reîncarcă jocurile." });
      const expiresAt = new Date(+week.nextResetAt + 90 * 86400000);
      if (teamId && req.path === "/api/games/progress") {
        const result = await storage.savePuzzleProgress({ teamId, editionId: weekId, gameType, isSolved,
          solvedByUserId: isSolved ? user!.id : null,
          data: input.data as InsertPuzzleProgress["data"], solvedAt: isSolved ? new Date() : null }, tracking() ? expiresAt : undefined);
        if (!isSolved) return void res.json(result);
        try {
          await notifications.queueGamesCompleted(teamId, weekId);
          await notifications.deliver(gamesEmailScope(teamId, weekId));
        } catch { console.error("[Email] Game completion email remains pending for retry."); }
        return void res.json(result);
      }
      const kind = teamId ? "team" : user ? "solo" : "guest";
      const actorId = teamId ?? user?.id ?? digest("browser", weekId, guestId!);
      if (tracking()) await storage.recordActivity({ weekId, kind, actorId, gameType, started: true, solved: isSolved, solverId: null, expiresAt });
      // Local replayable progress uses receipts even when collection is disabled.
      res.set("Cache-Control","no-store").json({ receipt: isSolved ? digest(kind, actorId, weekId, gameType) : undefined });
    } catch (error) {
      if (error instanceof z.ZodError) return void res.status(400).json({ message: "Soluție invalidă." });
      next(error);
    }
  };
  app.post("/api/puzzles/play", rateLimit(150), optionalUser, accept);
  app.post("/api/games/progress", accept);
  app.post("/api/games/progress/reset", async (req, res) => {
    const { teamId, weekId } = req.body;
    if (!teamId || teamId !== res.locals.user.teamId) return void res.status(403).json({ message: "Acces interzis" });
    if (weekId !== (await activeGameWeek(storage)).weekId) return void res.status(409).json({ message: "Săptămâna jocurilor s-a schimbat. Reîncarcă jocurile." });
    await storage.resetPuzzleProgress(teamId, weekId);
    res.json({ message: "Progresul jocurilor a fost resetat la 0/5!" });
  });

  app.get("/api/editions/:editionId/clue", optionalUser, async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const { weekId, edition } = await activeGameWeek(storage);
    if (!edition || edition.id !== req.params.editionId) return void res.status(404).json({ message: "Ediție invalidă" });
    const user: User | undefined = res.locals.user;
    if (user?.teamId) {
      const rows = await storage.getPuzzleProgress(user.teamId, weekId);
      if (!gameTypes.every(type => rows.some(row => row.isSolved && row.gameType === type))) return void res.status(403).json({ message: "Acces interzis" });
    } else {
      const actor = user?.id ?? digest("browser", weekId, req.get("X-Guest-Id") ?? "");
      const proofs = (req.get("X-Game-Receipts") ?? "").split(",");
      if (!gameTypes.every((type,i) => safeEqual(proofs[i] ?? "", digest(user ? "solo" : "guest", actor, weekId, type)))) return void res.status(403).json({ message: "Acces interzis" });
    }
    const clue = await storage.getEditionClue(edition.id) || edition.secretClue;
    const current = await activeGameWeek(storage);
    if (weekId !== current.weekId || current.edition?.id !== edition.id) return void res.status(404).json({ message: "Ediție invalidă" });
    res.json({ clue });
  });
}
