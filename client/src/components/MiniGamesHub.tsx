import { t, locale } from "@/lib/i18n";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { useAuth } from "@/lib/auth-context";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sparkles, Crown, CheckCircle2, Lock, Unlock, Scroll, Clock, RotateCcw, Calculator, Compass, ListOrdered, Layers, FileText, AlertTriangle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const WordleGame = lazy(() => import("./games/WordleGame"));
const TargetGame = lazy(() => import("./games/TargetGame"));
const TimelineGame = lazy(() => import("./games/TimelineGame"));
const ConnectionsGame = lazy(() => import("./games/ConnectionsGame"));
const GlobleGame = lazy(() => import("./games/GlobleGame"));
import type { WeeklyGameData } from "@/lib/weeklyGames";
import { gameTypes, type WeekView } from "@shared/puzzle-week";
import { localGames } from "@/lib/local-games";
import { usePuzzleWeek } from "@/hooks/use-puzzle-week";
import SecretClueModal from "./games/SecretClueModal";

type PuzzleContent = WeeklyGameData & WeekView;

export default function MiniGamesHub() {
  const { user, team, isLoading } = useAuth();
  const week = usePuzzleWeek();
  const content = useQuery<PuzzleContent>({
    queryKey: ["games-content", week.weekIndex],
    enabled: week.weekIndex !== undefined,
    queryFn: async () => {
      const response = await fetch(`/api/puzzles/content/${week.weekIndex}`, { signal: AbortSignal.timeout?.(12000) });
      if (!response.ok) throw new Error();
      return response.json();
    },
    retry: 1, retryDelay: 500,
    staleTime: 30000, refetchOnWindowFocus: true, refetchInterval: 60000,
  });
  const [nearGames, setNearGames] = useState(() => location.hash === "#games");
  useEffect(() => {
    if (nearGames) return;
    const warmGames = () => {
      setNearGames(true);
      void Promise.all([import("./games/WordleGame"), import("./games/TargetGame"), import("./games/TimelineGame"), import("./games/ConnectionsGame")]).catch(() => {});
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) warmGames();
    }, { rootMargin: "1100px" });
    observer.observe(document.getElementById("games")!);
    const timer = window.setTimeout(warmGames, 1800);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [!!content.data, nearGames]);
  if (isLoading || week.weekIndex === undefined || !content.data) return <section id="games" className="min-h-[700px] py-12 md:py-16 text-center text-purple-200">
    {content.isError || week.error ? <button onClick={() => week.error ? window.dispatchEvent(new Event("online")) : content.refetch()}>{t("Reîncearcă")}</button> : <GameLoading />}
  </section>;
  // Remount every game, its guesses, and its completion state together on a week/account change.
  const live = !week.isPreview && week.clock ? week.clock : content.data;
  return <WeeklyGames nearGames={nearGames} weeklyData={{ ...content.data, edition: live.edition, nextResetAt: live.nextResetAt, hasEvent: !!live.edition }}
    analytics={!!week.clock?.analyticsEnabled} weekIndex={week.weekIndex} isPreview={week.isPreview} key={`${week.weekIndex}:${week.isPreview}:${user?.id ?? "guest"}:${team?.id ?? "none"}`} />;
}

