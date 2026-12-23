import { useEffect, useRef, useState } from "react";
import {
  consent,
  cutoff,
  declaration,
  identity,
  names,
  opens,
  platforms,
  positive,
  stamp,
  version,
  type Platform,
  type PublicStatus,
} from "@shared/christmas";
import { countdown } from "@/components/EditionCountdown";
import { social } from "@/components/FooterSection";
import { firstSource, tag, useCampaign } from "@/components/ChristmasLink";
import SiteLogo from "@/components/SiteLogo";
import { useNow } from "@/hooks/use-now";

const rules = "/pariudecraciun/regulament";
const urls = [
  "https://www.instagram.com/transilvaniatrivia/",
  "https://www.tiktok.com/@transilvaniatrivia",
  "https://www.facebook.com/share/1FXymR7dqs/?mibextid=wwXIfr",
];
const fields =
  "w-full rounded-xl border border-purple-400/50 bg-black/30 px-3 py-2.5 text-base text-white focus:border-amber-300";
const primary =
  "w-full rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 px-4 py-3 text-base font-bold text-purple-950 hover:brightness-110 disabled:opacity-60";
function Rules() {
  return (
    <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm text-amber-200">
      <a className="underline" target="_blank" rel="noreferrer" href={rules + tag}>
        Regulamentul concursului
      </a>
      <a className="underline" target="_blank" rel="noreferrer" href={rules + tag + "#date-personale"}>
        Cum folosim datele tale
      </a>
    </div>
  );
}
function Clock({ now, sync }: { now: number; sync: number }) {
  useNow();
  return (
    <div role="timer" aria-label="Timp rămas" className="mx-auto grid max-w-sm grid-cols-4 gap-1">
      {countdown(cutoff, now + performance.now() - sync).map((unit) => (
        <div key={unit.label} className="rounded-xl border border-purple-800/60 bg-purple-950/40 py-2">
          <div className={"font-heading text-2xl " + unit.color}>{unit.value}</div>
          <div className="text-[9px] tracking-wide text-purple-200">{unit.label}</div>
        </div>
      ))}
    </div>
  );
}
function Success({ estimate }: { estimate: string }) {
  const suffix = Number(estimate.slice(-2));
  const noun = estimate === "1" ? "participare" : suffix === 0 || suffix >= 20 ? "de participări" : "participări";
  return (
    <div className="space-y-5 py-5" role="status">
      <h2 className="text-xl font-bold text-amber-200">Am înregistrat răspunsul tău! 🎄</h2>
      <p className="break-words">
        Estimarea ta — {estimate} {noun}.
      </p>
      <p>Pe 26 decembrie anunțăm câștigătorii. Urmărește-ne ca să afli dacă ai câștigat!</p>
      <div className="flex flex-wrap justify-center gap-2">
        {social.slice(0, 3).map(([name, , icon], i) => (
          <a
            key={name}
            href={urls[i]}
            target="_blank"
            rel="noreferrer"
            className={
              "flex items-center gap-2 rounded-full px-4 py-3 font-semibold text-white [&>svg]:size-5 " +
              ["bg-gradient-to-tr from-rose-700 to-purple-700", "bg-black ring-1 ring-white/40", "bg-blue-700"][i]
            }
          >
            {icon}
            {name}
          </a>
        ))}
      </div>
      <p className="text-purple-200">Rezultatele vor apărea și aici.</p>
    </div>
  );
}
const help = {
  instagram: "De exemplu, @ana.quiz. Verifică numele de utilizator din profil, nu numele afișat.",
  tiktok: "De exemplu, @ana_quiz. Verifică identificatorul cu @ din profil, nu porecla.",
  facebook:
    "În adresa personalizată facebook.com/ana.quiz, numele este ana.quiz. Dacă vezi doar profile.php?id=… sau nu ai un nume de utilizator, alege Instagram sau TikTok.",
};
function Form({ preview, onSuccess }: { preview: boolean; onSuccess: (estimate: string) => void }) {
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [handle, setHandle] = useState(""),
    [estimate, setEstimate] = useState("");
  const [accepted, setAccepted] = useState(false),
    [optIn, setOptIn] = useState(false);
  const [review, setReview] = useState(false),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState({ field: "", message: "" });
  const receipt = useRef(""),
    lock = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (review) button.current?.focus();
  }, [review]);
  function fail(field: string, message: string) {
    setError({ field, message });
    document.getElementById(field)?.focus();
  }
  async function submit() {
    if (lock.current) return;
    const user = identity(platform, handle);
    if (!user) return fail("account", "Verifică numele unic de utilizator. Fără spații, adresă web sau e-mail.");
    const parsed = positive.safeParse(estimate);
    if (!parsed.success) return fail("guess", "Introdu un număr întreg pozitiv, de cel mult 32 de cifre.");
    if (!accepted) return fail("accept", "Citește și acceptă regulamentul concursului pentru a participa.");
    setError({ field: "", message: "" });
    if (!review) return setReview(true);
    lock.current = true;
    setBusy(true);
    try {
      if (!preview) {
        receipt.current ||= crypto.randomUUID();
        const body = {
          platform,
          handle,
          estimate,
          accepted,
          optIn,
          source: firstSource,
          receipt: receipt.current,
          version,
        };
        const res = await fetch("/api/christmas", {
          method: "POST",
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(15000),
        });
        const result = await res.json();
        if (!res.ok || !result.accepted) return fail("place", result.message ?? "Reîncearcă.");
      }
      onSuccess(parsed.data);
    } catch {
      fail("place", "Nu am primit confirmarea. Reîncearcă fără modificări sau scrie la contact@transilvaniatrivia.ro.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const invalid = (id: string) => ({
    "aria-invalid": error.field === id,
    "aria-describedby": error.field === id ? "entry-error" : undefined,
  });
  return (
    <form
      className="space-y-4 text-left text-sm"
      autoComplete="off"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {review ? (
        <div className="space-y-2 rounded-xl border border-amber-300/40 p-4">
          <h3 className="text-base font-bold text-amber-200">Verifică înainte de trimitere</h3>
          <p className="break-all">
            {names[platform]} · @{identity(platform, handle)?.handle}
          </p>
          <p className="break-all">
            Estimarea ta — <strong>{positive.parse(estimate)}</strong>
          </p>
          <p>Publicarea numelui complet · {optIn ? "Da, cu reconfirmare" : "Nu"}</p>
          <button
            className="py-2 text-amber-200 underline"
            type="button"
            disabled={busy}
            onClick={() => {
              setReview(false);
              setError({ field: "", message: "" });
            }}
          >
            Modifică
          </button>
        </div>
      ) : (
        <>
          <fieldset>
            <legend className="mb-2 font-semibold">Platforma ta</legend>
            <div className="grid grid-cols-3 gap-1">
              {platforms.map((p) => (
                <label key={p} className="cursor-pointer">
                  <input
                    type="radio"
                    name="platform"
                    className="peer sr-only"
                    checked={platform === p}
                    onChange={() => setPlatform(p)}
                  />
                  <span className="block rounded-xl border border-purple-500/40 py-3 text-center text-xs peer-checked:border-amber-300 peer-checked:bg-amber-300/15 peer-checked:text-amber-200 peer-focus-visible:outline sm:text-sm">
                    {names[p]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-1.5">
            <label htmlFor="account" className="font-semibold">
              Numele tău de utilizator
            </label>
            <input
              id="account"
              className={fields}
              {...invalid("account")}
              required
              autoCapitalize="none"
              spellCheck={false}
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
            />
            <p className="text-purple-200">
              Folosește contul de pe care ne poți trimite un mesaj privat. {help[platform]}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="guess" className="font-semibold">
              Estimarea ta
            </label>
            <input
              id="guess"
              type="text"
              inputMode="numeric"
              className={fields}
              {...invalid("guess")}
              required
              value={estimate}
              onChange={(e) => setEstimate(e.target.value)}
            />
          </div>
          <Rules />
          <label className="flex items-start gap-3">
            <input
              id="accept"
              {...invalid("accept")}
              className="mt-1 size-5 shrink-0 accent-amber-400"
              type="checkbox"
              required
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />
            {declaration}
          </label>
          <div className="space-y-1.5">
            <label className="flex items-start gap-3">
              <input
                className="mt-1 size-5 shrink-0 accent-amber-400"
                type="checkbox"
                checked={optIn}
                aria-describedby="publication-help"
                onChange={(e) => setOptIn(e.target.checked)}
              />
              {consent}
            </label>
            <p id="publication-help" className="pl-8 text-purple-200">
              <strong>Opțional.</strong> Poți câștiga și fără acordul privind publicarea numelui de utilizator. Îl poți
              retrage oricând prin mesaj privat sau e-mail.
            </p>
          </div>
        </>
      )}
      <p className="text-purple-100">
        Poți participa o singură dată, indiferent de platformă. După trimitere, estimarea nu mai poate fi schimbată.
      </p>
      {error.message && (
        <p id="entry-error" role="alert" className="font-semibold text-rose-200">
          {error.message}
        </p>
      )}
      <button id="place" type="submit" ref={button} className={primary} aria-disabled={busy}>
        {busy ? "Se trimite…" : review ? "Plasează pariul" : "Verifică răspunsul"}
      </button>
    </form>
  );
}
function Results({ data }: { data: PublicStatus }) {
  const text = {
    disabled: data.incident ? "Înscrierile sunt suspendate." : "Concursul nu este activ.",
    scheduled: "Înscrierile încep pe 23 decembrie 2026 la ora 17:50.",
    closed: "Înscrierile s-au încheiat. Pregătim rezultatele.",
    provisional: "Rezultate provizorii",
    final: "Rezultate finale",
    archived: "Concurs încheiat",
    open: "Înscrierile s-au încheiat.",
  };
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-bold">{text[data.phase]}</h2>
      {data.reference && <p className="break-words text-lg text-amber-200">Răspunsul corect — {data.reference}</p>}
      {data.updated && <p>Publicat pe {stamp(data.final ?? data.updated)} · ora României</p>}
      {data.phase === "provisional" && (
        <p>
          Dacă te recunoști, scrie-ne din contul înscris în 48 de ore de la anunțul tău. Dacă nu poți trimite mesaj
          privat, folosește e-mailul.
        </p>
      )}
      {data.winners?.map((w) => (
        <article key={w.place} className="space-y-1 rounded-xl bg-purple-950/60 p-4 text-left">
          <h3 className="break-words font-bold text-amber-200">
            {w.place}. {names[w.platform]} · @{w.handle}
          </h3>
          <p className="break-words">
            Estimare — {w.estimate} · {w.award}
          </p>
          <p className="text-sm text-purple-200">
            Anunț · {stamp(w.published)}
            <br />
            Termen · {stamp(w.deadline)}
          </p>
        </article>
      ))}
      {data.winners?.length === 0 && <p>Nu există candidați publicați.</p>}
      {data.final && !data.winners && <p>Perioada de afișare a rezultatelor individuale s-a încheiat.</p>}
      <Rules />
    </section>
  );
}
export function ChristmasPage({
  data,
  preview = false,
  open,
}: {
  data: PublicStatus & { sync: number };
  preview?: boolean;
  open: boolean;
}) {
  const [done, setDone] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (done) panel.current?.focus();
  }, [done]);
  useEffect(() => {
    // Drop any confirmation restored by the browser's back/forward cache on a shared device.
    const clear = () => setDone("");
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, []);
  return (
    <div className="mx-auto w-full max-w-xl px-2 py-4 text-center text-purple-50 sm:py-8">
      <a href={"/" + tag} className="inline-block">
        <SiteLogo src="/logo-christmas.webp" width={128} height={128} className="mx-auto" />
      </a>
      <h1 className="mb-2 font-heading text-3xl text-gold-gradient sm:text-5xl">Pariul de Crăciun</h1>
      <div
        ref={panel}
        tabIndex={-1}
        className="space-y-5 rounded-3xl border border-amber-300/35 bg-[#10061e]/95 p-4 shadow-xl sm:p-7"
      >
        {data.incident && (
          <p role="status" className="break-words text-amber-100">
            {data.incident}
          </p>
        )}
        {done && open ? (
          <Success estimate={done} />
        ) : !open ? (
          <Results data={data} />
        ) : (
          <>
            <p className="text-sm text-amber-100">
              Cele mai apropiate 5 estimări câștigă fiecare câte o intrare gratuită la Transilvania Trivia!
            </p>
            <div className="space-y-2">
              <h2 className="text-lg font-bold leading-snug sm:text-xl">
                Câte participări am înregistrat, în total, la cele 11 ediții Transilvania Trivia din 2026?
              </h2>
              <p className="text-sm text-purple-200">Dacă ai venit la 5 ediții, te-am numărat de 5 ori.</p>
            </div>
            <p className="rounded-xl border border-rose-400/30 bg-[#58132d]/60 p-3 text-sm">
              <strong className="text-amber-200">Indiciu</strong> - La ultima ediție au jucat 17 echipe. O echipă poate
              avea între 1 și 6 jucători.
            </p>
            <p className="text-sm">Participarea este gratuită. Ai timp până pe 25 decembrie, ora 23:59.</p>
            <Clock now={data.now} sync={data.sync} />
            {data.count !== undefined && data.count >= 25 && (
              <p className="text-sm text-purple-200">{data.count} înscrieri înregistrate</p>
            )}
            <Form preview={preview} onSuccess={setDone} />
          </>
        )}
      </div>
      <a className="mt-5 inline-block text-sm text-purple-200 underline" href="mailto:contact@transilvaniatrivia.ro">
        contact@transilvaniatrivia.ro
      </a>
    </div>
  );
}
export function CampaignPreview() {
  const [fixture] = useState({ phase: "open" as const, now: opens + 600000, sync: performance.now(), count: 32 });
  return <ChristmasPage data={fixture} open preview />;
}
export default function Christmas() {
  const { data, open, error, refetch } = useCampaign();
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,#461433,#160927_42%,#080312)] text-center text-purple-100">
      {data ? (
        <ChristmasPage data={data} open={open} />
      ) : error ? (
        <button className="my-12 underline" onClick={() => refetch()}>
          Pagina nu s-a încărcat. Reîncearcă
        </button>
      ) : (
        <p className="p-10" role="status">
          Se încarcă…
        </p>
      )}
    </main>
  );
}
