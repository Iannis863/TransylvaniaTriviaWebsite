import { useQuery } from "@tanstack/react-query";
import { Sparkle } from "lucide-react";
import { useEffect, useState } from "react";
import { opens, cutoff, source, type PublicStatus } from "@shared/christmas";

const params = new URLSearchParams(location.search).getAll("src");
export const firstSource = source(params.length === 1 ? params[0] : undefined);
export const tag = firstSource === "unknown" ? "" : "?src=" + firstSource;
export function useCampaign() {
  const [expired, setExpired] = useState(false);
  const query = useQuery({
    queryKey: ["/api/christmas"],
    staleTime: 0,
    gcTime: 0,
    retry: 1,
    queryFn: async () => {
      const res = await fetch("/api/christmas", { cache: "no-store", credentials: "omit" });
      if (!res.ok) throw new Error();
      return { ...((await res.json()) as PublicStatus), sync: performance.now() };
    },
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data || data.phase === "archived" || (data.phase === "disabled" && !data.incident)) return false;
      return 60000;
    },
  });
  const { data, refetch } = query;
  useEffect(() => {
    if (!data) return;
    setExpired(false);
    const end = data.phase === "scheduled" ? opens : data.phase === "open" ? cutoff : 0;
    if (!end) return;
    const timer = setTimeout(
      () => {
        setExpired(true);
        void refetch();
      },
      Math.max(0, Math.min(2147483647, end - data.now)),
    );
    return () => clearTimeout(timer);
  }, [data, refetch]);
  return { data, refetch, error: query.isError, open: !expired && data?.phase === "open" };
}
export function ChristmasLink({ open }: { open: boolean }) {
  if (!open) return null;
  return (
    <a
      className="christmas-link relative z-10 my-1 inline-flex w-full items-center justify-center gap-3 rounded-full border border-amber-300 bg-[#741633] px-6 py-5 font-heading text-lg font-bold tracking-widest text-amber-100 transition-colors hover:border-amber-100 hover:bg-[#932144] focus-visible:outline-amber-200 sm:w-[17.5rem] sm:py-7 sm:text-xl"
      href={"/pariudecraciun" + tag}
    >
      <Sparkle aria-hidden="true" className="pointer-events-none absolute -top-2.5 right-[20%] size-5" />
      <span className="inline-flex size-8 items-center justify-center text-2xl">🎄</span>
      Pariul de Crăciun
      <Sparkle aria-hidden="true" className="pointer-events-none absolute -bottom-1.5 left-[18%] size-3" />
    </a>
  );
}