export function WeeklyGames({ analytics, weekIndex, isPreview, weeklyData, nearGames, closePreview }: {
  analytics: boolean; nearGames: boolean; weekIndex: number; isPreview: boolean;
  weeklyData: PuzzleContent; closePreview?: () => void;
}) {
  const { edition } = weeklyData;
  const { user, team } = useAuth();
  const { toast } = useToast();
  const [activeGameTab, setActiveGameTab] = useState("wordle");
  const [visitedGames, setVisitedGames] = useState(() => new Set(["wordle"]));
  const selectGame = (game: string) => {
    setVisitedGames(previous => new Set([...Array.from(previous), game]));
    setActiveGameTab(game);
  };
  const [isClueModalOpen, setIsClueModalOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const { language } = weeklyData;
  const { weekId } = weeklyData;
  const [local] = useState(() => isPreview || team ? null : localGames(weekId, user?.id));
  const started = useRef(new Set<string>());
  function start(gameType: string) {
    if (!analytics || isPreview || started.current.has(gameType)) return;
    started.current.add(gameType);
    void fetch("/api/puzzles/play", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teamId: team?.id, guestId: local?.guestId(), weekId, gameType, isSolved: false }),
    }).then(response => { if (!response.ok) started.current.delete(gameType); })
      .catch(() => started.current.delete(gameType));
  }
  const [resetVersion, setResetVersion] = useState(0);
  const mounted = useRef(true);
  const progressRequest = useRef(0);
  const progressVersion = useRef(0);
  const pendingSaves = useRef(new Set<string>());
  const [savingCount, setSavingCount] = useState(0);
  const [progressError, setProgressError] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // Solved state per game type (collaborative progress)
  const [solvedGames, setSolvedGames] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(gameTypes.map(type => [type, !!local?.receipts()[type]])));

  const [isLoadingProgress, setIsLoadingProgress] = useState(true);

  // Fetch team puzzle progress from server
  const fetchProgress = async (background = false) => {
    if (!user || !team || isPreview) {
      setIsLoadingProgress(false);
      return;
    }

    if (!background) setIsLoadingProgress(true);
    const request = ++progressRequest.current;
    const version = progressVersion.current;
    try {
      const res = await fetch(`/api/games/progress/${weekId}?teamId=${team.id}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Progress unavailable");
      {
        const data = await res.json();
        if (!mounted.current || request !== progressRequest.current || version !== progressVersion.current) return;
        if (data.weekId !== weekId) throw new Error("Unexpected puzzle week");
        setProgressError(false);
        const map: Record<string, boolean> = {
          WORDLE: false,
          TARGET: false,
          TIMELINE: false,
          CONNECTIONS: false,
          GLOBLE: false,
        };
        Object.entries(data.games || {}).forEach(([key, val]: [string, any]) => {
          map[key] = !!val.isSolved;
        });
        pendingSaves.current.forEach(game => { map[game] = true; });
        setSolvedGames(map);
      }
    } catch (err) {
      if (mounted.current && request === progressRequest.current) setProgressError(true);
      console.error("Failed to fetch game progress:", err);
    } finally {
      if (!background && mounted.current) setIsLoadingProgress(false);
    }
  };

  useEffect(() => {
    fetchProgress();
    if (isPreview || !team) return;
    const refresh = () => { if (!document.hidden) void fetchProgress(true); };
    const timer = setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [weekId, team?.id, isPreview]);

  const handleGameSolved = async (gameType: string, payloadData: any) => {
    if (!mounted.current || isResetting || pendingSaves.current.has(gameType)) return;
    setSolvedGames((prev) => ({ ...prev, [gameType]: true }));

    if (isPreview) return;
    pendingSaves.current.add(gameType);
    setSavingCount(pendingSaves.current.size);
    ++progressVersion.current;
    try {
      const response = await fetch(team ? "/api/games/progress" : "/api/puzzles/play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teamId: team?.id, guestId: local?.guestId(),
          weekId,
          gameType,
          isSolved: true,
          data: payloadData,
        }),
      });
      if (!response.ok) throw new Error(t("Progresul nu a putut fi salvat"));
      if (local) {
        const { receipt } = await response.json();
        if (!receipt) throw new Error();
        if (mounted.current) local.save(gameType, receipt);
      }
      pendingSaves.current.delete(gameType);
      if (team) await fetchProgress(true);
    } catch (err) {
      console.error("Error saving puzzle solve:", err);
      if (!mounted.current) return;
      ++progressVersion.current;
      setSolvedGames(previous => ({ ...previous, [gameType]: false }));
      toast({ title: t("Progres nesalvat"), description: t("Nu am putut salva rezultatul. Încearcă din nou."), variant: "destructive" });
    } finally {
      pendingSaves.current.delete(gameType);
      if (mounted.current) setSavingCount(pendingSaves.current.size);
    }
  };

  const handleResetProgress = async () => {
    if (isResetting || pendingSaves.current.size > 0) return;
    ++progressVersion.current;
    if (!user || !team || isPreview) {
      local?.reset();
      setSolvedGames({
        WORDLE: false,
        TARGET: false,
        TIMELINE: false,
        CONNECTIONS: false,
        GLOBLE: false,
      });
      setResetVersion(value => value + 1);
      toast({ title: t("Progres Local Resetat"), description: t("Toate cele 5 puzzle-uri au fost resetate.") });
      return;
    }

    setIsResetting(true);
    try {
      const res = await fetch("/api/games/progress/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamId: team.id, weekId }),
      });
      if (!res.ok) throw new Error("Reset failed");
      if (res.ok && mounted.current) {
        ++progressVersion.current;
        setSolvedGames({
          WORDLE: false,
          TARGET: false,
          TIMELINE: false,
          CONNECTIONS: false,
          GLOBLE: false,
        });
        setResetVersion(value => value + 1);
        toast({ title: t("Progres Resetat"), description: t("Toate cele 5 puzzle-uri au fost resetate.") });
      }
    } catch (err) {
      toast({ title: t("Eroare"), description: t("Nu s-a putut reseta progresul"), variant: "destructive" });
    } finally {
      setIsResetting(false);
    }
  };

  const solvedCount = Object.values(solvedGames).filter(Boolean).length;
  const allSolved = solvedCount === 5 && savingCount === 0 && !progressError;
  const clueQuery = useQuery<{ clue: string }>({
    queryKey: ["edition-clue", weekId, edition?.id, language, user?.id, team?.id, resetVersion, isPreview],
    enabled: allSolved && !isPreview && !!edition && !progressError,
    queryFn: async () => {
      const response = await fetch(`/api/editions/${edition!.id}/clue`, {
        cache: "no-store",
        headers: local ? { "X-Guest-Id": local.guestId() ?? "",
          "X-Game-Receipts": gameTypes.map(type => local.receipts()[type]).join(",") } : {},
      });
      if (!response.ok) throw new Error(t("Indiciul nu a putut fi încărcat."));
      return response.json();
    },
    refetchInterval: 15000, retry: false, gcTime: 0,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const unlocked = !!edition && !isPreview && allSolved && clueQuery.isSuccess && !!clueQuery.data.clue?.trim();
  const PillIcon = !edition ? Sparkles : unlocked ? Unlock : Lock;
  const reset = new Date(weeklyData.nextResetAt);
  const resetDay = reset.toLocaleDateString(locale(), {
    timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long",
  });
  const resetTime = reset.toLocaleTimeString(locale(), {
    timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });

  function description() {
    if (!edition) return team
      ? t("Săptămâna aceasta nu avem quiz, dar vă puteți antrena împreună!")
      : t("Săptămâna aceasta nu avem quiz, dar poți încerca cele 5 jocuri!");
    if (unlocked) return t("Deschide pergamentul secret pentru a vedea categoria Rundei Surpriză!");
    if (solvedCount === 5) {
      if (isPreview || progressError) return null;
      return clueQuery.isError || (clueQuery.isSuccess && !clueQuery.data.clue?.trim())
        ? t("Indiciul nu a putut fi încărcat. Reîncearcă în câteva momente.")
        : t("Se încarcă indiciul…");
    }
    return team
      ? t("Rezolvați împreună cele 5 jocuri și descoperiți categoria Rundei Surpriză!")
      : t("Rezolvă toate cele 5 jocuri și descoperă categoria Rundei Surpriză!");
  }
  const intro = description();

  const gamesConfig = [
    { id: "wordle", type: "WORDLE", name: "1. Wordle", desc: t("Cuvântul Săptămânii"), icon: FileText },
    { id: "target", type: "TARGET", name: t("2. Atinge Ținta"), desc: t("3 Numere, 2 Pași"), icon: Calculator },
    { id: "timeline", type: "TIMELINE", name: t("3. Cronologie"), desc: t("Ordonare Evenimente"), icon: ListOrdered },
    { id: "connections", type: "CONNECTIONS", name: t("4. Conexiuni"), desc: t("4 Categorii"), icon: Layers },
    { id: "globle", type: "GLOBLE", name: t("5. Ghicește Țara"), desc: t("Ghicește țara secretă"), icon: Compass },
  ];

  return (
    <section id="games" className="py-12 md:py-16 px-4 sm:px-6 lg:px-8 relative">
      <div className="max-w-5xl mx-auto">

        {/* Section Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-purple-950/80 border border-purple-600/40 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-purple-300 mb-3 shadow-[0_0_15px_rgba(168,85,247,0.2)]">
            <PillIcon aria-hidden="true" className="w-3.5 h-3.5 text-amber-400" />
            <span aria-live="polite">{!edition ? t("MOD ANTRENAMENT") : unlocked ? t("CATEGORIE DEBLOCATĂ") : t("RUNDA SURPRIZĂ")}</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-heading tracking-widest text-gold-gradient">
            {t("JOCURILE SĂPTĂMÂNII")}
          </h2>
          {intro && <p className="text-purple-200/80 text-sm sm:text-base max-w-xl mx-auto mt-2 font-light">{intro}</p>}
        </div>

        {isPreview && (
          <p className="mb-6 text-center text-sm text-amber-300">
             {t("Previzualizare: săptămâna")} {weekIndex}{t(". Progresul echipei nu este modificat.")}{" "}
            <button className="underline" onClick={closePreview ?? (() => {
              const url = new URL(window.location.href);
              url.searchParams.delete("previewWeek");
              history.replaceState(history.state, "", url);
              try { sessionStorage.removeItem("admin_preview_week"); } catch { /* Storage may be disabled. */ }
              window.dispatchEvent(new Event("storage"));
            })}>
              {closePreview ? t("Închide") : t("Revino la săptămâna curentă")}</button>
          </p>
        )}

        {/* Double-Bezel Status & Unlock Vault Shell */}
        <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-amber-500/15 via-purple-900/10 to-amber-500/5 ring-1 ring-amber-400/30 shadow-[0_15px_40px_rgba(0,0,0,0.8)] mb-10">
          <div className="p-6 sm:p-8 rounded-[calc(2.5rem-0.5rem)] bg-[#0f051e] shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]">

            <div className="flex flex-col md:flex-row items-center justify-between gap-6">

              <div className="flex w-full min-w-0 items-center gap-4 text-left md:flex-1">
                <div className={`w-16 h-16 shrink-0 rounded-2xl border-2 flex items-center justify-center text-2xl shadow-lg transition-all ${
                  allSolved
                    ? "bg-amber-400 border-amber-200 text-purple-950 shadow-[0_0_25px_rgba(246,184,40,0.5)] animate-pulse"
                    : "bg-purple-950/90 border-purple-600/50 text-amber-300"
                }`}>
                  {allSolved ? <Crown className="w-8 h-8 text-purple-950" /> : <Scroll className="w-8 h-8 text-amber-400" />}
                </div>

                <div className="min-w-0">
                  <div className="[overflow-wrap:anywhere] text-[11px] uppercase tracking-wider font-bold text-purple-300">
                    {team ? <>{t("PROGRES COMUN")} · <strong className="text-amber-300">{team.name}</strong></> : t("PROGRESUL TĂU")}
                  </div>
                  <div className="font-heading text-2xl sm:text-3xl text-white mt-0.5">
                    {solvedCount} {t("DIN 5 JOCURI REZOLVATE")}
                  </div>
                  {!team && !isPreview && (
                    <p className="mt-1 text-xs text-purple-300/75">
                      {!user && <>{t("Vrei să joci în echipă?")}{" "}</>}
                      <button type="button" className="text-left text-amber-300/90 hover:text-amber-200 hover:underline underline-offset-2"
                        onClick={() => window.dispatchEvent(new CustomEvent("open-auth-modal"))}>
                        {user ? t("Creează o echipă sau alătură-te uneia") : t("Autentifică-te")}
                      </button>
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center gap-3 w-full min-w-0 md:w-auto md:max-w-[48%]">
                {!isPreview && edition && (
                  <Button
                    disabled={solvedCount === 5 && !unlocked && (!allSolved || clueQuery.isFetching)}
                    onClick={() => {
                      if (solvedCount === 5 && !unlocked) void clueQuery.refetch();
                      else setIsClueModalOpen(true);
                    }}
                    className={unlocked
                      ? "gold-btn rounded-full max-w-full h-auto min-h-12 whitespace-normal px-4 sm:px-6 py-2 font-heading text-base tracking-wider shadow-[0_0_25px_rgba(246,184,40,0.4)] group flex items-center gap-2"
                      : "purple-btn rounded-full max-w-full h-auto min-h-12 whitespace-normal px-4 sm:px-6 py-2 font-heading text-sm tracking-wider group flex items-center gap-2"}
                  >
                    {unlocked ? (
                      <>
                        <Unlock className="w-5 h-5 text-purple-950" />
                        {t("DESCHIDE PERGAMENTUL SECRET")}
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 text-purple-300" />
                        {solvedCount < 5 ? <>{t("VERIFICĂ STAREA LACĂTULUI (")}{solvedCount}/5)</>
                          : !allSolved || clueQuery.isFetching ? t("VERIFICĂ STAREA LACĂTULUI") : t("Reîncearcă")}
                      </>
                    )}
                    <span aria-hidden="true" className="w-7 h-7 shrink-0 rounded-full bg-black/10 dark:bg-white/15 flex items-center justify-center text-xs group-hover:translate-x-1 group-hover:-translate-y-0.5 transition-transform">
                      →
                    </span>
                  </Button>
                )}

                <div className="flex items-center gap-1.5 px-2 py-1 text-xs text-purple-300/75">
                  <Clock aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
                  <time dateTime={weeklyData.nextResetAt}>{t("Jocuri noi {0}, ora {1}", [resetDay, resetTime])}</time>
                </div>
                {isPreview && <button
                  type="button"
                  onClick={() => setIsResetDialogOpen(true)}
                  disabled={isResetting || savingCount > 0}
                  className="text-xs text-purple-400/70 hover:text-amber-300 flex items-center gap-1 transition-colors px-2 py-1"
                  title={t("Resetează puzzle-urile la 0/5")}
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isResetting ? "animate-spin" : ""}`} />
                  {t("Resetează (0/5)")}
                </button>}
              </div>
            </div>

            {/* Mini-Games Status Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 mt-6 pt-5 border-t border-purple-800/40">
              {gamesConfig.map((g) => {
                const isSolved = solvedGames[g.type];
                return (
                  <button
                    type="button"
                    key={g.id}
                    aria-pressed={activeGameTab === g.id}
                    onClick={() => selectGame(g.id)}
                    className={`p-2.5 rounded-xl border text-center cursor-pointer transition-all ${
                      isSolved
                        ? "bg-emerald-950/40 border-emerald-500/50 text-emerald-300 shadow-[0_0_15px_rgba(52,211,153,0.15)]"
                        : "bg-purple-950/40 border-purple-800/60 text-purple-300/70 hover:border-purple-600"
                    }`}
                  >
                    <div className="text-[10px] font-bold uppercase break-words">{g.name}</div>
                    <div className="text-[11px] font-semibold mt-1 flex items-center justify-center gap-1">
                      {isSolved ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />  {t("Rezolvat")} </span>
                      ) : (
                        <span className="text-amber-400/70 flex items-center gap-1">
                          <Lock className="w-3 h-3" />  {t("Nerezolvat")} </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

          </div>
        </div>

        {/* Double-Bezel Interactive Game Arena Shell */}
        <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-purple-900/20 to-purple-950/10 ring-1 ring-purple-500/30 shadow-2xl">
          <div className="p-3 sm:p-10 rounded-[calc(2.5rem-0.5rem)] bg-[#0d041a] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]">
            {progressError && <p role="alert" className="mb-4 text-center text-sm text-amber-200">{t("Nu am putut încărca progresul echipei.")} <button className="underline" onClick={() => void fetchProgress()}>{t("Reîncearcă")}</button></p>}
            {isLoadingProgress ? (
              <div className="flex justify-center items-center py-20 text-purple-300">
                <span className="animate-spin mr-2 w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full" />
                 {t("Se încarcă progresul echipei...")} </div>
            ) : (
              <Tabs key={`${resetVersion}:${language}:${JSON.stringify([weeklyData.wordleWord,weeklyData.targetPuzzle,weeklyData.timelineEvents,weeklyData.connectionsGroups,weeklyData.globleTarget])}`} value={activeGameTab} onValueChange={selectGame} className="w-full">

                <TabsList className="w-full grid grid-cols-2 sm:grid-cols-5 bg-purple-950/80 border border-purple-700/50 p-1.5 rounded-2xl mb-8 h-auto gap-1 sm:gap-2 items-center justify-center">
                  {gamesConfig.map((g) => {
                    const Icon = g.icon;
                    const isSolved = solvedGames[g.type];
                    return (
                    <TabsTrigger
                      key={g.id}
                      value={g.id}
                      onPointerEnter={() => { if (g.id === "globle") void import("./games/GlobleGame").catch(() => {}); }}
                      className="w-full last:col-span-2 sm:last:col-span-1 data-[state=active]:bg-amber-400 data-[state=active]:text-purple-950 font-heading text-xs sm:text-sm md:text-base tracking-wider flex items-center justify-center gap-1.5 sm:gap-2 py-2.5 sm:py-3 px-1.5 sm:px-3 rounded-xl transition-all h-full min-w-0"
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate text-center">{g.name.split(". ")[1]}</span>
                      {isSolved && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />}
                    </TabsTrigger>
                  );
                })}
              </TabsList>

              {/* TAB 1: WORDLE */}
              <TabsContent value="wordle" forceMount className="data-[state=inactive]:hidden">
                {!nearGames ? <div className="min-h-[640px]" /> : visitedGames.has("wordle") && (
                <Suspense fallback={<GameLoading />}>
                <WordleGame
                  isActive={activeGameTab === "wordle"}
                  weeklyData={weeklyData}
                  key={String(solvedGames["WORDLE"])}
                  onStart={() => start("WORDLE")}
                  onSolve={(data) => handleGameSolved("WORDLE", data)}
                  isAlreadySolved={solvedGames["WORDLE"]}
                />
                </Suspense>
                )}
              </TabsContent>

              {/* TAB 2: TARGET */}
              <TabsContent value="target" forceMount className="data-[state=inactive]:hidden">
                {visitedGames.has("target") && (
                <Suspense fallback={<GameLoading />}>
                <TargetGame
                  weeklyData={weeklyData}
                  key={String(solvedGames["TARGET"])}
                  onStart={() => start("TARGET")}
                  onSolve={(data) => handleGameSolved("TARGET", data)}
                  isAlreadySolved={solvedGames["TARGET"]}
                />
                </Suspense>
                )}
              </TabsContent>


              {/* TAB 4: TIMELINE */}
              <TabsContent value="timeline" forceMount className="data-[state=inactive]:hidden">
                {visitedGames.has("timeline") && (
                <Suspense fallback={<GameLoading />}>
                <TimelineGame
                  weeklyData={weeklyData}
                  key={String(solvedGames["TIMELINE"])}
                  onStart={() => start("TIMELINE")}
                  onSolve={(data) => handleGameSolved("TIMELINE", data)}
                  isAlreadySolved={solvedGames["TIMELINE"]}
                />
                </Suspense>
                )}
              </TabsContent>

              {/* TAB 5: CONNECTIONS */}
              <TabsContent value="connections" forceMount className="data-[state=inactive]:hidden">
                {visitedGames.has("connections") && (
                <Suspense fallback={<GameLoading />}>
                <ConnectionsGame
                  weeklyData={weeklyData}
                  key={String(solvedGames["CONNECTIONS"])}
                  onStart={() => start("CONNECTIONS")}
                  onSolve={(data) => handleGameSolved("CONNECTIONS", data)}
                  isAlreadySolved={solvedGames["CONNECTIONS"]}
                />
                </Suspense>
                )}
              </TabsContent>

              {/* TAB 6: GLOBLE MAP */}
              <TabsContent value="globle" forceMount className="data-[state=inactive]:hidden">
                {visitedGames.has("globle") && (
                <Suspense fallback={<GameLoading />}>
                <GlobleGame
                  isActive={activeGameTab === "globle"}
                  weeklyData={weeklyData}
                  key={String(solvedGames["GLOBLE"])}
                  onStart={() => start("GLOBLE")}
                  onSolve={(data) => handleGameSolved("GLOBLE", data)}
                  isAlreadySolved={solvedGames["GLOBLE"]}
                />
                </Suspense>
                )}
              </TabsContent>

            </Tabs>
            )}
          </div>
        </div>

      </div>

      {/* Secret Clue Card Modal (Strictly gated) */}
      {!isPreview && weeklyData.hasEvent && <SecretClueModal
        isOpen={isClueModalOpen && (solvedCount < 5 || unlocked)}
        onClose={() => setIsClueModalOpen(false)}
        secretClue={unlocked ? clueQuery.data.clue : ""}
        seasonNumber={edition?.seasonNumber ?? 0}
        editionNumber={edition?.editionNumber ?? 0}
        solvedCount={solvedCount}
        totalGames={5}
        isUnlocked={unlocked}
      />}

      {/* Reset Confirmation Dialog */}
      <AlertDialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <AlertDialogContent className="sm:max-w-[440px] bg-[#0c0317] border-2 border-amber-400/50 text-foreground p-6 sm:p-7 rounded-[2rem] shadow-[0_0_50px_rgba(246,184,40,0.25)]">
          <AlertDialogHeader className="text-center sm:text-center flex flex-col items-center">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center text-amber-400 mb-3 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
              <AlertTriangle className="w-6 h-6 text-amber-400" />
            </div>
            <AlertDialogTitle className="text-xl sm:text-2xl font-heading tracking-wide text-gold-gradient text-center">
               {t("Ești sigur că vrei să resetezi?")} </AlertDialogTitle>
            <AlertDialogDescription className="text-purple-200/80 text-center text-sm leading-relaxed mt-2 font-light">
               {t("Întregul progres va fi pierdut, iar toate cele 5 puzzle-uri vor fi readuse la starea inițială.")} </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-5 sm:space-x-3 flex flex-col sm:flex-row gap-2 sm:gap-0 justify-center">
            <AlertDialogCancel className="rounded-xl border border-purple-600/40 bg-purple-950/60 hover:bg-purple-900/60 text-purple-200 hover:text-white px-5 py-2.5 transition-all text-sm">
               {t("Anulează")} </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setIsResetDialogOpen(false);
                handleResetProgress();
              }}
              className="rounded-xl bg-gradient-to-r from-red-600 to-amber-600 hover:from-red-500 hover:to-amber-500 text-white font-medium px-5 py-2.5 shadow-[0_0_20px_rgba(239,68,68,0.35)] transition-all text-sm border border-amber-400/40"
            >
               {t("Da, resetează")} </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function GameLoading() {
  return <p role="status" className="p-8 text-center text-purple-200">{t("Se încarcă…")}</p>;
}
