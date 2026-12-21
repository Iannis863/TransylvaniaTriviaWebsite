import { calendar, type Calendar, type Season } from "./calendar.js";
import type ExcelJS from "exceljs";
import { createHash, randomUUID } from "node:crypto";
import { bucharestParts } from "../shared/event-time.js";
import { eligibleEdition } from "../shared/puzzle-week.js";
import { getEditionDateTime } from "../shared/schedule.js";
import { leaderboardNameKey, leaderboardScoreKey, type LeaderboardIdentity, type LeaderboardLinkReview, type LeaderboardSeason, type PublicLeaderboard } from "../shared/leaderboard.js";
import type { IStorage } from "./storage.js";

export class LeaderboardError extends Error {}
export interface ImportedLeaderboard {
  editions: number[];
  rows: { name: string; nameKey: string; scores: Record<number, number> }[];
  totalWarnings: number;
}
function fail(message: string): never { throw new LeaderboardError(message); }
function scalar(value: ExcelJS.CellValue): unknown {
  if (value && typeof value === "object") {
    if ("formula" in value || "sharedFormula" in value) return value.result;
    if ("richText" in value) return value.richText.map(item => item.text).join("");
  }
  return value;
}
function score(value: unknown): number | null {
  if (value === null || value === undefined || value === "" || (typeof value === "string" && ["", "-", "—"].includes(value.trim()))) return null;
  const numeric = typeof value === "number" ? value : typeof value === "string" && /^\d+(?:[.,]\d{1,2})?$/.test(value.trim()) ? Number(value.trim().replace(",", ".")) : NaN;
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 100000 || Math.abs(numeric * 100 - Math.round(numeric * 100)) > 0.00001) fail("Scor invalid. Folosește numere pozitive cu maximum două zecimale sau celule goale.");
  return Math.round(numeric * 100);
}

