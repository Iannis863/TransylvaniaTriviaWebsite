> Document istoric. Înscrierile, lansarea, simularea și exportul au fost retrase. Folosește [procedura de închidere](priority-1.md).

# Pariul de Crăciun 2026 · Ghid pentru organizatori

Campania pornește dezactivată. Acest ghid nu conține răspunsul. Cele două persoane care organizează concursul răspund de verificare, comunicare și acordarea premiilor. Aplicația nu trimite mesaje.

## Simulare locală cu înscrieri de test

Pornește `PORT=3342 npm run dev:local -- --christmas` și deschide [pagina principală](http://127.0.0.1:3342/). Apasă **🎄 Pariul de Crăciun** și trimite un răspuns fictiv. Verifică înscrierea în [adminul simulării](http://127.0.0.1:3342/admin) → **Pariul de Crăciun** → **Reîncarcă**. Folosește parola locală din terminal. Contorul public apare la 25 de înscrieri neexcluse.

Ceasul concursului pornește pe 23 decembrie 2026 la ora 18:00 și avansează în timp real. Datele de test se pierd la repornire. Această opțiune este disponibilă exclusiv în programul local. În producție rămâne obligatorie programarea înainte de 17:50.

## Previzualizare fără salvare

1. Din proiect, pornește `PORT=3341 npm run dev:local` dacă serverul local nu rulează deja. Folosește [adminul local](http://127.0.0.1:3341/admin) și parola de test afișată în terminal.
2. Deschide **Pariul de Crăciun → Previzualizare activă**. Pe telefon, derulează orizontal bara de file. Formularul simulează ora 18:00 din 23 decembrie și 32 de înscrieri. Folosește date fictive. Închide și redeschide previzualizarea pentru o nouă încercare. Confirmarea este locală, fără scrieri, contorizare sau urmărire.
3. Verifică separat [pagina inactivă](http://127.0.0.1:3341/pariudecraciun) și [secțiunea 10](http://127.0.0.1:3341/pariudecraciun/regulament#date-personale). Previzualizarea fără PostgreSQL nu poate programa concursul.

## Înainte de lansare

- [ ] Verificați amândoi evidența celor 11 ediții și totalul real conform secțiunii 3. Păstrați totalul în afara codului, linkurilor, capturilor, mesajelor și jurnalelor. Închideți instrumentele de înregistrare a ecranului și a traficului.
- [ ] Confirmați identitatea și datele oficiale ale PFA, drepturile asupra siglei, materialelor și clipului, precum și dreptul de a acorda premiile la CinCin.
- [ ] Obțineți aprobarea încadrării concursului, a obligațiilor aplicabile, regulamentului v3, termenelor, condițiilor platformelor și informării de confidențialitate. Indiciul nu stabilește singur încadrarea. Verificați regiunile efective de procesare și stocare, furnizorii, copiile de siguranță, termenele, garanțiile de transfer și accesul limitat la cei doi organizatori. Opriți lansarea dacă documentul necesită modificări.
- [ ] Verificați primirea mesajelor de la persoane care nu vă urmăresc pe Instagram, TikTok și Messenger, inclusiv solicitările filtrate, plus adresa contact@transilvaniatrivia.ro. Verificați linkurile în afara contului. Linkul Facebook furnizat a deschis pagina Transilvania Trivia, Cluj-Napoca, în verificarea locală.
- [ ] După autorizarea separată a publicării codului, verificați inițializarea PostgreSQL la prima cerere API, conexiunea, accesul admin și execuția jobului zilnic protejat `/api/cron/notifications`. Schema include deja migrarea `migrations/0001_christmas_2026.sql`. Nu resetați baza. Verificați că ruta concursului nu era deja folosită de un eveniment personalizat.
- [ ] **Înainte de 23 decembrie 2026, 17:50, ora României**, deschideți `/admin` → **Pariul de Crăciun** în mediul autorizat. Verificați regulamentul și calendarul. Introduceți de două ori răspunsul privat, bifați confirmarea, apăsați **Blochează răspunsul și programează** și confirmați. Verificați **Programat** și **configurat și blocat** după reîncărcare. Blocarea este definitivă. Dacă ora a trecut, lăsați concursul inactiv și cereți un nou calendar aprobat în cod și regulament.
- [ ] La 17:50 verificați butonul și formularul fără înscriere de probă. Clipul este prevăzut la 18:00. Folosiți `/pariudecraciun?src=instagram`, `?src=tiktok` sau `?src=facebook` pe domeniul site-ului. Aceleași etichete funcționează pe pagina principală. Pentru un incident important folosiți suspendarea și reluarea cu explicație publică fără date personale. Termenul rămâne 25 decembrie, 23:59 inclusiv.

## De la clasament la premiu

1. Pe 26 decembrie, după ora 00:00, apăsați **Reîncarcă**. Verificați clasamentul, identitățile și eligibilitatea. La egalitate contează momentul de pe server, apoi ordinea de primire. Verificați manual orice asociere între conturi. Pentru un duplicat dovedit indicați numerele ambelor înscrieri și motivul. Păstrați prima validă. La uzurpare cereți întâi estimarea în privat, excludeți înscrierea neautorizată și corectați doar identificatori verificați. Documentați orice restabilire. Nu folosiți IP-ul, dispozitivul sau asemănarea numelor drept dovadă.
2. Confirmați lista și apăsați **Publicare provizorie**. Verificați pagina publică și termenele individuale. Anunțați manual pe toate cele trei platforme, cu identificatori mascați. Pentru fiecare candidat încercați contactul și marcați încercarea. Notați ora primului mesaj privat sau e-mail, inclusiv când îl citiți mai târziu. Termenul este de 48 de ore de la publicarea acelui candidat.
3. Confirmați în DM contul înscris și participarea personală. Nu cereți parole, coduri, documente, bani ori date bancare. Marcați separat orice reconfirmare explicită pentru publicarea numelui. La retragere apăsați **Retrage acordul și maschează**, verificați site-ul, eliminați numele din postări și confirmați operațiunea.
4. Verificați toate inboxurile înainte de respingerea pentru lipsa unui răspuns. Comunicați individual motivul și termenul de contestație de 48 de ore. Înregistrați imediat contestațiile. Răspundeți motivat în 3 zile lucrătoare de la primire, verificând calendarul aplicabil. Înregistrați soluția și eventualele rectificări. Nu includeți conversații sau date personale în motiv. Revedeți lista și publicați manual noile rezerve. Fiecare are propriile 48 de ore. După verificări și expirarea termenelor folosiți **Publicare finală**. Dacă s-au epuizat rezervele, pot fi mai puțin de cinci câștigători.
5. Pentru fiecare premiu, salvați instrucțiunea din contul câștigător, echipa, utilizarea personală sau transferul și ediția din 5, 12, 19 ori 26 ianuarie 2027. Nu colectați datele beneficiarului. Pentru anulare de organizator sau lipsă totală de locuri la validare documentați motivul și următoarea ediție disponibilă. Actualizați orice reprogramare înainte de expirare.
6. La CinCin verificați rezervarea confirmată separat, echipa, ediția și identificatorul câștigătorului. Apăsați **Marchează folosit** și verificați confirmarea înainte de a scădea 10 lei pentru o persoană. Mai multe premii distincte pot fi folosite de aceeași echipă. Reîncărcați la conflict. Nu există rezervare automată. Arhivați după folosire sau expirare documentată și soluționarea contestațiilor.

## Confidențialitate și închidere

- Păstrați CSV-ul privat numai dacă este necesar. Importați coloanele ca text pentru estimări lungi. Limitați accesul la copii, DM-uri, e-mailuri și fișiere temporare. Ștergeți-le când nu mai sunt necesare. Verificați și coșurile, arhivele, copiile sincronizate și politica de rotație a backupurilor. Reaplicați ștergerile la restaurare.
- La 30 de zile de la rezultatele finale, site-ul ascunde rezultatele individuale. Eliminați-le și din toate postările controlate și confirmați în admin. Programați această verificare și pentru campania arhivată.
- Verificați în admin ultima curățare și momentul ștergerii. Jobul zilnic începe ștergerea în ziua 89 pentru a respecta limita de 90 de zile. Dacă lipsește confirmarea, folosiți **Rulează curățarea** înainte de termen și verificați din nou. Rezolvați prompt cazurile rămase. Pentru o contestație deschisă sau un premiu valabil se păstrează doar datele necesare până la soluționare, folosire sau expirare. Ștergerea externă rămâne în sarcina organizatorilor.

## Texte sociale de completat după publicarea manuală

**Provizoriu** · Repetați rândul doar pentru candidații publicați. Pentru o rezervă nouă folosiți ora și termenul ei.

> 🎄 Pariul de Crăciun · Rezultate provizorii
>
> În 2026 am înregistrat [totalul publicat] participări la cele 11 ediții.
>
> [Loc] · [Platformă] · @[identificator mascat] · [estimare] · o intrare individuală gratuită de 10 lei
>
> Dacă te recunoști, scrie-ne în privat de pe contul înscris în 48 de ore de la anunțul tău pe site. Dacă nu ne poți trimite mesaj privat, scrie la contact@transilvaniatrivia.ro în același termen.
>
> Verifică ora anunțului și termenul tău pe https://www.transilvaniatrivia.ro/pariudecraciun

**Final** · Păstrați identificatorii mascați și în capturi. Nu copiați numele complet de pe site.

> 🎄 Pariul de Crăciun · Rezultate finale
>
> [Loc] · [Platformă] · @[identificator mascat] · [estimare] · o intrare individuală gratuită de 10 lei
>
> Felicitări câștigătorilor! Mulțumim tuturor pentru participare. 💜
>
> Detalii și regulament pe https://www.transilvaniatrivia.ro/pariudecraciun
