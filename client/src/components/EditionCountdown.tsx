import { Clock } from "lucide-react";
import type { ActiveEditionState } from "@shared/schedule";
import { t } from "@/lib/i18n";
import { useNow } from "@/hooks/use-now";

export function countdown(end: number, now: number) {
  const remaining = Math.max(0, Math.floor((end - now) / 1000));
  const daysRemaining = Math.floor(remaining / 86400);
  const hoursRemaining = Math.floor(remaining / 3600) % 24;
  const minutesRemaining = Math.floor(remaining / 60) % 60;
  const secondsRemaining = remaining % 60;

  return [
    { label: "ZILE", value: daysRemaining.toString().padStart(2, "0"), color: "text-amber-400" },
    { label: "ORE", value: hoursRemaining.toString().padStart(2, "0"), color: "text-amber-300" },
    { label: "MINUTE", value: minutesRemaining.toString().padStart(2, "0"), color: "text-purple-300" },
    { label: "SECUNDE", value: secondsRemaining.toString().padStart(2, "0"), color: "text-purple-400" },
  ];
}

export default function EditionCountdown({ scheduleState, venue }: {
  scheduleState: ActiveEditionState;
  venue: string;
}) {
  const { formattedTime, isHappeningNow, isHappeningToday } = scheduleState;
  const now = useNow();
  const ended = +scheduleState.eventDate + 4 * 3600000 <= now;
  const timeUnits = countdown(+scheduleState.eventDate, now);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 sm:px-0 text-center">
      <div className="p-2 rounded-[2rem] bg-gradient-to-b from-amber-500/15 via-purple-900/10 to-amber-500/5 ring-1 ring-amber-400/30 shadow-[0_15px_40px_rgba(0,0,0,0.8)]">
        <div className="p-4 sm:p-6 rounded-[calc(2rem-0.5rem)] bg-[#0d041a] shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]">

          <div className="text-[11px] uppercase tracking-[0.2em] text-purple-300 font-bold mb-4 flex items-center justify-center gap-2">
            <Clock className="w-4 h-4 text-amber-400" />
            {ended ? t("Următoarea ediție nu a fost încă programată.") : isHappeningNow ? (
              <span className="min-w-0 break-words text-emerald-400 animate-pulse font-bold">{t("EDIȚIA ARE LOC CHIAR ACUM LA {0}!", [venue.toUpperCase()])}</span>
            ) : isHappeningToday ? (
              <span className="text-amber-400 font-bold">{t("EDIȚIA ARE LOC ASTĂZI LA ORA {0}!", [formattedTime])}</span>
            ) : (
              <span>{t("URMĂTOAREA EDIȚIE ÎN")}</span>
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
  );
}