export async function parseLeaderboard(buffer: Buffer): Promise<ImportedLeaderboard> {
  if (!buffer.length || buffer.length > 2 * 1024 * 1024) fail("Fișierul Excel trebuie să aibă maximum 2 MB.");
  try {
    // Keep workbook parsing dependencies off the public API's startup path.
    const { unzipSync } = await import("fflate");
    // Inspect ZIP sizes without inflating any files before handing the workbook to ExcelJS.
    let expanded = 0, files = 0;
    unzipSync(buffer, { filter: entry => {
      expanded += entry.originalSize; files++;
      if (expanded > 12 * 1024 * 1024 || files > 200) fail("Fișierul Excel este prea complex. Încarcă doar tabelul de clasament.");
      return false;
    } });
    const { default: Excel } = await import("exceljs");
    const workbook = new Excel.Workbook();
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    const candidates = workbook.worksheets.filter(sheet => {
      const first = leaderboardNameKey(String(scalar(sheet.getCell(1, 1).value) ?? ""));
      return ["numele echipei", "nume echipă", "team name", "team"].includes(first);
    });
    const sheet = candidates.find(item => item.name === "Overall Ranking") ?? (candidates.length === 1 ? candidates[0] : undefined);
    if (!sheet) fail("Nu am găsit tabelul. Prima coloană trebuie să fie «Numele echipei» sau «Team name».");
    // Bound the amount of work even for sparse workbooks without capping season length.
    if (sheet.rowCount > 2001 || sheet.rowCount * sheet.columnCount > 2001 * 102) fail("Fișierul Excel este prea complex. Încarcă doar tabelul de clasament.");
    const seenEditions = new Set<number>();
    const columns: { column: number; edition: number }[] = [];
    let totalColumn = 0;
    for (let column = 2; column <= sheet.columnCount; column++) {
      const header = leaderboardNameKey(String(scalar(sheet.getCell(1, column).value) ?? "")).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (!header) continue;
      if (["scor final", "scor total", "total", "overall score", "overall", "final score"].includes(header)) {
        if (totalColumn) fail("Tabelul conține coloane duplicate.");
        totalColumn = column; continue;
      }
      const match = /^(?:editia|editie|edition)\s*#?\s*(\d+)$/.exec(header);
      if (!match || Number(match[1]) < 1 || !Number.isSafeInteger(Number(match[1]))) fail("Coloanele trebuie să fie «Ediția 1», «Ediția 2» etc., urmate de «Scor Final».");
      const edition = Number(match[1]);
      if (seenEditions.has(edition)) fail("Tabelul conține coloane duplicate.");
      seenEditions.add(edition);
      columns.push({ column, edition });
    }
    if (!columns.length || !totalColumn || totalColumn < Math.max(...columns.map(item => item.column))) fail("Coloanele trebuie să fie «Ediția 1», «Ediția 2» etc., urmate de «Scor Final».");
    const rows: ImportedLeaderboard["rows"] = [], names = new Set<string>(), played = new Set<number>();
    let totalWarnings = 0;
    for (let row = 2; row <= sheet.rowCount; row++) {
      const nameValue = scalar(sheet.getCell(row, 1).value);
      const values = columns.map(item => scalar(sheet.getCell(row, item.column).value));
      if ((nameValue === null || nameValue === undefined || nameValue === "") && values.every(value => value === null || value === undefined || value === "")) continue;
      if (typeof nameValue !== "string" || nameValue.trim().length < 2 || nameValue.trim().length > 100) fail("Fiecare rând trebuie să aibă un nume de echipă între 2 și 100 de caractere.");
      const name = nameValue.trim(), nameKey = leaderboardNameKey(name);
      if (names.has(nameKey)) fail("Tabelul conține nume de echipe duplicate.");
      names.add(nameKey);
      const scores: Record<number, number> = {};
      columns.forEach((item, index) => {
        // An unevaluated formula is not an absent score.
        const raw = sheet.getCell(row, item.column).value;
        if (raw && typeof raw === "object" && ("formula" in raw || "sharedFormula" in raw) && values[index] === undefined) fail("Salvează formulele calculate în Excel înainte de încărcare.");
        const units = score(values[index]);
        if (units !== null) { scores[item.edition] = units; played.add(item.edition); }
      });
      const suppliedTotal = score(scalar(sheet.getCell(row, totalColumn).value));
      if (suppliedTotal !== null && suppliedTotal !== Object.values(scores).reduce((sum, value) => sum + value, 0)) totalWarnings++;
      rows.push({ name, nameKey, scores });
    }
    if (!rows.length || !played.size) fail("Fișierul nu conține rezultate jucate.");
    return { rows, editions: Array.from(played).sort((a, b) => a - b), totalWarnings };
  } catch (error) {
    if (error instanceof LeaderboardError) throw error;
    return fail("Fișier Excel invalid. Încarcă un fișier .xlsx neprotejat.");
  }
}

export async function planLeaderboardImport(source: IStorage, imported: ImportedLeaderboard, startYear: number, number: number, now = new Date()) {
  const data = await calendar(source, new Date(`${startYear}-07-01T12:00:00Z`));
  if (!data.seasons.some(item => item.number === number && item.startYear === startYear)) fail("Selectează un sezon valid.");
  const schedule = data.editions.filter(item => item.seasonNumber === number);
  const editionDates = new Map(schedule.map(item => [item.editionNumber, getEditionDateTime(item)]));
  for (const edition of imported.editions) {
    const date = editionDates.get(edition);
    if (!date || date >= now) fail("Poți publica rezultate doar pentru ediții care au avut deja loc în sezonul selectat.");
  }
  const id = `${startYear}-s${number}`;
  const [identities, seasons, registeredTeams] = await Promise.all([source.getLeaderboardIdentities(), source.getLeaderboardSeasons(), source.getAllTeams()]);
  const byName = new Map(identities.map(identity => [identity.nameKey, identity]));
  const changed: LeaderboardIdentity[] = [];
  let autoLinked = 0;
  const importedRows = imported.rows.map(row => {
    let identity = byName.get(row.nameKey);
    if (!identity) {
      const matches = registeredTeams.filter(team => leaderboardNameKey(team.name) === row.nameKey);
      identity = { id: randomUUID(), name: row.name, nameKey: row.nameKey, teamId: matches.length === 1 ? matches[0].id : null };
      if (identity.teamId) autoLinked++;
      byName.set(row.nameKey, identity); changed.push(identity);
    }
    return { identity, row };
  });
  const previous = seasons.find(season => season.id === id);
  const editions = previous?.data.editions.filter(edition => !imported.editions.includes(edition.number)) ?? [];
  for (const edition of imported.editions) {
    editions.push({ number: edition, eventDate: editionDates.get(edition)!.toISOString(), scores: Object.fromEntries(importedRows.filter(item => item.row.scores[edition] !== undefined).map(item => [item.identity.id, item.row.scores[edition]])) });
  }
  editions.sort((a, b) => a.number - b.number);
  const season: LeaderboardSeason = { id, startYear, number, updatedAt: now, data: { editions, name: number > 2 ? data.seasons.find(item => item.number === number)?.name : undefined } };
  validateLinks(Array.from(byName.values()), [...seasons.filter(item => item.id !== id), season], await readAliases(source));
  return { season, changed, autoLinked, teams: imported.rows.length, editions: imported.editions, totalWarnings: imported.totalWarnings,
    rows: imported.rows.map(row => ({ name: row.name, scores: row.scores, total: Object.values(row.scores).reduce((sum, value) => sum + value, 0) })) };
}

