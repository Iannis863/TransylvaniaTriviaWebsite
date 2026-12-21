import type { WaitingTeam } from "@shared/booking";
import { locale, t } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Users, Crown, ShieldCheck, Flame } from "lucide-react";

export interface RegisteredTeamItem {
  id: string;
  teamName: string;
  captainName: string;
  memberCount: number;
  registeredAt: string;
  teamId?: string | null;
}

export interface RegisteredTeamsGridProps {
  teams: RegisteredTeamItem[];
  waitingTeams?: WaitingTeam[];
  maxTeams: number;
  canReleaseMore?: boolean;
  editionLabel: string;
  onRefresh?: () => void;
  isLoading?: boolean;
  hasError?: boolean;
  customEvent?: boolean;
  waitlistOnly?: boolean;
}

export default function RegisteredTeamsGrid({
  teams,
  waitingTeams = [],
  maxTeams,
  canReleaseMore,
  waitlistOnly,
  editionLabel,
  isLoading = false,
  hasError = false,
  onRefresh,
  customEvent = false,
}: RegisteredTeamsGridProps) {
  const percentageOccupied = Math.min(100, Math.round((teams.length / maxTeams) * 100));

  return (
    <section data-testid={customEvent ? "custom-event-teams" : undefined} className={`px-4 sm:px-6 lg:px-8 relative ${customEvent ? "py-16" : "py-8 md:py-12"}`}>
      <div className="max-w-5xl mx-auto">

        {/* Header & Capacity Telemetry */}
        <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-amber-500/15 via-purple-900/10 to-amber-500/5 ring-1 ring-amber-400/30 shadow-2xl mb-8">
          <div className="p-6 sm:p-8 rounded-[calc(2.5rem-0.5rem)] bg-[#0e041d] shadow-[inset_0_1px_1px_rgba(255,255,255,0.12)]">

            <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-2 border-purple-800/40">
              <div className="min-w-0 w-full text-center md:flex-1 md:text-left">
                <div className="text-[10px] text-amber-400 uppercase tracking-widest font-bold flex items-center justify-center md:justify-start gap-1.5 mb-1">
                  <Flame className="w-3.5 h-3.5" />
                   {t("Echipe Înregistrate Live")} </div>
                <h3 className="break-words text-2xl sm:text-3xl font-heading text-gold-gradient tracking-wider">
                   {t("GRILA DE START •")} {editionLabel}
                </h3>
                <p className="text-xs text-purple-300/80 mt-0.5">
                   {t("Lista publică a echipelor confirmate pentru acest eveniment.")} </p>
              </div>

              {/* Progress & Slots Counter */}
              <div className="w-full md:w-64 shrink-0 text-center md:text-right">
                <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                  <span className="text-purple-300">{customEvent ? t("Capacitate eveniment:") : t("Mese rezervate")}</span>
                  <span className="text-amber-400 font-mono">{teams.length} / {maxTeams} {customEvent && t("Echipe")}</span>
                </div>
                {canReleaseMore && !customEvent && <p className="mb-2 text-xs text-purple-300">{t("În funcție de cerere, putem suplimenta locurile.")}</p>}
                <Progress value={percentageOccupied} className="h-2.5 bg-purple-950 border border-purple-800" />
                <div className="text-[11px] text-purple-400/80 mt-1">
                  {waitlistOnly && teams.length < maxTeams
                    ? t("Înscrierile sunt pe lista de așteptare.")
                    : maxTeams - teams.length > 0
                    ? t("Mai sunt {0} mese disponibile", [maxTeams - teams.length])
                    : t("Toate locurile au fost epuizate!")}
                </div>
              </div>
            </div>

          </div>
        </div>

        {/* Squad Cards Grid */}
        {hasError && <div role="alert" className="mb-4 rounded-xl border border-amber-400/40 p-4 text-sm text-amber-200">
          <p>{t("Lista echipelor nu a putut fi actualizată. Încearcă din nou.")}</p>
          <button type="button" onClick={onRefresh} disabled={isLoading} className="mt-2 underline disabled:opacity-50">{t("Reîncearcă")}</button>
        </div>}
        {teams.length === 0 && isLoading ? <p role="status" className="py-12 text-center text-purple-200">{t("Se încarcă…")}</p> : teams.length === 0 && !hasError ? (
          <div className="text-center py-12 p-6 rounded-2xl bg-purple-950/20 border border-purple-800/40">
            <Users className="w-10 h-10 text-purple-500/50 mx-auto mb-2" />
            <p className="text-sm text-purple-300/70">{t("Nicio echipă confirmată încă.")}</p>
          </div>
        ) : teams.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {teams.map((team, idx) => (
              <div
                key={team.id || idx}
                className="p-1 rounded-2xl bg-purple-950/30 border border-purple-800/50 hover:border-amber-400/50 transition-all hover:-translate-y-0.5 group shadow-lg"
              >
                <div className="p-4 rounded-xl bg-[#110523] h-full flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="w-6 h-6 shrink-0 rounded-full bg-amber-400/20 border border-amber-400/30 flex items-center justify-center text-[10px] font-bold text-amber-300 font-mono">
                          #{idx + 1}
                        </span>
                        <h4 className="min-w-0 font-heading text-base text-white tracking-wide truncate max-w-[170px] group-hover:text-amber-300 transition-colors">
                          {team.teamName}
                        </h4>
                      </div>
                      <Badge className="shrink-0 bg-purple-900/60 border-purple-600/40 text-purple-200 text-[10px] px-2 py-0.5">
                        {team.memberCount} {team.memberCount === 1 ? t("membru") : t("membri")}
                      </Badge>
                    </div>

                    <div className="text-xs text-purple-300/80 flex items-center gap-1.5 mt-2">
                      <Crown className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                      <span className="truncate">{t("Căpitan:")} <strong>{team.captainName}</strong></span>
                    </div>
                  </div>

                  <div className="pt-3 mt-3 border-t border-purple-800/40 flex items-center justify-between text-[10px] text-purple-400/70 font-mono">
                    <span className="flex items-center gap-1 text-emerald-400/90 font-sans">
                      <ShieldCheck className="w-3 h-3 text-emerald-400" />  {customEvent ? t("Loc Confirmat") : t("Masă Confirmată")} </span>
                    <span>
                      {new Date(team.registeredAt).toLocaleDateString(locale(), { day: "numeric", month: "short" })}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {waitingTeams.length > 0 && <div className="mt-6 rounded-3xl border border-amber-400/30 bg-amber-500/5 p-4 sm:p-6">
          <div className="flex items-center gap-3">
            <h4 className="text-xl tracking-wider text-amber-300">{t("LISTA DE AȘTEPTARE")}</h4>
            <Badge className="bg-amber-400/15 text-amber-200">{waitingTeams.length}</Badge>
          </div>
          <p className="mt-1 text-xs text-amber-100/70">{t("Ordinea este cronologică. Poziția nu garantează un loc.")}</p>
          <ol className="mt-3 divide-y divide-amber-400/15">
            {waitingTeams.map(({ teamName, memberCount }, index) => <li key={index} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="font-mono text-amber-300">#{index + 1}</span>
              <span className="min-w-0 flex-1 break-words font-medium text-white">{teamName}</span>
              <span className="shrink-0 text-xs text-purple-200">{memberCount} {memberCount === 1 ? t("jucător") : t("jucători")}</span>
            </li>)}
          </ol>
        </div>}
      </div>
    </section>
  );
}
