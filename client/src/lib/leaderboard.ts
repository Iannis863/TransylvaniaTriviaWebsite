import { useQuery } from "@tanstack/react-query";
import type { PublicLeaderboard } from "@shared/leaderboard";

export function useLeaderboard(enabled = true) {
  return useQuery<PublicLeaderboard>({
    queryKey: ["leaderboard"],
    enabled,
    queryFn: async () => {
      const response = await fetch("/api/leaderboard", { cache: "no-store", signal: AbortSignal.timeout?.(12000) });
      if (!response.ok) throw new Error("Leaderboard unavailable");
      return response.json();
    },
    retry: 1,
    retryDelay: 500,
    refetchInterval: 60000,
    staleTime: 30000,
  });
}

// A spelling match alone is never evidence of a player's membership.
export function linkedRow(data: PublicLeaderboard | undefined, memberTeamId?: string | null, teamId?: string) {
  if (!teamId || memberTeamId !== teamId) return;
  const matches = data?.rows.filter(row => row.teamId === teamId);
  return matches?.length === 1 ? matches[0].id : undefined;
}