// The registration calendar looks ahead. Standings change only once a season has begun.
export function latestStarted(schedule: Calendar, now: Date): Season | undefined {
  const starts = new Map<number, number>();
  for (const ed of schedule.editions) {
    if (!eligibleEdition(ed)) continue;
    const time = +getEditionDateTime(ed);
    if (time <= +now && time < (starts.get(ed.seasonNumber) ?? Infinity)) starts.set(ed.seasonNumber, time);
  }
  return schedule.seasons.filter(s => starts.has(s.number))
    .sort((a,b) => starts.get(b.number)! - starts.get(a.number)!).at(0);
}

export async function leaderboardSeason(source: IStorage, now: Date) {
  const current = latestStarted(await calendar(source, now), now);
  if (current) return current;
  // The recurring calendar rolls over in July, before the next autumn opening.
  const { year, month } = bucharestParts(now);
  if (month >= 7 && year > 2026) {
    return latestStarted(await calendar(source, new Date(year + "-06-01T12:00:00Z")), now);
  }
}

// A name from Excel can refer to another imported identity even without a web account.
// Keep this separate from team membership and the immutable keys in published scores.
type Aliases = Record<string, string>;
const aliasKey = "leaderboard-aliases";
export async function readAliases(source: IStorage): Promise<Aliases> {
  return await source.readContent<Aliases>(aliasKey) ?? {};
}

function resolveIdentities(identities: LeaderboardIdentity[], aliases: Aliases) {
  const byId = new Map(identities.map(item => [item.id, item]));
  const resolved = new Map<string, LeaderboardIdentity>();
  for (const item of identities) {
    const target = aliases[item.id];
    const root = target ? byId.get(target) : item;
    if (!root || aliases[root.id] || (target && item.teamId)) {
      fail("Verifică asocierea. Alege numele actual direct, fără asocieri în lanț.");
    }
    resolved.set(item.id, root);
  }
  return resolved;
}

function groupKey(root: LeaderboardIdentity) {
  return root.teamId ? "team:" + root.teamId : root.id;
}

export function validateLinks(identities: LeaderboardIdentity[], seasons: LeaderboardSeason[], aliases: Aliases = {}) {
  const resolved = resolveIdentities(identities, aliases);
  for (const season of seasons) for (const edition of season.data.editions) {
    const seen = new Map<string, string>();
    for (const id of Object.keys(edition.scores)) {
      const root = resolved.get(id);
      if (!root) continue;
      const key = groupKey(root);
      if (seen.has(key)) {
        const name = (id: string) => identities.find(item => item.id === id)?.name;
        fail(`Sezonul ${season.number} (${season.startYear}), ediția ${edition.number} · Verifică „${name(seen.get(key)!)}” și „${name(id)}”. Echipa are deja alt rând din aceeași ediție. Clasamentul a rămas neschimbat.`);
      }
      seen.set(key, id);
    }
  }
}

