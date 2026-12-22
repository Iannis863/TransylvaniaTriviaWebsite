import { defaultWebsite, prizeGiftIcon, renderCopy, venueMapUrl, type Website } from "@shared/website";
import { t, locale, useLanguage } from "@/lib/i18n";
import { CUSTOM_EVENT_DEFAULT_PRIZES, type CustomEventPrizes } from "@shared/custom-events";
import { Badge } from "@/components/ui/badge";
import { Trophy, MapPin, Crown, Gift, ExternalLink } from "lucide-react";

export default function PrizesSection({ customEvent, editionLabel, eventDate, website = defaultWebsite }: { website?: Website; eventDate?: Date; editionLabel?: string; customEvent?: { prizes: CustomEventPrizes } } = {}) {
  const language = useLanguage();
  const { venue } = website;
  const mapUrl = venueMapUrl(venue);
  const isCinCin = venue.name.trim().toLowerCase() === "cincin";
  const arrival = eventDate && new Date(+eventDate - 15 * 60000).toLocaleTimeString(locale(), { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hour12: false });
  const eventPrizes = customEvent?.prizes ?? CUSTOM_EVENT_DEFAULT_PRIZES;
  const prizes = [
    {
      place: t("LOCUL I"),
      title: customEvent ? eventPrizes.first.title : renderCopy(website.prizes[0].title, venue, language),
      desc: customEvent ? eventPrizes.first.description : renderCopy(website.prizes[0].description, venue, language),
      image: (customEvent ? defaultWebsite : website).prizes[0].image,
      width: 103,
      height: 480,
      badgeColor: "bg-amber-400 text-purple-950",
      borderColor: "ring-2 ring-amber-400/80 shadow-[0_0_35px_rgba(246,184,40,0.4)]",
      bgGradient: "from-amber-500/20 via-purple-900/20 to-[#0e041d]",
      glowClass: "drop-shadow-[0_0_10px_rgba(246,184,40,0.8)] border border-amber-300",
    },
    {
      place: t("LOCUL II"),
      title: customEvent ? eventPrizes.second.title : renderCopy(website.prizes[1].title, venue, language),
      desc: customEvent ? eventPrizes.second.description : renderCopy(website.prizes[1].description, venue, language),
      image: customEvent ? "/prize_beer.webp" : website.prizes[1].image,
      width: 382,
      height: 480,
      badgeColor: "bg-gray-300 text-purple-950",
      borderColor: "ring-2 ring-gray-400/70 shadow-[0_0_30px_rgba(156,163,175,0.4)]",
      bgGradient: "from-gray-500/20 via-purple-900/15 to-[#0e041d]",
      glowClass: "drop-shadow-[0_0_10px_rgba(156,163,175,0.8)] border border-gray-200",
    },
    {
      place: t("LOCUL III"),
      title: customEvent ? eventPrizes.third.title : renderCopy(website.prizes[2].title, venue, language),
      desc: customEvent ? eventPrizes.third.description : renderCopy(website.prizes[2].description, venue, language),
      image: (customEvent ? defaultWebsite : website).prizes[2].image,
      width: 320,
      height: 480,
      badgeColor: "bg-[#CD7F32] text-white",
      borderColor: "ring-2 ring-[#CD7F32]/70 shadow-[0_0_30px_rgba(205,127,50,0.4)]",
      bgGradient: "from-[#CD7F32]/20 via-purple-950/15 to-[#0e041d]",
      glowClass: "drop-shadow-[0_0_10px_rgba(205,127,50,0.8)] border border-[#CD7F32]",
    },
  ];

  return (
    <section id="prizes" data-testid={customEvent ? "custom-event-prizes" : undefined} className={`px-4 sm:px-6 lg:px-8 relative ${customEvent ? "py-24" : "py-12 md:py-16"}`}>
      <div className="max-w-5xl mx-auto">

        {/* Section Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-amber-300 mb-3 shadow-[0_0_15px_rgba(246,184,40,0.15)]">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
             {t("Glorie & Recompense")} </div>
          <h2 className="text-3xl sm:text-5xl font-heading tracking-widest text-gold-gradient py-1">
             {customEvent ? t("PREMIILE EVENIMENTULUI") : t("PREMIILE SĂPTĂMÂNALE")} </h2>
          <p className="text-purple-200/80 break-words text-sm sm:text-base max-w-xl mx-auto mt-2 font-light">
             {customEvent ? t("Primele 3 echipe sunt premiate la acest eveniment.") : t("La fiecare ediție, primele 3 echipe sunt premiate la {0}!", [venue.name])} </p>
        </div>

        {/* Prizes Cards (Double-Bezel Architecture) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
          {prizes.map((p) => {
            return (
              <div
                key={p.place}
                className={`p-2 rounded-[2.5rem] bg-gradient-to-b ${p.bgGradient} ${p.borderColor} transition-all duration-300 hover:-translate-y-1.5 flex flex-col justify-between`}
              >
                <div className="p-6 rounded-[calc(2.5rem-0.5rem)] bg-[#0d041a] h-full flex flex-col items-center text-center justify-between shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]">

                  {/* Badge */}
                  <Badge className={`${p.badgeColor} ${p.glowClass} px-6 py-2 text-sm sm:text-base font-extrabold tracking-widest uppercase mb-4 shadow-xl`}>
                    {p.place}
                  </Badge>

                  {/* Sticker Graphic */}
                  <div className="relative w-40 h-40 my-3 flex items-center justify-center group">
                    <div className="absolute inset-0 bg-amber-400/10 rounded-full blur-xl group-hover:bg-amber-400/20 transition-all duration-500" />
                    {p.image === prizeGiftIcon ? (
                      <Gift aria-hidden="true" strokeWidth={1.4} className="relative size-28 text-gray-200" />
                    ) : <img
                      src={p.image}
                      width={p.width}
                      height={p.height}
                      loading="lazy"
                      decoding="async"
                      alt={p.title}
                      className="relative w-full h-full object-contain filter drop-shadow-[0_10px_20px_rgba(0,0,0,0.8)] group-hover:scale-105 transition-transform duration-300"
                    />}
                  </div>

                  {/* Content */}
                  <div className="min-w-0 w-full">
                    <h3 className="break-words font-heading text-lg sm:text-xl text-white tracking-wide mb-2 leading-snug">
                      {p.title}
                    </h3>
                    <p className="break-words whitespace-pre-line text-xs text-purple-300/80 leading-relaxed font-light">
                      {p.desc}
                    </p>
                  </div>

                </div>
              </div>
            );
          })}
        </div>

        {/* Jackpot Section */}
        {!customEvent && <>
        <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-amber-500/20 via-purple-900/10 to-[#0e041d] ring-2 ring-amber-400/50 shadow-[0_0_40px_rgba(246,184,40,0.2)] mb-16 mx-auto max-w-4xl">
          <div className="p-6 sm:p-10 rounded-[calc(2.5rem-0.5rem)] bg-[#0d041a] flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
            <div className="space-y-2">
              <div className="inline-flex items-center justify-center sm:justify-start gap-2 text-amber-400 text-sm font-bold uppercase tracking-widest w-full">
                <Crown className="w-5 h-5" />
                 {t("Jackpotul sezonului")} </div>
              <p className="text-purple-200 font-light max-w-md mx-auto sm:mx-0">
                 {isCinCin
                   ? t("Dintre echipele prezente la ultima ediție, cea cu cele mai multe puncte din sezon pleacă acasă cu jackpotul. În caz de egalitate, Duelul Campionilor decide echipa câștigătoare.")
                   : t("Jackpotul se acordă integral unei singure echipe, la ultima ediție. Câștigă echipa cu cel mai mare punctaj cumulat dintre cele prezente. La egalitate, decide Duelul Campionilor.")} </p>
            </div>
            <div className="px-8 py-4 rounded-2xl bg-amber-400/10 border border-amber-400/40 text-amber-400 font-heading text-4xl sm:text-5xl shadow-[0_0_25px_rgba(246,184,40,0.3)] drop-shadow-[0_0_10px_rgba(246,184,40,0.8)] flex-shrink-0">
              1.000 LEI
            </div>
          </div>
        </div>

        {/* Venue Information (Double-Bezel Shell) */}
        <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-purple-900/20 to-purple-950/10 ring-1 ring-purple-500/30 shadow-2xl">
          <div className="p-8 sm:p-12 rounded-[calc(2.5rem-0.5rem)] bg-[#0e041d] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] flex flex-col md:flex-row items-center justify-between gap-8 text-center md:text-left">

            <div className="min-w-0 max-w-full break-words space-y-3">
              <div className="inline-flex items-center justify-center md:justify-start gap-2 text-amber-400 text-xs font-bold uppercase tracking-wider w-full">
                <MapPin className="w-4 h-4" />
                 {t("Locația Oficială a Quizului")} </div>
              <h3 className="text-2xl sm:text-3xl font-heading text-white tracking-wide">
                {venue.name.toUpperCase()}
              </h3>
              <p className="text-xs sm:text-sm text-purple-300/80 max-w-lg leading-relaxed font-light mx-auto md:mx-0">
                {venue.address}
              </p>
              {isCinCin && <p className="text-xs text-purple-300/80">{t("Pe terasa de sus sau de jos. Ambele sunt încălzite.")}</p>}
              {mapUrl && <a className="inline-flex items-center gap-1.5 rounded-sm text-sm text-amber-300 underline underline-offset-4 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-amber-300"
                href={mapUrl} target="_blank" rel="noopener noreferrer">
                {t("Deschide în Google Maps")} <ExternalLink aria-hidden="true" className="size-3.5" />
              </a>}
            </div>

            <div className="flex flex-col items-center md:items-end gap-2 min-w-0 max-w-full md:max-w-[50%]">
              <div className="p-4 rounded-2xl bg-purple-950/60 border border-purple-800/50 text-center md:text-right w-full">
                <div className="text-[10px] text-purple-300 font-bold uppercase tracking-wider">{t("Ora Începerii")}</div>
                <div className="font-heading text-2xl text-amber-300">{editionLabel}</div>
                <div className="text-[11px] text-purple-400 mt-0.5">{arrival && t("Sosirea echipelor la {0}", [arrival])}</div>
              </div>
            </div>

          </div>
        </div>
        </>}

      </div>
    </section>
  );
}
