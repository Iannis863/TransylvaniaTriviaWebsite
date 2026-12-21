import { sourceIds, type Source } from "../shared/acquisition.js";

// Keep the marketing identity independent of account, reservation and leaderboard rules.
export function acquisitionName(name: string) {
  return name.trim().replace(/\s+/gu, " ").toLocaleLowerCase("ro-RO").normalize("NFC");
}

export function isCompletedSource(value: unknown): value is Source {
  return typeof value === "string" && sourceIds.includes(value as Source);
}