export async function reviewLeaderboardLink(source: IStorage, id: string, teamId: string | null, aliasId: string | null, token?: string) {
  const [identities, seasons, teams, aliases] = await Promise.all([
    source.getLeaderboardIdentities(), source.getLeaderboardSeasons(), source.getAllTeams(), readAliases(source),
  ]);
  const names = new Map(teams.map(team => [team.id, team.name]));
  const identity = identities.find(item => item.id === id);
  if (!identity) fail("Echipa din clasament nu a fost găsită.");
  if (teamId && (!names.has(teamId) || aliasId)) fail("Selectează o singură echipă validă.");
  const display = (root: LeaderboardIdentity) => (root.teamId && names.get(root.teamId)) || root.name;
  const before = resolveIdentities(identities, aliases);
  const updated = { ...identity, teamId };
  if (aliasId) aliases[id] = aliasId;
  else delete aliases[id];
  const next = identities.map(item => item.id === id ? updated : item);
  validateLinks(next, seasons, aliases);
  const after = resolveIdentities(next, aliases);
  const oldRoot = before.get(id)!;
  const newRoot = after.get(id)!;
  const records: LeaderboardLinkReview["records"] = [];
  const affected = identities.filter(item => groupKey(before.get(item.id)!) === groupKey(oldRoot)
    || groupKey(after.get(item.id)!) === groupKey(newRoot)).sort((a,b) => a.id.localeCompare(b.id));
  for (const season of seasons.sort((a,b) => a.id.localeCompare(b.id))) {
    for (const ed of season.data.editions) for (const item of affected) {
      const score = ed.scores[item.id];
      if (score !== undefined) records.push({
        season: `${season.number} (${season.startYear})`, edition: ed.number, date: ed.eventDate,
        name: item.name, score, display: display(after.get(item.id)!),
      });
    }
  }
  const impact = { before: display(oldRoot), after: display(newRoot), records };
  const fingerprint = createHash("sha256").update(JSON.stringify([id, oldRoot.id, teamId, aliasId, affected, impact])).digest("hex");
  if (token) {
    if (token !== fingerprint) fail("Datele s-au schimbat. Verifică din nou rezultatele înainte de confirmare.");
    if (identity.teamId !== teamId) await source.saveLeaderboardIdentity(updated);
    await source.writeContent(aliasKey, aliases);
  }
  return { ...impact, token: fingerprint };
}

export function publicLeaderboard(identities: LeaderboardIdentity[], seasons: LeaderboardSeason[], teams: { id: string; name: string }[], now = new Date(), current?: Season, aliases: Aliases = {}): PublicLeaderboard {
  const names = new Map(teams.map(team => [team.id, team.name]));
  const roots = resolveIdentities(identities, aliases);
  const rows = new Map<string, PublicLeaderboard["rows"][number]>();
  const published: PublicLeaderboard["seasons"] = [];
  for (const season of seasons) {
    const editions = season.data.editions.filter(ed => new Date(ed.eventDate) < now && Object.keys(ed.scores).length)
      .sort((a,b) => a.number - b.number);
    if (!editions.length) continue;
    published.push({ id: season.id, name: season.data.name, startYear: season.startYear, number: season.number,
      updatedAt: season.updatedAt.toISOString(), editions: editions.map(({number,eventDate}) => ({number,eventDate})) });
    for (const edition of editions) {
      const key = leaderboardScoreKey(season.id, edition.number);
      for (const [sourceId, units] of Object.entries(edition.scores)) {
        const root = roots.get(sourceId);
        if (!root) continue;
        const linked = root.teamId && names.has(root.teamId) ? root.teamId : null;
        const id = linked ? groupKey(root) : root.id;
        const row = rows.get(id) ?? { id, name: linked ? names.get(linked)! : root.name, teamId: linked, scores: {}, total: 0 };
        if (row.scores[key] !== undefined) fail("Verifică asocierile din clasament.");
        row.scores[key] = units;
        row.total += units;
        rows.set(id, row);
      }
    }
  }
  published.sort((a,b) => b.startYear - a.startYear || b.number - a.number);
  const currentSeasonId = current ? `${current.startYear}-s${current.number}` : published[0]?.id ?? null;
  if (current && !published.some(s => s.id === currentSeasonId)) {
    published.unshift({ id: currentSeasonId!, startYear: current.startYear, number: current.number,
      name: current.number > 2 ? current.name : undefined, updatedAt: null, editions: [] });
  }
  return { currentSeasonId, seasons: published, rows: Array.from(rows.values()) };
}
