import { logoUrl } from "@shared/logos";
import { lazy, Suspense } from "react";
import LeaderboardSection from "@/components/LeaderboardSection";
import { defaultWebsite, displayVenue, renderCopy, smallLogo, type Website } from "@shared/website";
import { t, locale, useLanguage } from "@/lib/i18n";
import { useState, useEffect, useRef, useCallback } from "react";
import { useAuth } from "@/lib/auth-context";
import type { WaitingTeam } from "@shared/booking";
import type { ActiveEditionState } from "@shared/schedule";
import Navbar from "@/components/Navbar";
import SiteLogo from "@/components/SiteLogo";
import EditionCountdown from "@/components/EditionCountdown";
import HeroSection from "@/components/HeroSection";
import LiveRegistrationSection from "@/components/LiveRegistrationSection";
import RegisteredTeamsGrid, { type RegisteredTeamItem } from "@/components/RegisteredTeamsGrid";
import MiniGamesHub from "@/components/MiniGamesHub";
const RulebookSection = lazy(() => import("@/components/RulebookSection"));
const PrizesSection = lazy(() => import("@/components/PrizesSection"));
import FooterSection from "@/components/FooterSection";

type ScheduleResponse = Omit<ActiveEditionState, "eventDate"> & {
  noUpcoming?: boolean;
  logoRefresh?: number;
  eventDate: string;
  website?: Website;
  teams: RegisteredTeamItem[];
  waitingTeams: WaitingTeam[];
  isFull: boolean;
  canReleaseMore: boolean;
};
declare global { interface Window { scheduleStarted?: number; initialSchedule?: Promise<ScheduleResponse | null> } }

// Ordered list of section IDs matching the navbar links
const SECTION_IDS = ["hero", "registration", "games", "leaderboard", "prizes", "rulebook"];

