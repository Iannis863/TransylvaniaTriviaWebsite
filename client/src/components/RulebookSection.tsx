import { useEffect } from "react";
import { t } from "@/lib/i18n";
import { Badge } from "@/components/ui/badge";
import { BookOpen, ChevronDown } from "lucide-react";

export default function RulebookSection() {
  useEffect(() => {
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
      jokerEligible: true,
      hasJokerBadge: true,
    },
    {
      number: "2",
      name: t("Ghicește Legătura"),
      questions: t("10 legături"),
      points: t("1 punct / răspuns corect"),
      desc: t("Veți primi 3 imagini pe ecran, iar voi trebuie să ghiciți legătura dintre ele. Uneori o serie de imagini poate avea mai multe legături valide. Dacă echipa ta găsește o variantă inedită care s-ar putea potrivi, vom recurge la un vot democratic. Dacă cel puțin jumătate din echipe sunt de acord, veți primi punctul."),
      jokerEligible: true,
      hasJokerBadge: true,
    },
    {
      number: "3",
      name: t("Ghicește Melodia"),
      questions: t("10 melodii"),
      points: t("0,5/melodie & 0,5/artist"),
      desc: t("Recunoaște numele melodiei și artistul pentru 10 piese din genuri și perioade muzicale variate.") + " " + t("Dacă piesa are mai mulți artiști, este suficient să numiți unul."),
      jokerEligible: true,
      hasJokerBadge: true,
    },
    {
      number: "4",
      name: t("Runda Surpriză"),
      questions: t("10 Întrebări"),
      points: t("1 punct / răspuns corect"),
      desc: t("Pentru a afla categoria rundei, rezolvă alături de echipă cele 5 jocuri din meniul de jocuri."),
      jokerEligible: true,
      hasJokerBadge: true,
    },
    {
      number: "5",
      name: t("Runda Aleasă"),
      questions: t("10 Întrebări"),
      points: t("1 punct / răspuns corect"),
      desc: t("Această rundă este aleasă de echipa care s-a clasat pe ultimul loc la ediția precedentă."),
      jokerEligible: true,
      hasJokerBadge: true,
    },
    {
      number: "P",
      name: t("Pariul"),
      questions: t("1 Întrebare Bonus"),
      points: t("Pariu (2 - 20 puncte)"),
      desc: t("Întrebare de dificultate ridicată cu 4 variante de răspuns."),
      jokerEligible: false,
      hasJokerBadge: false,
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
            <div className="grid grid-cols-1 gap-4">
              {rounds.map((round) => (
                <div
                  key={round.number}
                  className="p-1 rounded-2xl bg-purple-950/20 border border-purple-800/40 hover:border-amber-400/40 transition-all shadow-md"
                >
                  <div className="p-5 rounded-xl bg-[#0f041e] flex flex-col md:flex-row items-start md:items-center justify-between gap-4">

                    <div className="flex items-start gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-amber-400 to-amber-600 text-purple-950 font-heading font-bold flex items-center justify-center shadow flex-shrink-0">
                        <span className={round.number === "P" ? "text-3xl" : "text-xl"}>
                          {round.number === "P" ? "P" : `R${round.number}`}
                        </span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap mt-1">
                          <h3 className="font-heading text-lg text-white tracking-wide">{round.name}</h3>
                          {round.hasJokerBadge && (
                            round.jokerEligible ? (
                              <Badge className="bg-amber-500/20 text-amber-300 border-amber-400/30 text-[10px]">
                                 {t("JOKER APLICABIL")} </Badge>
                            ) : (
                              <Badge variant="outline" className="text-purple-300 text-[10px]">
                                 {t("FĂRĂ JOKER")} </Badge>
                            )
                          )}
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
                </div>
              ))}
            </div>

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
                    <p className="text-xs text-purple-200/80 leading-relaxed space-y-2">
                       {t("Poți folosi cardul Joker la începutul oricăreia dintre cele 5 runde (dar")} <strong className="text-amber-300">{t("înainte ca întrebările să înceapă")}</strong>{t("). Pe Joker, alegi runda și prezici câte puncte vei face (de ex. 7 puncte).")} </p>
                    <div className="mt-4 p-3 rounded-xl bg-purple-950/60 border border-purple-800/40 text-[11px] text-amber-300 font-medium space-y-2">
                      <p>{t("⚡ Dacă faci cel puțin numărul prezis (x), mai primești încă x puncte. Dacă nu atingi numărul de puncte prezis, nu primești niciun punct bonus.")}</p>
                      <p className="text-emerald-400 font-bold">{t("✨ Dacă prezici 10 și reușești să aduni 10 puncte, punctajul se triplează (primești 20 de puncte bonus)!")}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Final Gamble */}
              <div className="p-2 rounded-[2rem] bg-purple-950/20 ring-1 ring-purple-500/30 shadow-xl">
                <div className="p-6 rounded-[calc(2rem-0.5rem)] bg-[#0e041d] h-full flex flex-col justify-between">
                  <div>
                    <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-2xl mb-4">
                      🎲
                    </div>
                    <h3 className="text-xl font-heading text-purple-200 tracking-wide mb-2">
                       {t("PARIUL")} </h3>
                    <p className="text-xs text-purple-200/80 leading-relaxed">
                       {t("După cele 5 runde, urmează o întrebare bonus mult mai dificilă, cu 4 variante de răspuns (A, B, C, D). Poți paria între 2 și 20 de puncte din punctele acumulate pe parcursul celor 5 runde.")} </p>
                    <div className="mt-4 p-3 rounded-xl bg-purple-950/60 border border-purple-800/40 text-[11px] text-purple-300 font-medium">
                       {t("⚠️ Dacă răspunzi corect, miza pariată se dublează! Dacă greșești, pierzi tot ce ai pariat. Ai grijă!")} </div>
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
                <li><strong className="text-purple-100">{t("Verificarea Răspunsurilor:")}</strong>  {t("La finalul fiecărei runde, echipele fac schimb de foi în sensul acelor de ceasornic. Colegii de la masa alăturată vor verifica răspunsurile și vor calcula punctajul rundei, după care foile se returnează la echipa inițială.")}</li>
                <li><strong className="text-purple-100">{t("Pauzele:")}</strong>  {t("Avem două pauze de realimentare. Prima este de 15 minute, imediat după Runda 3. A doua pauză este de 10 minute, fix înaintea Pariului. La revenirea din pauze vom afișa mereu clasamentul parțial la zi, astfel încât să știți exact cum stați (și cât puteți paria).")}</li>
              </>],
              [t("Punctaj și departajare"), <>
                <li>{t("Un răspuns greșit valorează 0 puncte. Răspunsurile parțial corecte pot primi fracțiuni de punct.")}</li>
                <li>{t("Într-o ediție, dacă egalitatea afectează podiumul sau ultimul loc, echipele răspund la o singură întrebare de estimare numerică. Câștigă echipa cu răspunsul cel mai apropiat de valoarea corectă. Punctajele ediției rămân neschimbate.")}</li>
              </>],
              [t("Telefoane și fair-play"), <>
                <li>{t("Susținem jocul corect. Utilizarea telefoanelor, a ceasurilor inteligente, a aplicației Shazam sau a oricărei surse externe de informații în timpul rundelor este")} <strong>{t("strict interzisă")}</strong>.</li>
                <li><strong className="text-purple-100">{t("Prima abatere:")}</strong>  {t("Echipa primește un avertisment clar.")}</li>
                <li><strong className="text-purple-100">{t("A doua abatere:")}</strong>  {t("Echipa este penalizată cu pierderea")} <span className="text-red-400 font-bold">{t("tuturor punctelor")}</span>  {t("din runda curentă.")}</li>
                <li><strong className="text-purple-100">{t("A treia abatere:")}</strong>  {t("Pierderea")} <span className="text-red-400 font-bold">{t("tuturor punctelor adunate în acel quiz")}</span>  {t("(descalificare de facto).")}</li>
                <li><strong className="text-red-300">{t("Trișatul la Pariu:")}</strong>  {t("Dacă sunteți prinși trișând la Pariu, pierdeți toate punctele din acea ediție. Deși veți avea 0 puncte și ați fi teoretic pe ultimul loc, NU veți primi dreptul de a alege tema pentru ediția viitoare; în schimb, penultima echipă o va alege!")}</li>
              </>],
              [t("Runda Aleasă"), <li>{t("Quizmasterul are ultimul cuvânt în privința temei propuse.")}</li>],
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
              [t("Premii"), <>
                <li><strong className="text-amber-400">{t("Locul 1:")}</strong>  {t("O sticlă de vin. Opțiunea fără alcool: limonade.")} <em>{t("Atenție!")}</em>  {t("Dacă unii membri optează pentru limonadă, restul membrilor (care preferă varianta cu alcool) vor primi câte un pahar de vin în loc de sticla întreagă.")}</li>
                <li><strong className="text-amber-400">{t("Locul 2:")}</strong>  {t("O găleată de beri. Opțiunea fără alcool: beri fără alcool.")}</li>
                <li><strong className="text-amber-400">{t("Locul 3:")}</strong>  {t("Shoturi. Opțiunea fără alcool: shoturi fără alcool sau pahare de suc.")}</li>
                <li><strong className="text-purple-100">{t("Detalii Premii:")}</strong>  {t("Echipele mai bine clasate pot alege premiile fără alcool oferite pentru locurile inferioare (de exemplu, echipa de pe locul 1 poate alege sucul oferit pentru locul 3). Echipele pot oricând să schimbe premiile între ele, de comun acord!")}</li>
              </>],
            ].map(([title, body]) => (
              <details key={String(title)} id={title === t("Clasamentul sezonului") ? "season-rules" : undefined} className="group scroll-mt-[100px]">
                <summary className="flex cursor-pointer items-center justify-between gap-3 py-5 font-heading text-lg tracking-wide text-purple-100 hover:text-amber-300 [&::-webkit-details-marker]:hidden">
                  {title}<ChevronDown className="h-5 w-5 shrink-0 text-amber-400 group-open:rotate-180" />
                </summary>
                <ul className="list-disc space-y-3 pb-6 pl-5 text-sm leading-relaxed text-purple-200/90 marker:text-amber-400 sm:text-base">{body}</ul>
              </details>
            ))}
          </div>
      </div>
    </section>
  );
}
