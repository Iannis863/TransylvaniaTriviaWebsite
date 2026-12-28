export const bookingKinds = ["confirmation", "waitlist", "reminder", "promotion", "headcount", "cancelled", "withdrawn", "rescheduled", "event-cancelled", "owner"] as const;
export const mailKinds = [...bookingKinds, "waitlist-admin", "promotion-admin", "password-reset", "welcome", "games-completed"] as const;
export const mailCatalog: Record<typeof mailKinds[number], [string, string, string]> = {
  confirmation: ["Confirmare", "Imediat la rezervarea unei mese. După ora 12:00 în ziua quizului include și detaliile de sosire.", "Contact și membri"],
  waitlist: ["Listă de așteptare", "Imediat la înscrierea fără masă confirmată.", "Contact și membri"],
  reminder: ["Memento", "Prima verificare reușită de la 12:00 până la start, numai pentru rezervări confirmate înainte de prânz.", "Contact și membri"],
  promotion: ["Promovare", "Imediat la acceptarea automată sau de către organizator. Înlocuiește confirmarea.", "Contact și membri"],
  headcount: ["Număr de jucători", "După modificarea efectivă a numărului, inclusiv în așteptare.", "Contact și membri"],
  cancelled: ["Rezervare anulată", "După anularea unei rezervări.", "Contact și membri"],
  withdrawn: ["Înscriere retrasă", "După retragerea din lista de așteptare.", "Contact și membri"],
  rescheduled: ["Detalii modificate", "La schimbarea datei, orei sau locației.", "Contact și membri"],
  "event-cancelled": ["Ediție anulată", "La anularea ediției, inclusiv pentru lista de așteptare.", "Contact și membri"],
  owner: ["Acces la rezervare", "La schimbarea căpitanului sau a adresei de contact.", "Noul contact"],
  "waitlist-admin": ["Alertă pentru organizator", "O singură dată la înscrierea în așteptare.", "Organizator"],
  "promotion-admin": ["Alertă de promovare", "O singură dată când o echipă este promovată automat sau de către organizator.", "Organizator"],
  "password-reset": ["Resetare parolă", "La cerere, fără reîncercări. Codul expiră după 10 minute și nu este arhivat.", "Titularul contului"],
  welcome: ["Cont creat cu succes", "Imediat la crearea contului. Reîncercări timp de 7 zile.", "Titularul contului"],
  "games-completed": ["Secret deblocat", "După 5/5 într-o săptămână cu ediție, o dată până la resetare.", "Fiecare membru"]
};
export function variables(kind: string) {
  if (kind === "password-reset") return [];
  if (kind === "welcome") return ["name"];
  if (kind === "games-completed") return ["name", "team"];
  if (kind.endsWith("-admin")) return ["team"];
  return ["name", "team", "venue", "arrival", "start"];
}
