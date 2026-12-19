import { useQuery } from "@tanstack/react-query";
import SiteLogo from "./SiteLogo";
import { defaultWebsite, renderCopy, type Website } from "@shared/website";
import { t, locale, useLanguage } from "@/lib/i18n";
import { useState, useEffect } from "react";
import { type ScheduleEdition, getEditionDateTime, MOVED_NATIONAL_DAY_EDITION_ID, type ActiveEditionState } from "@shared/schedule";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Calendar, Clock, MapPin, Users, Flame, ChevronRight, CalendarDays, ArrowRight } from "lucide-react";

interface HeroSectionProps {
  website: Website;
  scheduleState: ActiveEditionState;
  onRegisterClick: () => void;
  registeredCount: number;
  maxTeams: number;
}

export default function HeroSection({ website, scheduleState, onRegisterClick, registeredCount, maxTeams }: HeroSectionProps) {
  const language = useLanguage();
  const { venue } = website;
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [selectedSeasonTab, setSelectedSeasonTab] = useState(scheduleState.seasonNumber);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const ended = +scheduleState.eventDate + 4 * 3600000 <= now;
  const remaining = Math.max(0, Math.floor((+scheduleState.eventDate - now) / 1000));
  const daysRemaining = Math.floor(remaining / 86400);
  const hoursRemaining = Math.floor(remaining / 3600) % 24;
  const minutesRemaining = Math.floor(remaining / 60) % 60;
  const secondsRemaining = remaining % 60;
  const calendar = useQuery<{ seasons: { number: number; name: string }[]; editions: ScheduleEdition[] }>({
    queryKey: ["calendar"], enabled: isCalendarOpen, staleTime: 0,
    queryFn: async () => {
      const response = await fetch("/api/schedule/all?seasons=1");
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (Array.isArray(data)) {
        const seasons = Array.from(new Map(data.map(ed => [ed.seasonNumber, { number: ed.seasonNumber, name: ed.seasonName }])).values());
        return { seasons, editions: data };
      }
      return data;
    },
  });
  const {
    currentEdition,
    formattedTime,
    seasonNumber,
    editionNumber,
    theme,
    isHappeningNow,
    isHappeningToday,
  } = scheduleState;
  const showNationalDayBanner = website.logo === defaultWebsite.logo && currentEdition.id === MOVED_NATIONAL_DAY_EDITION_ID && !currentEdition.instant;

  const timeUnits = [
    { label: "ZILE", value: daysRemaining.toString().padStart(2, "0"), color: "text-amber-400" },
    { label: "ORE", value: hoursRemaining.toString().padStart(2, "0"), color: "text-amber-300" },
    { label: "MINUTE", value: minutesRemaining.toString().padStart(2, "0"), color: "text-purple-300" },
    { label: "SECUNDE", value: secondsRemaining.toString().padStart(2, "0"), color: "text-purple-400" },
  ];

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const toRoman = (n: number) => (["", "I", "II", "III", "IV", "V"][n] ?? String(n));

  const editionDescription = (() => {
    if (editionNumber === 1)  return t("Marea deschidere a sezonului {0}", [seasonNumber]);
    if (editionNumber === scheduleState.totalEditions) return t("Marea finală a sezonului {0}", [seasonNumber]);
    return t("Sezonul {0} continuă", [seasonNumber]);
  })();

  const fullSchedule = calendar.data?.editions ?? [];
  const seasons = new Map<number, ScheduleEdition[]>();
  for (const season of calendar.data?.seasons ?? []) seasons.set(season.number, []);
  if (isCalendarOpen) for (const ed of fullSchedule) {
    const group = seasons.get(ed.seasonNumber) ?? [];
    group.push(ed);
    seasons.set(ed.seasonNumber, group);
  }

  return (
    <section className="relative overflow-hidden pt-28 sm:pt-36 pb-20 px-4 sm:px-6 lg:px-8 min-h-[92dvh] flex flex-col justify-center">

      {/* Background Volumetric Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-purple-600/15 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[450px] h-[450px] bg-amber-500/10 rounded-full blur-[130px] pointer-events-none" />

      <div className="w-full min-w-0 max-w-5xl mx-auto flex flex-col items-center text-center relative z-10">

        {/* Micro-Pill Eyebrow */}
        <div className="inline-flex max-w-full min-w-0 items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-950/80 border border-amber-400/40 shadow-[0_0_20px_rgba(246,184,40,0.2)] mb-6 backdrop-blur-md">
          <span className="flex h-2 w-2 shrink-0 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
          </span>
          <span className="min-w-0 break-words text-[10px] sm:text-xs font-semibold tracking-wider text-amber-300">
            S{seasonNumber}E{editionNumber}  {t("· QUIZ SĂPTĂMÂNAL LA {0}", [venue.short.toUpperCase()])} </span>
          <button
            onClick={() => setIsCalendarOpen(true)}
            className="shrink-0 text-[11px] text-purple-300 hover:text-white underline ml-1 flex items-center gap-0.5"
          >
             {t("Calendar")} <ChevronRight className="w-3 h-3" />
          </button>
        </div>

        {/* Hero Logo Emblem / Temporary National Day Banner */}
        <div className={`relative group my-2 ${showNationalDayBanner ? "w-full max-w-[340px] sm:max-w-[540px] md:max-w-[660px] lg:max-w-[740px]" : ""}`}>
          <div className={`absolute -inset-6 bg-gradient-to-r from-purple-600/30 via-amber-500/25 to-purple-600/30 ${showNationalDayBanner ? "rounded-3xl" : "rounded-full"} blur-2xl opacity-75 group-hover:opacity-100 transition duration-700 animate-lightning`} />
          {showNationalDayBanner ? (
            <img
              src="/Banner.png"
              width={1536}
              height={1024}
              fetchPriority="high"
              alt="Transilvania Trivia — Miercuri, 2 Decembrie, ora 20:00"
              className="relative w-full h-auto object-contain drop-shadow-[0_20px_40px_rgba(0,0,0,0.9)] filter hover:scale-102 transition-transform duration-500"
            />
          ) : (
            <SiteLogo
              src={website.logo}
              width={880}
              height={880}
              fetchPriority="high"
              className="relative w-[282px] sm:w-[352px] md:w-[422px] lg:w-[440px] h-auto object-contain drop-shadow-[0_20px_40px_rgba(0,0,0,0.9)] filter hover:scale-102 transition-transform duration-500"
            />
          )}
        </div>

        {/* Master Headline */}
        <h1 className="w-full break-words text-3xl sm:text-5xl md:text-6xl font-heading tracking-widest text-gold-gradient mt-6 mb-4 drop-shadow-lg max-w-4xl leading-snug pt-2 pb-2">
           {renderCopy(website.title, venue, language)} </h1>

        {/* Value Proposition */}
        <p className="w-full break-words text-base sm:text-lg md:text-xl text-purple-200/90 max-w-2xl font-light mb-10 leading-relaxed">
           {renderCopy(website.subtitle, venue, language).split(/(\*\*.+?\*\*)/g).map((part, i) =>
             i % 2 ? <strong key={i} className="text-purple-300 font-semibold">{part.slice(2, -2)}</strong> : part)}
        </p>

        {/* Double-Bezel Countdown Machine */}
        <div className="w-full max-w-2xl mb-10">
          <div className="p-2 rounded-[2rem] bg-gradient-to-b from-amber-500/15 via-purple-900/10 to-amber-500/5 ring-1 ring-amber-400/30 shadow-[0_15px_40px_rgba(0,0,0,0.8)]">
            <div className="p-4 sm:p-6 rounded-[calc(2rem-0.5rem)] bg-[#0d041a] shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]">

              <div className="text-[11px] uppercase tracking-[0.2em] text-purple-300 font-bold mb-4 flex items-center justify-center gap-2">
                <Clock className="w-4 h-4 text-amber-400" />
                {ended ? t("Următoarea ediție nu a fost încă programată.") : isHappeningNow ? (
                  <span className="min-w-0 break-words text-emerald-400 animate-pulse font-bold">{t("EDIȚIA ARE LOC CHIAR ACUM LA {0}!", [venue.short.toUpperCase()])}</span>
                ) : isHappeningToday ? (
                  <span className="text-amber-400 font-bold">{t("EDIȚIA ARE LOC ASTĂZI LA ORA {0}!", [formattedTime])}</span>
                ) : (
                  <span>{t("TIMP RĂMAS PÂNĂ LA URMĂTOAREA EDIȚIE")}</span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-2 sm:gap-4">
                {timeUnits.map((unit) => (
                  <div
                    key={t(unit.label)}
                    className="min-w-0 p-2 sm:p-4 rounded-xl bg-purple-950/40 border border-purple-800/60 flex flex-col items-center justify-center shadow-inner"
                  >
                    <div className={`font-heading text-3xl sm:text-5xl md:text-6xl ${unit.color} tracking-tight drop-shadow`}>
                      {unit.value}
                    </div>
                    <div className="text-[9px] sm:text-xs font-semibold text-purple-300/80 tracking-wide sm:tracking-widest mt-1 font-sans">
                      {t(unit.label)}
                    </div>
                  </div>
                ))}
              </div>

            </div>
          </div>
        </div>

        {/* Double-Bezel Event Metadata Shell */}
        <div className="w-full max-w-3xl p-2 rounded-[2rem] bg-purple-950/20 ring-1 ring-purple-500/30 shadow-2xl mb-10 text-left">
          <div className="p-6 rounded-[calc(2rem-0.5rem)] bg-[#0e041d] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]">

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-purple-800/40">

              {/* Detail 1 */}
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center flex-shrink-0">
                  <Calendar className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <div className="text-[10px] text-purple-300/70 font-bold uppercase tracking-wider">{t("Când & La ce oră")}</div>
                  <div className="text-sm font-bold text-white mt-0.5">{scheduleState.eventDate.toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
                  <div className="text-xs text-amber-300 font-medium">{formattedTime}</div>
                </div>
              </div>

              {/* Detail 2 */}
              <div className="flex items-start gap-3.5 pt-4 md:pt-0 md:pl-5">
                <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-5 h-5 text-purple-400" />
                </div>
                <div className="min-w-0 break-words">
                  <div className="text-[10px] text-purple-300/70 font-bold uppercase tracking-wider">{t("Locație")}</div>
                  <div className="text-sm font-bold text-white mt-0.5">{venue.name}</div>
                  <div className="text-xs text-purple-300/80">{venue.address}</div>
                </div>
              </div>

              {/* Detail 3 */}
              <div className="flex items-start gap-3.5 pt-4 md:pt-0 md:pl-5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center flex-shrink-0">
                  <Users className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="text-[10px] text-purple-300/70 font-bold uppercase tracking-wider">{t("Taxă & Locuri")}</div>
                  <div className="text-sm font-bold text-emerald-300 mt-0.5">{t("10 lei / persoană")}</div>
                  <div className="text-xs text-purple-300/80">
                    <strong className="text-amber-400">{registeredCount}</strong> / {maxTeams}  {t("echipe înscrise")} </div>
                </div>
              </div>

            </div>

            {/* Theme Strip */}
            {theme && (
              <div className="mt-5 pt-4 border-t border-purple-800/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-purple-950/50 px-4 py-3 rounded-xl overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <Flame className="w-4 h-4 text-amber-400 flex-shrink-0" />
                  <span className="text-sm text-purple-300 font-bold uppercase">{seasonNumber > 2 ? currentEdition.seasonName : t("Sezonul") + " " + toRoman(seasonNumber)}:</span>
                  <span className="text-sm sm:text-base font-bold text-amber-300">{t("Ediția")} {editionNumber}</span>
                  <span className="text-sm sm:text-base font-bold text-white/60">· Transilvania Trivia</span>
                </div>
                <Badge className="bg-purple-900/60 border-purple-600/40 text-purple-200 text-xs flex-shrink-0 px-3 py-1 text-center">
                  {editionDescription}
                </Badge>
              </div>
            )}

          </div>
        </div>

        {/* Button-in-Button CTA Architecture */}
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full justify-center">
          {+scheduleState.eventDate > now && <Button
            onClick={onRegisterClick}
            className="gold-btn h-auto min-h-14 whitespace-normal rounded-full px-6 sm:px-8 py-5 sm:py-7 text-base sm:text-lg font-heading tracking-widest shadow-[0_0_35px_rgba(246,184,40,0.4)] group flex items-center gap-3 w-full sm:w-auto justify-center"
          >
            <span>{t("ÎNSCRIE-ȚI ECHIPA ACUM")}</span>
            <span className="w-8 h-8 shrink-0 rounded-full bg-black/15 dark:bg-white/20 flex items-center justify-center group-hover:translate-x-1 group-hover:-translate-y-0.5 transition-transform">
              <ArrowRight className="w-4 h-4 text-purple-950" />
            </span>
          </Button>}

          <Button
            onClick={() => setIsCalendarOpen(true)}
            variant="outline"
            className="h-auto min-h-14 whitespace-normal rounded-full px-4 sm:px-6 py-5 sm:py-7 text-sm font-heading tracking-wider border-purple-500/40 hover:bg-purple-900/30 text-purple-200 w-full sm:w-auto"
          >
            <CalendarDays className="w-4 h-4 text-amber-400 mr-2" />
             {t("CALENDARUL SEZOANELOR")} </Button>
        </div>
      </div>
      <Dialog open={isCalendarOpen} onOpenChange={setIsCalendarOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-[#0d0319] border-2 border-amber-400/40 text-foreground p-6 sm:p-8 rounded-[2.5rem]">
          <DialogHeader className="text-center pb-2">
            <DialogTitle className="text-2xl sm:text-3xl font-heading tracking-widest text-gold-gradient">{t("CALENDARUL SEZOANELOR")} </DialogTitle>
            <DialogDescription className="text-purple-300">{t("Orele sunt afișate în ora României.")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-center gap-3 my-4">
            {calendar.isLoading && t("Se încarcă…")}
            {calendar.isError && <button onClick={() => calendar.refetch()}>{t("Reîncearcă")}</button>}
            {Array.from(seasons, ([number, list]) => <button key={number} onClick={() => setSelectedSeasonTab(number)}
              className={`max-w-full break-words px-5 py-2.5 rounded-full font-heading text-sm tracking-wider ${selectedSeasonTab === number ? "gold-btn" : "bg-purple-950 border border-purple-700 text-purple-300"}`}>
              {number <= 2 ? t("Sezonul") + " " + number + ": " + list.length + " " + t("ediții") : calendar.data?.seasons.find(item => item.number === number)?.name}
            </button>)}
          </div>

          {/* Editions Grid */}
          <div className="space-y-2.5 mt-4">
            {seasons.get(selectedSeasonTab)?.length === 0 && <p className="text-center text-purple-200">{t("Nicio ediție programată încă.")}</p>}
            {(seasons.get(selectedSeasonTab) ?? []).map((ed) => {
              const isCurrent = ed.editionNumber === editionNumber && ed.seasonNumber === seasonNumber;
              const eventDate = getEditionDateTime(ed);
              const dateLabel = eventDate.toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long" });
              return (
                <div
                  key={ed.id}
                  aria-current={isCurrent ? "date" : undefined}
                  className={`min-h-20 px-3.5 py-3 rounded-2xl border transition-colors grid grid-cols-[2rem_minmax(0,1fr)_auto] sm:grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-3 ${
                    isCurrent
                      ? "bg-amber-500/15 border-amber-400 shadow-[0_0_25px_rgba(246,184,40,0.25)]"
                      : "bg-purple-950/30 border-purple-800/40 hover:border-purple-600/50"
                  }`}
                >
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center font-heading text-lg font-bold text-purple-950 bg-[linear-gradient(135deg,#fce588_0%,#f6b828_40%,#d48b11_80%,#fbd46d_100%)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)]">
                    #{ed.editionNumber}
                  </div>
                  <time dateTime={eventDate.toISOString()} className={`min-w-0 break-words font-heading text-2xl sm:text-3xl leading-tight tracking-wide ${isCurrent ? "text-amber-300" : "text-white"}`}>
                    {dateLabel.charAt(0).toLocaleUpperCase(locale()) + dateLabel.slice(1)}
                  </time>
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-2">
                    <span className="text-xs text-purple-300/80 font-mono">{eventDate.toLocaleDateString("en-GB", { year: "numeric", timeZone: "Europe/Bucharest" })} · <span>{eventDate.toLocaleTimeString("en-GB", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit" })}</span></span>
                    <Badge variant="outline" className="whitespace-nowrap border-purple-600/40 text-purple-300 text-[10px] sm:text-[11px]">
                      Max {ed.maxTeams} {t("Echipe")}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
