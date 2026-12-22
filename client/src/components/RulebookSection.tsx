import { useEffect } from "react";
import { t } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { ArrowRight, BookOpen, ChevronDown } from "lucide-react";

interface RegistrationInvitationProps {
  eventDate?: Date;
  waitlistOnly: boolean;
  onRegisterClick: () => void;
}

function RegistrationInvitation({ eventDate, waitlistOnly, onRegisterClick }: RegistrationInvitationProps) {
  const now = useNow();
  if (!eventDate || +eventDate <= now) return null;
  return (
    <div className="mt-10 flex flex-col items-center gap-4 text-center sm:flex-row sm:justify-between sm:text-left">
      <div>
        <h3 className="font-heading text-2xl tracking-wide text-gold-gradient">{t("Gata de primul quiz?")}</h3>
        <p className="mt-1 text-sm text-purple-200/90">{t("Adună-ți prietenii și hai la următoarea ediție!")}</p>
      </div>
      <Button type="button" onClick={onRegisterClick}
        className="gold-btn h-auto min-h-12 max-w-full shrink-0 whitespace-normal rounded-full px-6 py-3 font-heading text-base tracking-wider">
        {waitlistOnly ? t("Intră pe lista de așteptare") : t("Înscrie-ți echipa")}
        <ArrowRight aria-hidden="true" />
      </Button>
    </div>
  );
}

