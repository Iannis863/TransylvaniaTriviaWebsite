export const teamSize = { min: 1, max: 6 } as const;
export const weeklyFeePerPerson = 10;

export interface CapacityRules {
  initial: number;
  secondAt: number;
  second: number;
  thirdAt: number;
  third: number;
}

export const defaultRules: CapacityRules = { initial: 10, secondAt: 9, second: 12, thirdAt: 11, third: 15 };
export type CapacitySetting =
  | { mode: "season" }
  | { mode: "custom"; rules: CapacityRules }
  | { mode: "fixed"; maxTeams: number; rules?: CapacityRules };

export function validThresholds(rules: CapacityRules) {
  return rules.initial < rules.second && rules.second < rules.third &&
    rules.secondAt <= rules.initial && rules.secondAt < rules.thirdAt && rules.thirdAt <= rules.second;
}

// Retain opened places after cancellations. Saving a new policy resets the previous value.
export function expandedCapacity(confirmed: number, previous = 0, policy: CapacityRules | number = defaultRules) {
  const capacity = typeof policy === "number" ? policy
    : confirmed >= policy.thirdAt ? policy.third : confirmed >= policy.secondAt ? policy.second : policy.initial;
  return Math.max(confirmed, previous, capacity);
}

// Before custom policies, all automatic stages shared one column with manual overrides.
export function legacySetting(previous?: number): CapacitySetting {
  return previous && ![defaultRules.initial, defaultRules.second, defaultRules.third].includes(previous)
    ? { mode: "fixed", maxTeams: previous } : { mode: "season" };
}

export function capacityPolicy(setting?: CapacitySetting, season = defaultRules, previous?: number) {
  setting ??= legacySetting(previous);
  if (setting.mode === "fixed") return setting.maxTeams;
  if (setting.mode === "custom") return setting.rules;
  return season;
}

export type WaitingTeam = { teamName: string; memberCount: number };
export const reservationLabels = {
  CONFIRMED: "Confirmată",
  WAITLISTED: "Pe lista de așteptare",
  CANCELLED: "Anulată",
} as const;

export function canReleaseMore(capacity: number, policy: CapacityRules | number) {
  return typeof policy !== "number" && validThresholds(policy) &&
    ((capacity < policy.second && policy.secondAt <= capacity) ||
     (capacity < policy.third && policy.thirdAt <= capacity));
}
