import { t, getLanguage } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { teamSize, weeklyFeePerPerson } from "@shared/booking";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/hooks/use-toast";
import TeamRegistrationStatus from "./TeamRegistrationStatus";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import RegistrationConfirmation, { type Confirmation } from "./RegistrationConfirmation";
import { Users, Crown, Zap, ArrowRight } from "lucide-react";

const registrationSchema = z.object({
  teamName: z.string().trim().max(100).min(2, "Numele echipei trebuie să aibă cel puțin 2 caractere"),
  captainName: z.string().trim().max(100).min(2, "Numele căpitanului trebuie să aibă cel puțin 2 caractere"),
  email: z.string().trim().max(254).email("Te rugăm să introduci o adresă de email validă"),
  phoneNumber: z.string().trim().max(30).optional(),
  memberCount: z.number().int().min(teamSize.min, "Este necesar cel puțin 1 membru").max(teamSize.max, "Sunt permiși maximum 6 membri"),
});

type RegistrationFormData = z.infer<typeof registrationSchema>;

interface LiveRegistrationSectionProps {
  editionId: string;
  editionLabel: string;
  expectedDate?: string;
  isFull: boolean;
  onRegistrationSuccess?: () => void;
  registrationEndpoint?: string;
  customEvent?: { venue: string; feeLabel: string };
}

export default function LiveRegistrationSection(props: LiveRegistrationSectionProps) {
  const { user, team } = useAuth();
  return <RegistrationSectionForm key={`${props.editionId}:${user?.id ?? "guest"}:${team?.id ?? "none"}`} {...props} />;
}

