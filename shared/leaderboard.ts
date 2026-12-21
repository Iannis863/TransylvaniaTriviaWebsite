// Scores are stored as hundredths to preserve exact decimal totals and ties.
export interface LeaderboardIdentity {
  id: string;
  name: string;
  nameKey: string;
  teamId: string | null;
}
export interface LeaderboardEdition {
  number: number;
  eventDate: string;
  scores: Record<string, number>;
}
export interface LeaderboardSeasonData {
  name?: string;
  editions: LeaderboardEdition[];
}
export interface LeaderboardSeason {
  id: string;
  startYear: number;
  number: number;
  updatedAt: Date;
  data: LeaderboardSeasonData;
}
export interface LeaderboardLinkReview {
  before: string;
  after: string;
  token: string;
  records: { season: string; edition: number; date: string; name: string; score: number; display: string }[];
}
export interface PublicLeaderboard {
  currentSeasonId: string | null;
  seasons: { name?: string; id: string; startYear: number; number: number; updatedAt: string | null; editions: { number: number; eventDate: string }[] }[];
  rows: { id: string; name: string; teamId: string | null; scores: Record<string, number>; total: number }[];
}
export function leaderboardNameKey(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("ro-RO");
}
export function leaderboardScoreKey(seasonId: string, edition: number) { return `${seasonId}:e${edition}`; }

export function leaderboardStandings(data: PublicLeaderboard, seasonId: string, edition?: number) {
  const keys = data.seasons.filter(season => seasonId === "all" || season.id === seasonId)
    .flatMap(season => season.editions.filter(item => edition === undefined || edition === item.number)
      .map(item => leaderboardScoreKey(season.id, item.number)));
  const rows = data.rows.filter(row => keys.some(key => row.scores[key] !== undefined))
    .map(row => ({ ...row, visibleTotal: keys.reduce((sum, key) => sum + (row.scores[key] ?? 0), 0), rank: 0 }))
    .sort((a, b) => b.visibleTotal - a.visibleTotal || a.name.localeCompare(b.name, "ro-RO"));
  rows.forEach((row, i) => {
    row.rank = i && row.visibleTotal === rows[i-1].visibleTotal ? rows[i-1].rank : i + 1;
  });
  return rows;
}
