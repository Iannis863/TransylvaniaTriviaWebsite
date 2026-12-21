import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { reservationLabels } from "@shared/booking";
import { sources, publicSourceIds, sourceDetailsLimit, type Source } from "@shared/acquisition";
import { t } from "@/lib/i18n";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export interface Confirmation {
  id: string;
  status: keyof typeof reservationLabels;
  receipt: string;
  askSource: boolean;
}

function AcquisitionQuestion({ endpoint, receipt }: { endpoint: string; receipt: string }) {
  const [step, setStep] = useState<"question" | "referral" | "details" | "done">("question");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function save(data: { source: Source } | { referrer: string } | { sourceDetails: string }) {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", "X-Registration-Receipt": receipt },
        body: JSON.stringify(data),
      });
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.saved !== true) throw new Error();
      setStep(result.canRefer ? "referral" : result.canDescribe ? "details" : "done");
    } catch { setError(true); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto mt-5 max-w-lg border-t border-purple-300/20 pt-5 text-sm" aria-live="polite">
    {step === "done" ? <p className="text-purple-100">{t("Mulțumim pentru răspuns! 💜")}</p> : step === "referral" || step === "details" ?
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        const value = text.trim();
        if (!value) setStep("done");
        else void save(step === "referral" ? { referrer: value } : { sourceDetails: value });
      }}>
        {step === "referral" ? <>
          <label htmlFor="referrer" className="font-semibold text-purple-100">{t("Ce echipă v-a recomandat?")}</label>
          <Input id="referrer" autoFocus maxLength={100} value={text} onChange={event => setText(event.target.value)}
            placeholder={t("Numele echipei (opțional)")} className="h-11 rounded-xl border-purple-700/50 bg-purple-950/40 text-sm" />
        </> : <>
          <label htmlFor="source-details" className="font-semibold text-purple-100">{t("Unde ai auzit de noi?")}</label>
          <textarea id="source-details" autoFocus rows={3} maxLength={sourceDetailsLimit} value={text}
            onChange={event => setText(event.target.value)} placeholder={t("Spune-ne cum ai aflat de Transilvania Trivia...")}
            className="block w-full resize-y rounded-xl border border-purple-700/50 bg-purple-950/40 px-3 py-2 text-sm text-purple-100 placeholder:text-purple-300/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        </>}
        <div className="flex items-center justify-center gap-3">
          <Button type="submit" className="gold-btn rounded-full" disabled={busy}>{t("Salvează")}</Button>
          <button type="button" className="p-2 text-purple-200 underline" disabled={busy} onClick={() => setStep("done")}>{t("Omite")}</button>
        </div>
      </form> : <>
        <h4 className="text-xl tracking-wider text-purple-100">{t("Apropo, cum ai aflat de noi?")}</h4>
        <p className="mb-4 mt-1 text-xs text-purple-200/80">{t("Ne ajuți să aflăm cum ajung echipele la Transilvania Trivia.")}</p>
        <div className="grid grid-cols-2 gap-2">
          {publicSourceIds.map(source => <button key={source} type="button" disabled={busy} onClick={() => void save({ source })}
            className="min-h-11 rounded-xl border border-purple-400/30 bg-purple-950/40 px-1 py-2 text-xs font-medium text-purple-100 transition-colors hover:border-amber-400 hover:text-amber-200 disabled:opacity-60 sm:text-sm">
            {t(sources[source])}
          </button>)}
        </div>
      </>}
    {busy && <p role="status" className="mt-2 text-xs text-purple-200">{t("Se salvează…")}</p>}
    {error && step !== "done" && <p role="alert" className="mt-3 text-xs text-amber-200">{t("Răspunsul nu a putut fi salvat. Înscrierea rămâne valabilă. Poți încerca din nou.")}</p>}
  </div>;
}

export default function RegistrationConfirmation({ booking, onClose, guest, confirmedMessage }: {
  booking: Confirmation; onClose: () => void; guest: boolean; confirmedMessage?: string;
}) {
  const [status, setStatus] = useState(booking.status);
  const endpoint = "/api/registrations/" + encodeURIComponent(booking.id) + "/confirmation";
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    document.getElementById("registration")?.scrollIntoView({ block: "start" });
  }, []);
  useEffect(() => {
    if (!booking.receipt || status === "CANCELLED") return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch(endpoint, { headers: { "X-Registration-Receipt": booking.receipt }, signal: controller.signal });
        if (response.status === 403) { stop(); return; }
        if (!response.ok) return;
        const next: Confirmation = await response.json();
        if (!controller.signal.aborted && next.status !== status) {
          setStatus(next.status);
          window.dispatchEvent(new Event("registration-updated"));
        }
      } catch { /* Keep the last known booking state on transient errors. */ }
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    function stop() {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    }
    return stop;
  }, [booking.receipt, endpoint, status]);

  const confirmed = status === "CONFIRMED";
  const waiting = status === "WAITLISTED";
  const Icon = confirmed ? CheckCircle2 : waiting ? Clock : XCircle;
  return <div className={`rounded-[2.5rem] bg-gradient-to-b p-2.5 ring-1 shadow-2xl ${confirmed
    ? "from-emerald-500/20 to-emerald-950/20 ring-emerald-400/50" : "from-amber-500/20 to-purple-950/30 ring-amber-400/40"}`}>
    <div className={`rounded-[calc(2.5rem-0.5rem)] px-4 py-7 text-center sm:p-10 ${confirmed ? "bg-[#0a1612] text-emerald-300" : "bg-[#10071a] text-amber-300"}`}>
      <div role="status">
        <Icon className="mx-auto mb-4 h-14 w-14 rounded-2xl border-2 border-current p-2" />
        <h3 ref={heading} tabIndex={-1} className="mb-2 font-heading text-2xl tracking-wider outline-none sm:text-3xl">
          {confirmed ? t("Înscriere confirmată!") : t(reservationLabels[status])}
        </h3>
        <p className="mx-auto max-w-md break-words text-sm text-white/90 sm:text-base">
          {waiting ? t("Echipa ta a fost adăugată pe lista de așteptare. Momentan nu ai o masă rezervată. Te vom anunța dacă se eliberează un loc.")
            : confirmed ? confirmedMessage ?? t("Echipa ta are o masă rezervată pentru această ediție.") : t("Rezervarea a fost anulată.")}
        </p>
      </div>
      {booking.askSource !== false && status !== "CANCELLED" && booking.receipt &&
        <AcquisitionQuestion key={booking.id} endpoint={endpoint} receipt={booking.receipt} />}
      {import.meta.env.DEV && !booking.receipt && <p role="alert" className="mt-4 text-sm text-amber-200">
        Înscrierea este salvată. Serverul local nu oferă chestionarul. Repornește API-ul pentru a încărca versiunea actuală.
      </p>}
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {guest && <Button onClick={onClose} variant="outline" className="rounded-full border-current font-heading text-sm">{t("Înscrie O Altă Echipă")}</Button>}
        <button type="button" onClick={onClose} className="rounded-full px-4 py-3 text-sm text-purple-200 hover:text-white">{t("Închide")}</button>
      </div>
    </div>
  </div>;
}