function RegistrationSectionForm({
  editionId,
  editionLabel,
  expectedDate,
  isFull,
  onRegistrationSuccess,
  registrationEndpoint = "/api/registrations",
  customEvent,
}: LiveRegistrationSectionProps) {
  const { user, team, teamMembers } = useAuth();
  const { toast } = useToast();
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const defaultCount = teamMembers.length ? Math.min(teamSize.max, Math.max(teamSize.min, teamMembers.length)) : 4;
  const form = useForm<RegistrationFormData>({
    resolver: zodResolver(registrationSchema),
    defaultValues: {
      teamName: team?.name || "",
      captainName: user?.name || "",
      email: user?.email || "",
      phoneNumber: user?.phoneNumber || "",
      memberCount: defaultCount,
    },
  });

  // Auth loads after the form mounts. Fill account details without replacing an edit.
  const { dirtyFields, touchedFields } = form.formState;
  useEffect(() => {
    const defaults: RegistrationFormData = {
      teamName: team?.name || "",
      captainName: user?.name || "",
      email: user?.email || "",
      phoneNumber: user?.phoneNumber || "",
      memberCount: defaultCount,
    };
    for (const field of Object.keys(defaults) as (keyof RegistrationFormData)[]) {
      if (!dirtyFields[field] && !touchedFields[field] && form.getValues(field) !== defaults[field]) {
        form.resetField(field, { defaultValue: defaults[field] });
      }
    }
  }, [form, user?.id, user?.name, user?.email, user?.phoneNumber, team?.id, team?.name, defaultCount, dirtyFields, touchedFields]);

  const onSubmit = async (data: RegistrationFormData) => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const payload = {
        language: getLanguage(),
        ...data,
        editionId, expectedDate,
        teamId: team?.id || undefined,
      };

      const res = await fetch(registrationEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const resData = await res.json();
      if (!res.ok) {
        if (res.status === 409) window.dispatchEvent(new Event("registration-updated"));
        toast({ title: t("Înscriere eșuată"), description: t(resData.message || "Eroare la procesarea formularului"), variant: "destructive" });
      } else {
        setConfirmation(resData);
        window.dispatchEvent(new Event("registration-updated"));
        onRegistrationSuccess?.();
      }
    } catch (err) {
      toast({ title: t("Eroare"), description: t("Eroare la procesarea formularului"), variant: "destructive" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="registration" className={`px-4 sm:px-6 lg:px-8 relative ${customEvent ? "py-24" : "py-12 md:py-16"}`}>
      <div className="max-w-4xl mx-auto">

        {confirmation ? (
          <RegistrationConfirmation booking={confirmation} guest={!team}
            confirmedMessage={customEvent ? t("Locul echipei este rezervat la {0} pentru {1}. Vă așteptăm cu drag!", [customEvent.venue, editionLabel]) : undefined}
            onClose={() => {
            setConfirmation(null);
            form.reset({ teamName: team?.name ?? "", captainName: user?.name ?? "", email: user?.email ?? "",
              phoneNumber: user?.phoneNumber ?? "", memberCount: defaultCount });
          }} />
        ) : <>
          <div className="text-center mb-10">
            <div className="inline-flex max-w-full items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.12em] sm:tracking-[0.2em] text-amber-300 mb-3 shadow-[0_0_15px_rgba(246,184,40,0.15)]">
              <Crown className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              {customEvent ? t("Rezervare Masă & Locuri") : t("REZERVARE PENTRU EDIȚIA CURENTĂ")}
            </div>
            <h2 className="text-3xl sm:text-5xl font-heading tracking-widest text-gold-gradient pt-2 pb-1">
              {isFull ? t("LISTA DE AȘTEPTARE") : customEvent ? t("ÎNSCRIERE LA EVENIMENT") : t("ÎNSCRIE-ȚI ECHIPA")}
            </h2>
            <p className="break-words text-balance text-purple-200/80 text-sm sm:text-base max-w-xl mx-auto mt-2 font-light">
              {isFull ? t("Înscrie echipa pe lista de așteptare pentru") : customEvent ? t("Rezervă locul echipei tale pentru") : t("Rezervă masa echipei tale pentru")} <strong className="inline-block max-w-full font-semibold text-purple-100">{editionLabel}</strong>.
              <span className="mt-1 block">
                {customEvent ? t("Taxă: {0}.", [customEvent.feeLabel]) : <><strong className="font-semibold text-emerald-300">{t("{0} lei/persoană", [weeklyFeePerPerson])}</strong> · {t("Plata la locație, cash sau card.")}</>}
              </span>
            </p>
          </div>
          <div className="space-y-6">
            {team && team.leaderId === user?.id && <TeamRegistrationStatus editionId={editionId} />}
            {isFull && <div role="status" className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-5 text-amber-200 text-sm">
               {t("Mesele sunt ocupate. Te poți înscrie pe lista de așteptare. Dacă se eliberează o masă pentru echipa ta, primești confirmarea prin e-mail.")} </div>}

            {/* Quick 1-Click Leader Card */}
            {user && team && team.leaderId === user.id && (
              <div className="p-2 rounded-[2rem] bg-gradient-to-r from-amber-500/20 via-purple-900/30 to-amber-500/10 ring-2 ring-amber-400/60 shadow-[0_0_35px_rgba(246,184,40,0.3)]">
                <div className="p-6 rounded-[calc(2rem-0.5rem)] bg-[#0e041d] flex flex-col md:flex-row items-center justify-between gap-4">
                  <div className="flex min-w-0 w-full sm:flex-1 items-center gap-4 text-left">
                    <div className="w-12 h-12 shrink-0 rounded-2xl bg-amber-400 text-purple-950 flex items-center justify-center font-bold text-2xl shadow-md">
                      👑
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] text-amber-300 font-bold uppercase tracking-wider">{t("Înscriere Rapidă Căpitan")}</div>
                      <div className="break-words font-heading text-2xl text-white mt-0.5">{team.name}</div>
                      <div className="break-words text-xs text-purple-300/80">
                         {t("Căpitan:")} {user.name} • {teamMembers.length} {teamMembers.length === 1 ? t("membru în echipă") : t("membri în echipă")} </div>
                    </div>
                  </div>

                  <label className="flex w-full flex-col gap-2 text-xs font-medium text-purple-200 md:w-44">
                    {t("Câți jucători participă la această ediție?")}
                    <select className="h-11 rounded-xl border border-purple-700/50 bg-[#170a2b] px-3 text-sm text-white"
                      value={form.watch("memberCount")} disabled={isSubmitting}
                      onChange={event => form.setValue("memberCount", Number(event.target.value), { shouldDirty: true, shouldTouch: true })}>
                      {Array.from({ length: teamSize.max - teamSize.min + 1 }, (_, i) => <option key={i} value={teamSize.min + i}>{teamSize.min + i}</option>)}
                    </select>
                  </label>
                  <Button
                    onClick={() => onSubmit({ teamName: team.name, captainName: user.name, email: user.email,
                      phoneNumber: user.phoneNumber ?? "", memberCount: form.getValues("memberCount") })}
                    disabled={isSubmitting}
                    className="gold-btn h-auto min-h-12 whitespace-normal rounded-full px-6 py-4 font-heading tracking-widest text-base flex shrink-0 items-center gap-2 group w-full md:w-auto md:max-w-[35%] justify-center"
                  >
                    <Zap className="w-4 h-4 fill-purple-950 text-purple-950" />
                    <span>{isSubmitting ? t("SE PROCESEAZĂ...") : (isFull ? t("INTRĂ PE LISTA DE AȘTEPTARE") : t("1-CLICK ÎNSCRIERE ECHIPĂ"))}</span>
                    <span className="w-6 h-6 rounded-full bg-black/15 flex items-center justify-center group-hover:translate-x-1 transition-transform">
                      <ArrowRight className="w-3.5 h-3.5 text-purple-950" />
                    </span>
                  </Button>
                </div>
              </div>
            )}

            {/* Only the captain can submit a registration linked to this team. */}
            {team && team.leaderId !== user?.id ? (
              <div className="rounded-2xl border border-purple-700/50 bg-purple-950/30 p-6">
                <p className="mb-4 text-purple-200">{t("Doar căpitanul poate înscrie echipa")}</p>
                <TeamRegistrationStatus editionId={customEvent ? editionId : undefined} />
              </div>
            ) : (
            <div className="p-2 sm:p-2.5 rounded-[2.5rem] bg-gradient-to-b from-purple-900/20 to-purple-950/10 ring-1 ring-purple-500/30 shadow-2xl">
              <div className="p-6 sm:p-10 rounded-[calc(2.5rem-0.5rem)] bg-[#0e041d] shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)]">

                <div className="flex items-center gap-3 mb-6 pb-4 border-b border-purple-800/40">
                  <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 break-words">
                    <h3 className="font-heading text-xl text-white tracking-wider">
                       {t("Formular de înscriere")} </h3>
                  </div>
                </div>

                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="teamName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs text-purple-200">{t("Nume Echipă *")}</FormLabel>
                            <FormControl>
                              <Input
                                readOnly={!!team}
                                autoComplete="organization"
                                maxLength={100}
                                placeholder={t("Ex: Geniile Carpaților")}
                                {...field}
                                className="bg-purple-950/40 border-purple-700/50 focus:border-amber-400 text-sm h-11 rounded-xl"
                              />
                            </FormControl>
                            <FormMessage>{form.formState.errors[field.name]?.message && t(form.formState.errors[field.name]!.message!)}</FormMessage>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="captainName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs text-purple-200">{t("Nume Căpitan *")}</FormLabel>
                            <FormControl>
                              <Input
                                readOnly={!!team}
                                maxLength={100}
                                autoComplete="name"
                                placeholder={t("Ex: Vlad Țepeș")}
                                {...field}
                                className="bg-purple-950/40 border-purple-700/50 focus:border-amber-400 text-sm h-11 rounded-xl"
                              />
                            </FormControl>
                            <FormMessage>{form.formState.errors[field.name]?.message && t(form.formState.errors[field.name]!.message!)}</FormMessage>
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem className="md:col-span-2">
                            <FormLabel className="text-xs text-purple-200">{t("Adresă Email (pentru confirmare) *")}</FormLabel>
                            <FormControl>
                              <Input
                                type="email"
                                autoComplete="email"
                                readOnly={!!team}
                                maxLength={254}
                                placeholder="echipa@exemplu.ro"
                                {...field}
                                className="bg-purple-950/40 border-purple-700/50 focus:border-amber-400 text-sm h-11 rounded-xl"
                              />
                            </FormControl>
                            <FormMessage>{form.formState.errors[field.name]?.message && t(form.formState.errors[field.name]!.message!)}</FormMessage>
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="memberCount"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-xs text-purple-200">{t("Membri (1 - 6) *")}</FormLabel>
                            <Select
                              onValueChange={(val) => field.onChange(parseInt(val))}
                              value={field.value.toString()}
                            >
                              <FormControl>
                                <SelectTrigger className="bg-purple-950/40 border-purple-700/50 focus:border-amber-400 text-sm h-11 rounded-xl">
                                  <SelectValue placeholder={t("Mărime echipă")} />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent className="bg-[#120722] border border-purple-700/60 text-white">
                                <SelectItem value="1">{t("1 Jucător (Solo)")}</SelectItem>
                                <SelectItem value="2">{t("2 Jucători")}</SelectItem>
                                <SelectItem value="3">{t("3 Jucători")}</SelectItem>
                                <SelectItem value="4">{t("4 Jucători")}</SelectItem>
                                <SelectItem value="5">{t("5 Jucători")}</SelectItem>
                                <SelectItem value="6">{t("6 Jucători (Maxim)")}</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage>{form.formState.errors[field.name]?.message && t(form.formState.errors[field.name]!.message!)}</FormMessage>
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="phoneNumber"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-xs text-purple-200">{t("Număr de Telefon (Opțional)")}</FormLabel>
                          <FormControl>
                            <Input
                              type="tel"
                              autoComplete="tel"
                              maxLength={30}
                              placeholder="+40 7XX XXX XXX"
                              {...field}
                              className="bg-purple-950/40 border-purple-700/50 focus:border-amber-400 text-sm h-11 rounded-xl"
                            />
                          </FormControl>
                          <FormMessage>{form.formState.errors[field.name]?.message && t(form.formState.errors[field.name]!.message!)}</FormMessage>
                        </FormItem>
                      )}
                    />

                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full gold-btn h-auto min-h-12 whitespace-normal rounded-full py-4 font-heading tracking-widest text-base mt-4 flex items-center justify-center gap-2 group shadow-[0_0_30px_rgba(246,184,40,0.35)]"
                    >
                      <span>{isSubmitting ? t("SE PROCESEAZĂ...") : (isFull ? t("INTRĂ PE LISTA DE AȘTEPTARE") : t("ÎNSCRIE ECHIPA"))}</span>
                      <span className="w-7 h-7 rounded-full bg-black/15 flex items-center justify-center group-hover:translate-x-1 transition-transform">
                        <ArrowRight className="w-4 h-4 text-purple-950" />
                      </span>
                    </Button>

                  </form>
                </Form>

              </div>
            </div>
            )}

          </div>
        </>}

      </div>
    </section>
  );
}
