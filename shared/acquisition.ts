export const sources = {
  instagram: "Instagram",
  tiktok: "TikTok",
  facebook: "Facebook",
  youtube: "YouTube",
  friends: "Prieteni sau colegi",
  team: "Altă echipă",
  posters: "Afișe sau invitații",
  venue: "Direct de la locație",
  google: "Google",
  other: "Altă sursă",
  university: "Eveniment universitar",
} as const;

export type Source = keyof typeof sources;
// Keep retired identifiers readable without accepting them on new confirmations.
export const publicSourceIds = [
  "instagram", "tiktok", "facebook", "youtube", "friends", "team", "posters", "venue", "google", "other",
] as const satisfies readonly Source[];
export const sourceIds = [...publicSourceIds, "university"] as const;
export const sourceDetailsLimit = 200;

export interface AcquisitionReport {
  editions: { id: string; label: string; season: string }[];
  total: number;
  records: { teamName: string; source: Source; referrer: string | null; sourceDetails: string | null; editionId: string; answeredAt: string }[];
  referrals: { name: string; count: number }[];
  unnamedReferrals: number;
}