export default function RulebookSection(props: RegistrationInvitationProps) {
  useEffect(() => {
    if (location.hash === "#pariul") {
      document.getElementById("pariul")?.scrollIntoView({ block: "start" });
    }
    if (location.hash === "#season-rules") {
      const details = document.querySelector<HTMLDetailsElement>("#season-rules");
      if (details) {
        details.open = true;
        details.scrollIntoView({block:"start"});
      }
    }
  }, []);
  const rounds = [
    {
      number: "1",
      name: t("Cultură Generală"),
      questions: t("10 Întrebări"),
      points: t("1 punct / răspuns corect"),
      desc: t("Întrebări diverse de încălzire din științe, geografie, istorie și multe altele."),
    },
    {
      number: "2",
      name: t("Ghicește Legătura"),
      questions: t("10 legături"),
      points: t("1 punct / răspuns corect"),
      desc: t("Veți primi 3 imagini pe ecran, iar voi trebuie să ghiciți legătura dintre ele. Uneori o serie de imagini poate avea mai multe legături valide. Dacă echipa ta găsește o variantă inedită care s-ar putea potrivi, vom recurge la un vot democratic. Dacă cel puțin jumătate din echipe sunt de acord, veți primi punctul."),
    },
    {
      number: "3",
      name: t("Ghicește Melodia"),
      questions: t("10 melodii"),
      points: t("0,5/melodie & 0,5/artist"),
      desc: t("Recunoaște numele melodiei și artistul pentru 10 piese din genuri și perioade muzicale variate.") + " " + t("Dacă piesa are mai mulți artiști, este suficient să numiți unul."),
    },
    {
      number: "4",
      name: t("Runda Surpriză"),
      questions: t("10 Întrebări"),
      points: t("1 punct / răspuns corect"),
      desc: t("Pentru a afla categoria rundei, rezolvă alături de echipă cele 5 jocuri din meniul de jocuri."),
    },
    {
      number: "5",
      name: t("Runda Aleasă"),
      questions: t("10 Întrebări"),
      points: t("1 punct / răspuns corect"),
      desc: t("Tema se stabilește la finalul ediției precedente."),
    },
  ];

  return (
    <section id="rulebook" className="py-12 md:py-16 px-4 sm:px-6 lg:px-8 relative">
      <div className="max-w-5xl mx-auto">

        {/* Section Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-purple-950/80 border border-purple-600/40 text-[10px] sm:text-xs font-semibold uppercase tracking-[0.2em] text-purple-300 mb-3 shadow-[0_0_15px_rgba(168,85,247,0.2)]">
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
             {t("Desfășurare & Mecanici")} </div>
          <h2 className="text-3xl sm:text-5xl font-heading tracking-widest text-gold-gradient">
             {t("Cum se joacă?")} </h2>
        </div>
          <div className="space-y-8">
            <ol className="grid grid-cols-1 gap-4">
              {rounds.map((round) => (
                <li
                  key={round.number}
                  className="p-1 rounded-2xl bg-purple-950/20 border border-purple-800/40 hover:border-amber-400/40 transition-all shadow-md"
                >
                  <div className="p-5 rounded-xl bg-[#0f041e] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">

                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-600 text-purple-950 font-heading font-bold flex items-center justify-center shadow flex-shrink-0">
                        <span className="text-xl">R{round.number}</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mt-1">
                          <h3 className="font-heading text-lg text-white tracking-wide">{round.name}</h3>
                          <Badge className="bg-amber-500/20 text-amber-300 border-amber-400/30 text-[10px]">
                            {t("JOKER APLICABIL")}
                          </Badge>
                        </div>
                        <p className="text-xs text-purple-300/80 mt-1 leading-relaxed">{round.desc}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 self-end md:self-center font-mono text-xs md:shrink-0">
                      <span className="text-purple-300">{round.questions}</span>
                      <span className="text-amber-400 font-bold">|</span>
                      <span className="text-amber-300 font-bold">{round.points}</span>
                    </div>

                  </div>
                </li>
              ))}
            </ol>

            {/* Mechanics Cards in the same tab */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
              {/* Joker Card */}
              <div className="p-2 rounded-[2rem] bg-gradient-to-b from-amber-500/15 via-purple-900/10 to-amber-500/5 ring-1 ring-amber-400/30 shadow-xl">
                <div className="p-6 rounded-[calc(2rem-0.5rem)] bg-[#0e041d] h-full flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-2xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center text-2xl mb-4">
                      🃏
                    </div>
                    <h3 className="text-xl font-heading text-gold-gradient tracking-wide mb-2">
                       {t("CARDUL JOKER")} </h3>
                    <div className="space-y-2 text-sm leading-relaxed text-purple-200/90">
                      <p>{t("Puteți folosi Jokerul o singură dată, în oricare dintre cele cinci runde. Înainte de prima întrebare a rundei, notați pe card runda aleasă și câte puncte credeți că veți obține.")}</p>
                      <p>{t("Dacă obțineți cel puțin câte puncte ați estimat, primiți ca bonus numărul de puncte estimat. Dacă obțineți mai puține, păstrați punctele câștigate în rundă, fără bonus.")}</p>
                    </div>
                    <div className="mt-4 space-y-2 rounded-xl border border-purple-800/40 bg-purple-950/60 p-3 text-xs leading-relaxed text-purple-300">
                      <p><strong className="text-amber-300">{t("Exemplu")}</strong> — {t("Ați estimat 7 puncte și ați obținut 8. Cu bonusul de 7 puncte, aveți 15 puncte în rundă.")}</p>
                      <p><strong className="text-amber-300">{t("Caz special")}</strong> — {t("Dacă estimați 10 puncte și obțineți 10, primiți 20 de puncte bonus, pentru un total de 30 în rundă.")}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Final Gamble */}
              <div id="pariul" className="scroll-mt-[100px] p-2 rounded-[2rem] bg-purple-950/20 ring-1 ring-purple-500/30 shadow-xl">
                <div className="p-6 rounded-[calc(2rem-0.5rem)] bg-[#0e041d] h-full flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-2xl mb-4">
                      🎲
                    </div>
                    <h3 className="text-xl font-heading text-purple-200 tracking-wide mb-2">
                       {t("PARIUL")} </h3>
                    <div className="space-y-2 text-sm leading-relaxed text-purple-200/90">
                      <p>{t("După cele cinci runde urmează o întrebare bonus de dificultate ridicată, cu patru variante de răspuns (A, B, C și D). Alegeți o miză între 2 și 20 de puncte din punctele acumulate de echipă.")}</p>
                      <p>{t("Dacă răspundeți corect, miza se adaugă la punctajul echipei. Dacă greșiți, miza se scade din punctaj.")}</p>
                    </div>
                    <div className="mt-4 space-y-2 rounded-xl border border-purple-800/40 bg-purple-950/60 p-3 text-xs leading-relaxed text-purple-300">
                      <p><strong className="text-amber-300">{t("Exemplu")}</strong> — {t("Aveți 50 de puncte și pariați 10. Cu un răspuns corect ajungeți la 60 de puncte. Cu un răspuns greșit rămâneți cu 40.")}</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <h3 className="mt-14 mb-5 text-3xl font-heading tracking-wide text-gold-gradient">{t("Bine de știut")}</h3>
          <div className="divide-y divide-purple-800/50 rounded-3xl border border-purple-800/40 bg-purple-950/20 px-5 sm:px-8">
            {[
              [t("Echipe și înscrieri"), <li>{t("Înscrieți între 1 și 6 persoane, ca invitați sau prin căpitanul echipei. Un loc pe lista de așteptare necesită confirmarea organizatorului.")}</li>],
              [t("Desfășurarea quizului"), <>
                <li className="-ml-5 list-none">
                  <ol className="flex flex-col gap-2 rounded-xl border border-purple-800/40 bg-purple-950/50 p-4 text-sm text-purple-100 lg:flex-row lg:items-center lg:justify-between">
                    {[t("Rundele 1–3"), t("Pauză de 15 minute"), t("Rundele 4–5"), t("Pauză de 10 minute"), t("Pariul"), t("Premiere")].map((step, index) => (
                      <li key={step} className="flex items-center gap-2 first:pl-6 lg:first:pl-0">
                        {index > 0 && <ArrowRight aria-hidden="true" className="size-4 shrink-0 rotate-90 text-amber-400 lg:rotate-0" />}
                        {index === 4 ? <a href="#pariul" className="text-amber-300 underline underline-offset-4">{step}</a> : step}
                      </li>
                    ))}
                  </ol>
                </li>
                <li><strong className="text-purple-100">{t("Verificarea Răspunsurilor:")}</strong>  {t("La finalul fiecărei runde, echipele fac schimb de foi în sensul acelor de ceasornic. Colegii de la masa alăturată vor verifica răspunsurile și vor calcula punctajul rundei, după care foile se returnează la echipa inițială.")}</li>
                <li>{t("După fiecare pauză afișăm clasamentul parțial actualizat.")}</li>
              </>],
              [t("Punctaj și departajare"), <>
                <li>{t("Un răspuns greșit valorează 0 puncte. Răspunsurile parțial corecte pot primi fracțiuni de punct.")}</li>
                <li>{t("Dacă două sau mai multe echipe sunt la egalitate pentru un loc pe podium sau pentru ultimul loc, departajarea se face printr-o întrebare de estimare numerică. Câștigă echipa cu răspunsul cel mai apropiat de valoarea corectă.")}</li>
                <li>{t("Dacă mai multe echipe sunt la fel de aproape și au cele mai bune estimări, doar ele continuă cu câte o întrebare suplimentară. Prima echipă care se apropie cel mai mult de răspunsul corect, fără egalitate, câștigă departajarea. Punctajele ediției rămân neschimbate.")}</li>
              </>],
              [t("Telefoane și fair-play"), <>
                <li>{t("În timpul rundelor, nu folosiți telefoane, ceasuri inteligente, Shazam sau alte surse externe de informații. Dacă trebuie să răspundeți la un apel sau la un mesaj urgent, vă rugăm să nu o faceți la masa de joc.")}</li>
                <li>{t("La Pariu, toate telefoanele se pun în mijlocul mesei înainte de citirea întrebării. Le puteți lua înapoi imediat ce echipa voastră a predat răspunsul.")}</li>
                <li><strong className="text-purple-100">{t("Prima abatere:")}</strong> {t("Echipa primește un avertisment.")}</li>
                <li><strong className="text-purple-100">{t("A doua abatere:")}</strong> {t("Echipa pierde toate punctele din runda curentă.")}</li>
                <li><strong className="text-purple-100">{t("A treia abatere:")}</strong> {t("Echipa pierde toate punctele din ediția respectivă.")}</li>
                <li><strong className="text-red-300">{t("Trișatul la Pariu:")}</strong> {t("Echipa pierde imediat toate punctele din ediția respectivă, indiferent de avertismentele anterioare. Nu poate alege tema pentru ediția următoare. În locul ei, alege echipa de pe penultimul loc.")}</li>
              </>],
              [t("Runda Aleasă"), <>
                <li>{t("Imediat după quiz, echipa de pe ultimul loc propune, la fața locului, tema pentru ediția următoare. Tema trebuie stabilită în aceeași seară, la încheierea quizului. Nu se poate repeta o temă deja folosită la Runda Aleasă în același sezon.")}</li>
                <li>{t("Quizmasterul are ultimul cuvânt. Dacă prima propunere nu este acceptată, echipa și quizmasterul discută alte variante până când stabilesc tema. Dacă echipa nu propune nicio temă, aleg organizatorii.")}</li>
                <li>{t("Anunțăm tema pe loc, în fața tuturor, imediat ce a fost stabilită.")}</li>
                <li className="text-sm text-purple-300">{t("Pentru excepția în caz de trișat la Pariu, vedeți „Telefoane și fair-play”.")}</li>
              </>],
              [t("Clasamentul sezonului"), <li className="list-none -ml-5 space-y-4">
                <p>{t("În sezonul 1 se adună punctele obținute la toate cele 15 ediții. Puteți intra în competiție oricând, fără un număr minim de participări. Pentru a câștiga jackpotul de 1.000 de lei, echipa trebuie să fie prezentă la ultima ediție a sezonului. O echipă absentă pierde dreptul la premiu. Jackpotul se acordă unei singure echipe, la finalul serii.")}</p>
                <p>{t("Clasamentul afișează rezultatele publicate. O liniuță indică absența, iar 0 este un scor valid. Echipele cu punctaje egale împart același loc în clasamentul pe puncte.")}</p>
                <p>{t("Titlul și jackpotul revin echipei prezente la ultima ediție care are cel mai mare punctaj cumulat. Dacă liderul lipsește, se trece în ordinea clasamentului peste toate echipele absente. Dacă la cel mai mare punctaj dintre echipele prezente se află o singură echipă, aceasta câștigă direct. Dacă sunt mai multe, acestea joacă Duelul Campionilor.")}</p>
                <h4 className="pt-2 font-heading text-xl tracking-wide text-amber-300">{t("Duelul Campionilor")}</h4>
                <p>{t("Echipele răspund la toate cele cinci întrebări numerice, din cinci categorii diferite. Au câte 30 de secunde pentru fiecare întrebare și predau răspunsurile în scris, simultan. Nu se folosesc Jokerul sau Pariul.")}</p>
                <p>{t("La fiecare întrebare, estimarea cea mai apropiată de valoarea corectă aduce un punct. Dacă mai multe echipe sunt la fel de aproape și au cele mai bune estimări, fiecare primește câte un punct. De exemplu, dacă răspunsul corect este 1.000, iar cele mai apropiate estimări sunt 990 și 1.010, ambele echipe primesc câte un punct.")}</p>
                <p>{t("După cele cinci întrebări, câștigă echipa cu cele mai multe puncte în duel. Dacă mai multe echipe împart primul loc în duel, doar acestea continuă cu întrebări numerice suplimentare, câte una pe rând, în aceleași condiții. La fiecare întrebare, dacă o singură echipă este cea mai aproape, câștigă imediat. Dacă mai multe echipe sunt la egalitate pentru cea mai bună estimare, fiecare primește câte un punct și doar ele continuă. Departajarea se repetă până când rămâne o singură câștigătoare.")}</p>
                <p>{t("O echipă absentă pierde prin neprezentare și primește zero puncte în duel. Duelul nu se reprogramează. Punctele din duel nu modifică totalurile sezonului. Jackpotul nu se împarte.")}</p>
              </li>],
              [t("Premii"), <li>{t("Premiile ediției sunt prezentate în secțiunea")} <a href="#prizes" className="text-amber-300 underline underline-offset-4">{t("Premii & Locație")}</a>.</li>],
            ].map(([title, body]) => (
              <details key={String(title)} id={title === t("Clasamentul sezonului") ? "season-rules" : undefined} className="group scroll-mt-[100px]">
                <summary className="flex cursor-pointer items-center justify-between gap-3 py-5 font-heading text-lg tracking-wide text-purple-100 hover:text-amber-300 [&::-webkit-details-marker]:hidden">
                  {title}<ChevronDown className="h-5 w-5 shrink-0 text-amber-400 group-open:rotate-180" />
                </summary>
                <ul className="list-disc space-y-3 pb-6 pl-5 text-sm leading-relaxed text-purple-200/90 marker:text-amber-400 sm:text-base">{body}</ul>
              </details>
            ))}
          </div>
          <RegistrationInvitation {...props} />
      </div>
    </section>
  );
}
