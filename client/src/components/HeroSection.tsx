import { ChristmasLink } from "@/components/ChristmasLink";
import { useQuery } from "@tanstack/react-query";
import SiteLogo from "./SiteLogo";
import { defaultWebsite, renderCopy, venueMapUrl, type Website } from "@shared/website";
import { t, locale, useLanguage } from "@/lib/i18n";
import { useState } from "react";
import { useNow } from "@/hooks/use-now";
import { teamSize, weeklyFeePerPerson } from "@shared/booking";
import { type ScheduleEdition, getEditionDateTime, MOVED_NATIONAL_DAY_EDITION_ID, type ActiveEditionState } from "@shared/schedule";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Calendar, MapPin, Users, CalendarDays, ArrowRight } from "lucide-react";

interface HeroSectionProps {
  campaignOpen: boolean;
  website: Website;
  scheduleState: ActiveEditionState;
  onRegisterClick: () => void;
  waitlistOnly: boolean;
  registeredCount: number;
  maxTeams: number;
}

export default function HeroSection({ campaignOpen, website, scheduleState, onRegisterClick, waitlistOnly, registeredCount, maxTeams }: HeroSectionProps) {
  const language = useLanguage();
  const { venue } = website;
  const mapUrl = venueMapUrl(venue);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [selectedSeasonTab, setSelectedSeasonTab] = useState(scheduleState.seasonNumber);
  const now = useNow();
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
  } = scheduleState;
  const showNationalDayBanner = website.logo === defaultWebsite.logo && currentEdition.id === MOVED_NATIONAL_DAY_EDITION_ID && !currentEdition.instant;

  const fullSchedule = calendar.data?.editions ?? [];
  const seasons = new Map<number, ScheduleEdition[]>();
  for (const season of calendar.data?.seasons ?? []) seasons.set(season.number, []);
  if (isCalendarOpen) for (const ed of fullSchedule) {
    const group = seasons.get(ed.seasonNumber) ?? [];
    group.push(ed);
    seasons.set(ed.seasonNumber, group);
  }

  return (
    <section className="relative overflow-hidden hero-layout px-4 sm:px-6 lg:px-8">

      {/* Background Volumetric Glows */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] bg-purple-600/15 rounded-full blur-[150px] pointer-events-none" />
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[450px] h-[450px] bg-amber-500/10 rounded-full blur-[130px] pointer-events-none" />

      <div className={`w-full min-w-0 max-w-5xl mx-auto flex flex-col items-center text-center relative z-10 ${
        campaignOpen ? "max-sm:[&_.hero-actions]:contents max-sm:[&_.hero-details]:order-1 max-sm:[&_.hero-details]:mt-4 max-sm:[&_.hero-actions_button:last-child]:order-2" : ""
      }`}>

        {/* Hero Logo Emblem / Temporary National Day Banner */}
        <div className={`relative group ${showNationalDayBanner ? "w-full max-w-[340px] sm:max-w-[540px] md:max-w-[660px] lg:max-w-[740px]" : ""}`}>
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
              className={`relative w-[282px] ${campaignOpen ? "max-sm:!w-[232px] lg:!w-[clamp(280px,38svh,440px)]" : ""} sm:w-[352px] md:w-[422px] lg:w-[440px] h-auto object-contain drop-shadow-[0_20px_40px_rgba(0,0,0,0.9)] filter hover:scale-102 transition-transform duration-500`}
            />
          )}
        </div>

        <ChristmasLink open={campaignOpen} />
        {/* Master Headline */}
        <h1 className="w-full break-words text-3xl sm:text-5xl md:text-6xl sm:leading-[1.2] md:leading-[1.2] font-heading tracking-widest text-gold-gradient mt-2 mb-4 md:mt-3 md:mb-5 drop-shadow-lg max-w-4xl max-[379px]:text-[26px] max-[379px]:tracking-wider">
           {renderCopy(website.title, venue, language)} </h1>

        {/* Double-Bezel Event Metadata Shell */}
        <div className="w-full hero-details max-w-5xl p-2 rounded-[2rem] bg-purple-950/20 ring-1 ring-purple-500/30 shadow-2xl mb-5 md:mb-6 text-left">
          <div className="p-4 max-[379px]:px-3 md:p-6 rounded-[calc(2rem-0.5rem)] bg-[#0e041d] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]">

            <div className="grid grid-cols-1 md:grid-cols-[1fr_1.15fr_1.35fr] gap-3 md:gap-4 divide-y md:divide-y-0 md:divide-x divide-purple-800/40">

              {/* Detail 1 */}
              <div className="flex items-start gap-3.5 max-[379px]:gap-2">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center flex-shrink-0">
                  <Calendar className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <div className="text-[10px] text-purple-300/70 font-bold uppercase tracking-wider">{t("DATĂ & ORĂ")}</div>
                  <div className="text-sm text-balance font-bold text-white mt-0.5">{scheduleState.eventDate.toLocaleDateString(locale(), { timeZone: "Europe/Bucharest", weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
                  <div className="text-xs text-amber-300 font-medium">{formattedTime}</div>
                </div>
              </div>

              {/* Detail 2 */}
              <div className="flex items-start gap-3.5 max-[379px]:gap-2 pt-3 md:pt-0 md:pl-4">
                <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-400/30 flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-5 h-5 text-purple-400" />
                </div>
                <div className="min-w-0 break-words">
                  <div className="text-[10px] text-purple-300/70 font-bold uppercase tracking-wider">{t("Locație")}</div>
                  <div className="text-sm font-bold text-white mt-0.5">{venue.name}</div>
                  <div className="text-xs text-balance text-purple-300/80">
                    {mapUrl ? <a href={mapUrl} target="_blank" rel="noopener noreferrer"
                      aria-label={venue.address + " · " + t("Deschide în Google Maps")}
                      className="rounded-sm underline decoration-purple-400/50 underline-offset-2 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-300">{venue.address}</a> : venue.address}
                  </div>
                </div>
              </div>

              {/* Detail 3 */}
              <div className="flex items-start gap-3.5 max-[379px]:gap-2 pt-3 md:pt-0 md:pl-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center flex-shrink-0">
                  <Users className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="text-[10px] text-purple-300/70 font-bold uppercase tracking-wider">{t("Taxă & Locuri")}</div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 overflow-hidden text-sm max-[379px]:text-[13px] font-bold text-emerald-300">
                    <span className="whitespace-nowrap">{t("{0}–{1} jucători/echipă", [teamSize.min, teamSize.max])}</span>{" "}
                    <span className="relative whitespace-nowrap">
                      <span className="absolute -left-3 w-3 text-center">· </span>
                      {t("{0} lei/persoană", [weeklyFeePerPerson])}
                    </span>
                  </div>
                  <div className="text-xs text-purple-300/80">
                    <strong className="text-amber-400">{registeredCount}</strong> / {maxTeams}  {t("echipe înscrise")} </div>
                </div>
              </div>

            </div>
          </div>
        </div>

        {/* Button-in-Button CTA Architecture */}
        <div className="hero-actions flex flex-col sm:flex-row items-center gap-4 w-full justify-center">
          {+scheduleState.eventDate > now && <Button
            onClick={onRegisterClick}
            className="gold-btn h-auto min-h-14 whitespace-normal rounded-full px-6 sm:px-8 py-5 sm:py-7 text-base sm:text-lg font-heading tracking-widest shadow-[0_0_35px_rgba(246,184,40,0.4)] group flex items-center gap-3 w-full sm:w-auto justify-center"
          >
            <span>{waitlistOnly ? t("INTRĂ PE LISTA DE AȘTEPTARE") : t("ÎNSCRIE-ȚI ECHIPA ACUM")}</span>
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