export default function Home() {
  const { isLoading: isAuthLoading } = useAuth();
  const [activeSection, setActiveSection] = useState("hero");
  const [scheduleState, setScheduleState] = useState<(ActiveEditionState & { website?: Website; canReleaseMore?: boolean }) | null>(null);
  const [inactiveSite, setInactiveSite] = useState<Website>();
  const website = scheduleState?.website ?? inactiveSite ?? defaultWebsite;
  const noEvent = t("Nu sunt programate ediții noi.");
  const language = useLanguage();
  useEffect(() => {
    document.title = "Transilvania Trivia — " + (scheduleState ? renderCopy(website.title, website.venue, language) : t("QUIZ SĂPTĂMÂNAL"));
  }, [website, language, scheduleState]);
  const [isWaitlistOnly, setIsWaitlistOnly] = useState(false);
  const [waitingTeams, setWaitingTeams] = useState<WaitingTeam[]>([]);
  const [registeredTeams, setRegisteredTeams] = useState<RegisteredTeamItem[]>([]);
  const [isLoadingTeams, setIsLoadingTeams] = useState(true);
  const [teamsError, setTeamsError] = useState(false);
  const visibleLogo = scheduleState || inactiveSite ? smallLogo(website.logo) : teamsError ? logoUrl("Logo") : undefined;
  const logoTimer = useRef<number>();
  const registrationsRequest = useRef<AbortController | null>(null);
  // Suppress the observer briefly after a nav click so scroll animation doesn't fight it
  const isNavigatingRef = useRef(false);

  // Email links can open the app directly at a section before React has mounted it.
  useEffect(() => {
    if (isAuthLoading) return;
    const navigateToHash = () => {
      const sectionId = window.location.hash.slice(1);
      if (!SECTION_IDS.includes(sectionId)) return;
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "instant", block: "start" });
      setActiveSection(sectionId);
    };
    const frame = requestAnimationFrame(navigateToHash);
    window.addEventListener("hashchange", navigateToHash);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", navigateToHash);
    };
  }, [isAuthLoading, scheduleState?.currentEdition.id]);

  // Fetch active registered teams for the upcoming edition
  const fetchRegistrations = useCallback(async () => {
    registrationsRequest.current?.abort();
    const controller = new AbortController();
    registrationsRequest.current = controller;
    setIsLoadingTeams(true);
    try {
      const initial = window.initialSchedule;
      const started = (initial && window.scheduleStarted) || performance.now();
      delete window.initialSchedule;
      let state = initial ? await initial : null;
      if (!state?.currentEdition && !state?.noUpcoming) {
        // Give a transient cold-start failure one more chance before showing Retry.
        if (initial) await new Promise(resolve => setTimeout(resolve, 500));
        if (controller.signal.aborted) return;
        const signal = AbortSignal.any?.([controller.signal, AbortSignal.timeout(12000)]) ?? controller.signal;
        const response = await fetch("/api/schedule/current", { signal });
        if (response.ok) state = await response.json();
      }
      if (controller.signal.aborted) return;
      window.clearTimeout(logoTimer.current);
      if (state?.logoRefresh !== undefined && state.logoRefresh <= 61000) {
        const delay = state.logoRefresh - (performance.now() - started);
        logoTimer.current = window.setTimeout(fetchRegistrations, Math.max(50, delay));
        if (delay <= 0) return;
      }
      if (state?.noUpcoming) {
        setInactiveSite(state.website ?? defaultWebsite);
        setScheduleState(null);
        setTeamsError(false);
        return;
      }
      setInactiveSite(undefined);
      if (!state?.currentEdition) throw new Error("Registration data unavailable");
      if (controller.signal.aborted) return;
      setIsWaitlistOnly(state.isFull);
      const site = state.website ?? defaultWebsite;
      setScheduleState({ ...state, website: { ...site, venue: displayVenue(site.venue) }, eventDate: new Date(state.eventDate) });
      setRegisteredTeams(state.teams || []);
      setWaitingTeams(state.waitingTeams ?? []);
      setTeamsError(false);
    } catch {
      if (!controller.signal.aborted) setTeamsError(true);
    } finally {
      if (!controller.signal.aborted) setIsLoadingTeams(false);
    }
  }, []);

  useEffect(() => {
    fetchRegistrations();
    const timer = setInterval(fetchRegistrations, 60000);
    const resume = () => { if (!document.hidden) fetchRegistrations(); };
    const restore = (e: PageTransitionEvent) => { if (e.persisted) resume(); };
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("registration-updated", fetchRegistrations);
    window.addEventListener("focus", fetchRegistrations);
    window.addEventListener("online", fetchRegistrations);
    return () => {
      clearInterval(timer);
      clearTimeout(logoTimer.current);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", resume);
      registrationsRequest.current?.abort();
      window.removeEventListener("registration-updated", fetchRegistrations);
      window.removeEventListener("focus", fetchRegistrations);
      window.removeEventListener("online", fetchRegistrations);
    };
  }, [fetchRegistrations]);

  // IntersectionObserver — highlights whichever section occupies the most viewport area
  useEffect(() => {
    const ratioMap = new Map<string, number>();

    const observer = new IntersectionObserver(
      (entries) => {
        if (isNavigatingRef.current) return;

        entries.forEach((entry) => {
          ratioMap.set(entry.target.id, entry.intersectionRatio);
        });

        let maxRatio = 0;
        let mostVisible = "";
        ratioMap.forEach((ratio, id) => {
          if (ratio > maxRatio) {
            maxRatio = ratio;
            mostVisible = id;
          }
        });

        if (mostVisible) setActiveSection(mostVisible);
      },
      {
        // Offset the top by navbar height so sections aren't counted as "visible" while under the nav
        rootMargin: "-80px 0px 0px 0px",
        threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0],
      }
    );

    SECTION_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [scheduleState?.currentEdition.id]);

  const handleNavigate = (sectionId: string) => {
    setActiveSection(sectionId);
    // Pause observer for 800 ms while smooth-scroll animates
    isNavigatingRef.current = true;
    setTimeout(() => { isNavigatingRef.current = false; }, 800);

    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    } else if (sectionId === "hero") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const navigateToRegistration = () => {
    handleNavigate("registration");
    const target = document.getElementById("registration");
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
    }
  };

  const displayDate = scheduleState?.eventDate.toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortDate = scheduleState?.eventDate.toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long" }) ?? "";
  const editionLabel = scheduleState ? displayDate + ", " + scheduleState.formattedTime : t("Se încarcă…");

  return (
    <div className="min-h-screen bg-[#07020d] text-foreground flex flex-col selection:bg-amber-400 selection:text-purple-950">

      {/* Top Navbar */}
      <Navbar
        logo={visibleLogo}
        activeSection={activeSection}
        onNavigate={handleNavigate}
        editionLabel={scheduleState ? t("Ediția #{0} • {1}", [scheduleState.editionNumber, shortDate.charAt(0).toLocaleUpperCase(locale()) + shortDate.slice(1)]) : inactiveSite ? noEvent : t("Se încarcă…")}
      />

      {/* Main Content Sections */}
      <main className="flex-1">

        {/* 1. Hero Section */}
        <div id="hero">
          {scheduleState ? <HeroSection website={website} scheduleState={scheduleState}
            onRegisterClick={navigateToRegistration}
            waitlistOnly={isWaitlistOnly}
            registeredCount={registeredTeams.length}
            maxTeams={scheduleState.currentEdition.maxTeams}
          /> : <section className="hero-layout flex flex-col items-center px-4">
            {visibleLogo ? <SiteLogo src={visibleLogo} width={144} height={144} fetchPriority="high"
              className={`aspect-square h-auto w-[282px] sm:w-[352px] md:w-[422px] lg:w-[440px] object-contain`} /> : <div className="aspect-square w-[282px] sm:w-[352px] md:w-[422px] lg:w-[440px]" />}
            <h1 className="mt-2 md:mt-3 text-center text-3xl sm:text-5xl font-heading tracking-widest text-gold-gradient">{t("QUIZ SĂPTĂMÂNAL")}</h1>
            {inactiveSite ? <p className="py-8">{noEvent}</p> : !teamsError ? <p role="status" className="py-8">{t("Se încarcă…")}</p> :
              <button onClick={fetchRegistrations} disabled={isLoadingTeams} className="py-8 text-amber-300 underline">
                {isLoadingTeams ? t("Se încarcă…") : t("Reîncearcă")}
              </button>}
          </section>}
        </div>

        {/* 2. Live Registration Section */}
        {inactiveSite ? <section id="registration" className="text-center text-amber-300">{noEvent}</section> : !scheduleState ? <section id="registration" className="min-h-[700px] py-12 md:py-16 text-center">
          {teamsError && <div role="alert"><p>{t("Lista echipelor nu a putut fi actualizată. Încearcă din nou.")}</p>
            <button onClick={fetchRegistrations} className="mt-3 underline">{t("Reîncearcă")}</button></div>}
        </section> : scheduleState.eventDate.getTime() <= Date.now() ? <section id="registration" className="py-12 md:py-16 px-4 text-center text-amber-300">{t("Înscrierile pentru această ediție s-au închis")}</section> : <LiveRegistrationSection
          key={scheduleState.currentEdition.id}
          editionId={scheduleState.currentEdition.id}
          expectedDate={scheduleState.eventDate.toISOString()}
          editionLabel={t("{0}, ora {1}", [displayDate, scheduleState.formattedTime])}
          isFull={isWaitlistOnly}
        />}

        {/* 3. Live Registered Teams Grid */}
        {scheduleState && <RegisteredTeamsGrid
          canReleaseMore={scheduleState.canReleaseMore}
          teams={registeredTeams}
          waitingTeams={waitingTeams}
          waitlistOnly={isWaitlistOnly}
          maxTeams={scheduleState.currentEdition.maxTeams}
          editionLabel={t("Ediția #{0} ({1})", [scheduleState.editionNumber, displayDate])}
          onRefresh={fetchRegistrations}
          isLoading={isLoadingTeams}
          hasError={teamsError}
        />}

        {scheduleState && <EditionCountdown scheduleState={scheduleState} venue={website.venue.short} />}

        {/* 4. Weekly Mini-Games Hub */}
        <MiniGamesHub />

        <LeaderboardSection />

        <Suspense fallback={<div id="prizes" className={inactiveSite ? "" : "min-h-[700px]"} />}>
          {scheduleState ? <PrizesSection website={website} eventDate={scheduleState.eventDate} editionLabel={editionLabel} /> : <div id="prizes" className={inactiveSite ? "" : "min-h-[700px]"} />}
        </Suspense>
        <Suspense fallback={<div id="rulebook" className="min-h-[700px]" />}>
          <RulebookSection eventDate={scheduleState?.eventDate} waitlistOnly={isWaitlistOnly} onRegisterClick={navigateToRegistration} />
        </Suspense>

      </main>

      {/* Footer */}
      <FooterSection website={scheduleState ? website : inactiveSite} />

    </div>
  );
}
