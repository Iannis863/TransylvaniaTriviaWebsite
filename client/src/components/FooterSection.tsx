import { t } from "@/lib/i18n";
import { defaultWebsite, smallLogo, type Website } from "@shared/website";
import SiteLogo from "./SiteLogo";
import { MapPin, Instagram, Facebook, Youtube } from "lucide-react";

export const social = [
  ["Instagram", "https://www.instagram.com/transilvaniatrivia?bqrl=MTJ4amM4NjB2dzhlYg%3D%3D&utm_source=qr", <Instagram key="ig" />],
  ["TikTok", "https://www.tiktok.com/@transilvaniatrivia", <svg key="tt" viewBox="0 0 24 24" fill="currentColor"><path d="M14 2h3c.25 3 2 4.65 5 5v3.5a9.3 9.3 0 0 1-5-1.6v6.7a6.7 6.7 0 1 1-7.9-6.57v3.65a3.15 3.15 0 1 0 4.3 2.92V2z"/></svg>],
  ["Facebook", "https://www.facebook.com/share/1CvJ1mwdTX/?mibextid=wwXIfr", <Facebook key="fb" />],
  ["YouTube", "https://www.youtube.com/@TransilvaniaTrivia", <Youtube key="yt" />],
] as const;
const icon = "grid size-11 place-items-center rounded-full border border-purple-700/50 bg-purple-950/30 text-purple-200 hover:text-amber-300 hover:border-amber-400/60 [&>svg]:size-5";

export default function FooterSection({ website }: { website?: Website }) {
  return (
    <footer className="border-t border-purple-900/40 bg-[#06010b] text-foreground py-16 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      <div className="max-w-6xl mx-auto flex flex-col xl:flex-row items-center justify-between gap-8">

        {/* Brand Column */}
        <div className="flex min-w-0 max-w-full items-center gap-3.5">
          <div className="w-12 h-12 shrink-0 rounded-full overflow-hidden p-0.5 ring-1 ring-amber-400/40 shadow">
            <SiteLogo src={smallLogo(website?.logo ?? defaultWebsite.logo)} width={880} height={880} loading="lazy" decoding="async" className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <div className="font-heading text-2xl text-gold-gradient tracking-widest leading-none">
              TRANSILVANIA TRIVIA
            </div>
            {website && <div className="text-[10px] sm:text-xs text-purple-300/70 mt-1 flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="min-w-0 break-words">{website.venue.name} • {website.venue.address}</span>
            </div>}
          </div>
        </div>

        {/* Quick Links */}
        <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 text-xs text-purple-200/80 font-medium">
          <a href="#hero" className="hover:text-amber-300 transition-colors">{t("Eveniment")}</a>
          <a href="#registration" className="hover:text-amber-300 transition-colors">{t("Înscrieri")}</a>
          <a href="#games" className="hover:text-amber-300 transition-colors">{t("Jocuri")}</a>
          <a href="#leaderboard" className="hover:text-amber-300 transition-colors">{t("Clasament")}</a>
          <a href="#prizes" className="hover:text-amber-300 transition-colors">{t("Premii & Locație")}</a>
          <a href="#rulebook" className="hover:text-amber-300 transition-colors">{t("Cum se joacă?")}</a>
        </div>

        {/* Copyright */}
        <div className="max-w-full text-xs text-purple-400/60 text-center xl:text-right flex flex-col items-center xl:items-end">
          <div>© {new Date().getFullYear()}  {t("Transilvania Trivia. Toate drepturile rezervate.")}</div>
          <div className="text-[11px] text-purple-400/40 mt-1">
             {t("Creat cu pasiune pentru cultură și distracție.")} </div>
        </div>

      </div>
      <div className="mx-auto mt-8 flex max-w-6xl flex-wrap items-center justify-center gap-x-6 gap-y-3 border-t border-purple-900/40 pt-6 pb-5 text-xs text-purple-200">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="mr-1">{t("Urmărește-ne pe")}</span>
          {social.map(([name, href, mark]) => <a className={icon} key={name} aria-label={name} title={name} href={href} target="_blank" rel="noopener noreferrer">{mark}</a>)}
        </div>
        <button type="button" className="flex items-center gap-2" title={t("Comunitatea WhatsApp va fi disponibilă în curând.")}>
          <span className={icon}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M3.6 17A10 10 0 1 1 7 20.6L2 22z"/><path fill="currentColor" stroke="none" d="M8 6.5c.6-.3 1-.2 1.3.4l1 2.3c.2.5-.3 1-1 1.7.9 1.7 2 2.8 3.8 3.5.6-.6 1-1.8 1.7-1.5l2.5 1.2c.8.4.3 1.8-.2 2.4-1.6 1.7-4.9.4-7.4-1.6C7 12.6 4.6 8.6 8 6.5Z"/>
          </svg></span>
          <span className="text-left">{t("Intră în comunitatea WhatsApp")}<span className="block text-purple-400">{t("În curând")}</span></span>
        </button>
      </div>
    </footer>
  );
}
