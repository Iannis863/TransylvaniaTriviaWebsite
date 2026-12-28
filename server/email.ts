import type { bookingKinds } from "../shared/mail.js";
import { weeklyFeePerPerson } from "../shared/booking.js";
import { defaultWebsite, displayVenue, venueMapUrl, type Venue } from "../shared/website.js";
import { createHash } from "node:crypto";
import { formatEventDate } from "../shared/event-time.js";
import { EMAIL_WEBSITE_URL } from "../shared/email-brand.js";
import { escapeHtml, brandedEmail, emailButton, emailText, eventDetailRow } from "./email-layout.js";
export { escapeHtml } from "./email-layout.js";

export interface EmailPayload { to: string; subject: string; html: string; text: string; }
export interface EmailResult { success: boolean; skipped?: boolean; error?: string; }
export interface EmailCopy { subject: string; message: string }
export interface EventEmailDetails {
  venue?: Venue;
  manageUrl?: string;
  oldCount?: number;
  oldDetails?: string;
  waiting?: boolean;
  games?: boolean;
  copy?: EmailCopy;
  email: string;
  name: string;
  teamName: string;
  memberCount: number;
  eventDate: Date;
  isCaptain: boolean;
  language?: "ro" | "en";
  customEvent?: { name: string; venue: string; address: string; feeLabel: string; slug: string };
}
export type EmailKind = typeof bookingKinds[number];
export const CONTACT_EMAIL = "contact@transilvaniatrivia.ro";
export const FROM_EMAIL = `Transilvania Trivia <${CONTACT_EMAIL}>`;
export const clock = (date: Date) => new Intl.DateTimeFormat("ro-RO", { timeZone: "Europe/Bucharest", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
export function venueOf(details: Pick<EventEmailDetails, "customEvent" | "venue">) {
  const special = details.customEvent;
  return special ? { name: special.venue, short: special.venue, address: special.address } : displayVenue(details.venue ?? defaultWebsite.venue);
}

export function feeLine(count: number, custom?: string, ro = true) {
  if (custom) {
    const price = custom.match(/^(\d+(?:[.,]\d+)?)\s*(lei|ron)\s*(?:\/|de|per)\s*(persoană|pers|participant|jucător)/i);
    return price ? `${custom} · ${ro ? "Total estimat" : "Estimated total"} ${Number(price[1].replace(",", ".")) * count} lei` : custom;
  }
  return ro ? `${weeklyFeePerPerson} lei/persoană · Total estimat ${count * weeklyFeePerPerson} lei · cash sau card`
    : `${weeklyFeePerPerson} LEI per person · ${count * weeklyFeePerPerson} LEI for the whole team · cash or card`;
}

export function buildWaitlistAlert(teamName: string, memberCount: number, eventDate: Date, edition: string,
  promotion?: { occupied: number; remaining: number; late: boolean; manual?: boolean }, copy?: EmailCopy): EmailPayload {
  const title = promotion ? (promotion.manual ? "Promovare manuală" : "Promovare automată") : "O echipă nouă pe lista de așteptare";
  const detail = `${teamName} · ${memberCount} ${memberCount === 1 ? "jucător" : "jucători"} · ${edition} · ${formatEventDate(eventDate, "ro")} (ora României)`;
  const message = promotion ? `${promotion.late ? "PROMOVARE TÂRZIE · " : ""}Mese ocupate: ${promotion.occupied}. Echipe rămase în așteptare: ${promotion.remaining}.`
    : "Când se eliberează o masă, confirmarea se face automat în ordinea înscrierilor.";
  const url = EMAIL_WEBSITE_URL + "/admin";
  const lines = [copy?.message, detail, message].filter(Boolean) as string[];
  return {
    to: CONTACT_EMAIL, subject: (copy?.subject || (promotion ? title + " · " : "Listă de așteptare — ") + teamName).replace(/[\r\n]/g, " "),
    text: [title, ...lines, url].join("\n"),
    html: brandedEmail({
      title, language: "ro", label: "ÎNSCRIERI", preheader: detail,
      body: lines.map(line => "<p>" + emailText(line) + "</p>").join("") + emailButton("Deschide panoul de administrare", url),
      footer: "Transilvania Trivia · Organizatori"
    })
  };
}

export function buildEventEmail(kind: EmailKind, details: EventEmailDetails): EmailPayload {
  const { email, name, teamName: team, memberCount: n, eventDate, isCaptain, language = "ro", customEvent: special, copy } = details;
  const ro = language === "ro";
  const l = (a: string, b: string) => ro ? a : b;
  const waiting = kind === "waitlist" || details.waiting;
  const closed = ["cancelled", "withdrawn", "event-cancelled"].includes(kind);
  const venue = venueOf(details);
  const arrival = clock(new Date(+eventDate - 900000)), start = clock(eventDate);
  const game = !special && details.games && (kind === "confirmation" || kind === "promotion");
  const map = venueMapUrl(venue);
  const confirmed = l("Rezervarea voastră rămâne confirmată.", "Your table remains confirmed.");
  const onList = l("Înscrierea voastră rămâne pe lista de așteptare.", "You remain on the waiting list.");
  const title = {
    confirmation: l("Masa voastră e rezervată! 🧠", "Registration confirmed!"),
    waitlist: l(team + " este pe lista de așteptare", "You're on the waiting list"),
    promotion: l("S-a eliberat o masă pentru voi! 🎉", "A table is available for you! 🎉"),
    reminder: l(`Ne vedem diseară la ${venue.name}! 🧠`, `See you tonight at ${venue.name}!`),
    headcount: l("Numărul de jucători s-a schimbat", "Team size updated"),
    cancelled: l("Rezervarea a fost anulată", "Reservation cancelled"),
    withdrawn: l("Înscrierea a fost retrasă", "Waiting entry withdrawn"),
    rescheduled: l("S-au schimbat detaliile ediției", "Event details changed"),
    "event-cancelled": l("Ediția a fost anulată", "Event cancelled"),
    owner: l("Acces la rezervarea echipei", "Team booking access"),
  }[kind];
  const intro = {
    confirmation: special ? l(`Salut, ${name}! Am rezervat o masă pentru ${team} la ${special.name}.`, `Hello ${name}, your team ${team} has a confirmed place at ${special.name}.`) :
      l(`Salut, ${name}! 👋 Am rezervat o masă pentru ${team}. Pregătiți-vă pentru o seară de întrebări, distracție și un Pariu care poate schimba tot clasamentul!`,
        `Hello ${name}, ${isCaptain ? "you registered your team " + team : "your team " + team + " was registered by your captain"}. Your team's place is now confirmed.`),
    waitlist: l(`Salut, ${name}! Am adăugat ${team} pe lista de așteptare. Masa nu este încă rezervată. Vă anunțăm prin email când vă putem confirma un loc.`,
      `Hello ${name}, ${isCaptain ? "you added your team" : "your captain added your team"} ${team} to the waiting list. Your place is not confirmed. We'll email you if a place opens up.`),
    promotion: l(`Vești bune, ${name}! 🎉 ${team} a trecut de pe lista de așteptare pe lista echipelor confirmate. Masa voastră este rezervată și vă așteptăm la quiz!`, `Hello ${name}, ${team} is off the waiting list. Your table is confirmed!`),
    reminder: l(`Salut, ${name}! Astăzi e ziua de quiz! Vă așteptăm de la ${arrival} la ${venue.name}, iar la ${start} dăm startul primei runde.` + (special ? "" : " Pregătiți-vă echipa și gândiți-vă bine cât sunteți dispuși să pariați! 👀"), `Hello ${name}, see you tonight at ${venue.name} from ${arrival}. We start at ${start}.`),
    headcount: l(`Salut, ${name}! Am actualizat numărul de jucători pentru ${team}.`, `Hello ${name}, we updated the size of ${team}.`),
    rescheduled: l(`Salut, ${name}! Iată noile detalii pentru ${team}.`, `Hello ${name}, here are the updated details for ${team}.`),
    cancelled: l(`Am anulat rezervarea echipei ${team}.`, `The reservation for ${team} was cancelled.`),
    withdrawn: l(`Am retras echipa ${team} de pe lista de așteptare.`, `${team} was removed from the waiting list.`),
    "event-cancelled": l(`Ne pare rău, ediția la care s-a înscris ${team} nu va mai avea loc.`, `Sorry, the event ${team} signed up for will no longer take place.`),
    owner: l(`Salut, ${name}! Acum poți gestiona înscrierea echipei ${team}.`, `Hello ${name}, you can now manage the booking for ${team}.`),
  }[kind];
  const rows: [string, string][] = [];
  if (special) rows.push([l("Eveniment", "Event"), special.name]);
  if (details.oldDetails) rows.push([l("Anterior", "Previously"), details.oldDetails]);
  rows.push([l("Echipă", "Team"), team + " · " + (details.oldCount ? details.oldCount + " → " : "") + n + " " + (n === 1 ? l("jucător", "player") : l("jucători", "players"))],
    [l("Când", "When"), formatEventDate(eventDate, language) + l(" (ora României)", " (Romania time)")],
    [l("Unde", "Where"), venue.name + " · " + venue.address]);
  if (!closed) rows.push([l("Sosire și start", "Arrival and start"), arrival + " · " + start],
    [waiting ? l("Taxă dacă se confirmă locul", "Fee if confirmed") : l("Taxă de participare", "Entry fee"), feeLine(n, special?.feeLabel, ro)]);
  const status = closed ? title : ["rescheduled", "headcount", "owner"].includes(kind) ? (waiting ? onList : confirmed)
    : waiting ? l("Pe lista de așteptare · fără masă rezervată", "Waiting list · no table reserved") : l("Masă confirmată", "Table confirmed");
  const action = waiting ? l("Gestionează înscrierea", "Manage entry") : l("Gestionează rezervarea", "Manage reservation");
  const link = !closed && isCaptain && details.manageUrl;
  const invitation = l("Rezolvați cele 5 jocuri ale săptămânii și descoperiți categoria Rundei Surpriză!", "Solve all five weekly games to discover the surprise round category!");
  const footer = closed ? l("Echipa Transilvania Trivia", "The Transilvania Trivia team") : waiting ? l("Vă anunțăm când se confirmă masa.", "We'll let you know when your table is confirmed.") :
    l("Voi aduceți curiozitatea, noi aducem întrebările.", "Bring your curiosity. We'll bring the questions.");
  const links = [[l("Deschide în Google Maps", "Google Maps"), map], ...(special ? [[special.name, EMAIL_WEBSITE_URL + "/" + special.slug]] : [])];
  const gameUrl = EMAIL_WEBSITE_URL + "/#games", gameText = l("Descoperă jocurile →", "Discover the games →");
  const anchor = (label: string, url: string) => `<a style="color:#ffc30b" href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
  const message = copy?.message || intro;
  const subject = copy?.subject || title + (["confirmation", "waitlist"].includes(kind) ? " | Transilvania Trivia" : "");
  return {
    to: email, subject: subject.replace(/[\r\n]/g, " "),
    text: [message, status, ...rows.map(([k, v]) => k + ": " + v), ...links.map(([k, v]) => v ? k + ": " + v : ""), link ? action + ": " + link : "", game ? invitation + "\n" + gameText + " " + gameUrl : "", footer].filter(Boolean).join("\n\n"),
    html: brandedEmail({
      title, language, label: kind === "reminder" && !special ? l("DISEARĂ LA ", "TONIGHT AT ") + venue.short.toUpperCase() : status, preheader: team + " · " + formatEventDate(eventDate, language), footer,
      body: `<p>${emailText(message)}</p><table role="presentation" width="100%" bgcolor="#1c0d2d">${rows.map(([k, v], i) => eventDetailRow(k, v, i === rows.length - 1)).join("")}</table>` +
        links.map(([k, v]) => k && v ? "<p>" + anchor(k, v) + "</p>" : "").join("") + (link ? emailButton(action, link) : "") +
        (game ? "<p>" + emailText(invitation) + "<br>" + anchor(gameText, gameUrl) + "</p>" : "")
    })
  };
}


// Use Resend's HTTP API so each queued delivery can carry its idempotency key.
export async function sendEmail(payload: EmailPayload, deliveryId?: string): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.warn("[Email] RESEND_API_KEY is missing; delivery remains pending.");
    return { success: false, skipped: true };
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json",
        ...(deliveryId ? { "Idempotency-Key": createHash("sha256").update(deliveryId).digest("hex") } : {}),
      },
      body: JSON.stringify({ from: FROM_EMAIL, reply_to: CONTACT_EMAIL, ...payload }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error(`[Email] Provider rejected delivery (${response.status})`);
      return { success: false, error: `Resend HTTP ${response.status}` };
    }
    return { success: true };
  } catch {
    console.error("[Email] Delivery request failed");
    return { success: false };
  }
}
export function buildPasswordResetEmail(toEmail: string, code: string, language: "ro" | "en" = "ro", copy?: EmailCopy): EmailPayload {
  const l = (ro: string, en: string) => language === "ro" ? ro : en;
  return {
    to: toEmail,
    subject: copy?.subject || (l("Codul tău de resetare a parolei — Transilvania Trivia", "Your password reset code \u2014 Transilvania Trivia")),
    text: (copy?.message ? copy.message + "\n" : "") + l(`Codul tău de resetare: ${code}. Expiră în 10 minute. Dacă nu ai solicitat resetarea, ignoră acest email.`, `Your reset code: ${code}. It expires in 10 minutes. If you did not request a reset, ignore this email.`),
    html: brandedEmail({
      language, title: l("Resetare parolă", "Reset your password"), label: l("ACCES LA CONTUL TĂU", "ACCESS YOUR ACCOUNT"),
      preheader: l("Codul tău de resetare Transilvania Trivia este valabil 10 minute.", "Your Transilvania Trivia reset code is valid for 10 minutes."),
      body: `<p style="margin:12px 0 24px;">${emailText(copy?.message || l("Ai solicitat o parolă nouă pentru contul tău. Introdu codul de mai jos în formularul de resetare:", "You requested a new password for your account. Enter this code in the reset form:"))}</p>
        <table class="email-bg-1c0d2d" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1c0d2d" style="width:100%;background-color:#1c0d2d;border:1px solid #80539b;border-radius:10px;">
          <tr><td align="center" style="padding:24px 12px;">
            <p style="margin:0 0 12px;font-size:11px;line-height:18px;letter-spacing:2px;color:#d8adf4;">${emailText(l("CODUL TĂU DE RESETARE", "YOUR RESET CODE"), "#d8adf4")}</p>
            <p style="margin:0;font-family:'Courier New',monospace;font-size:34px;line-height:44px;font-weight:bold;letter-spacing:5px;color:#ffc30b;">${emailText(code, "#ffc30b")}</p>
          </td></tr>
        </table>
        <p style="margin:20px 0 0;color:#c4afda;">${emailText(l("Codul expiră în", "The code expires in") + " ", "#c4afda")}<strong style="color:#f5eefb;">${emailText(l("10 minute", "10 minutes"))}</strong>${emailText(". " + l("Nu îl trimite altor persoane.", "Do not share it with anyone."), "#c4afda")}</p>`,
      footer: l("Dacă nu ai solicitat resetarea parolei, ignoră acest email. Parola ta rămâne neschimbată.", "If you did not request a password reset, ignore this email. Your password remains unchanged."),
    }),
  };
}
export async function sendPasswordResetCode(toEmail: string, code: string, language: "ro" | "en" = "ro", copy?: EmailCopy): Promise<EmailResult> {
  return sendEmail(buildPasswordResetEmail(toEmail, code, language, copy));
}

export function buildWelcomeEmail(details: { copy?: EmailCopy; email: string; name: string; createdAt: Date; language?: "ro" | "en" }): EmailPayload {
  const { email, name, createdAt, language = "ro" } = details;
  const l = (ro: string, en: string) => language === "ro" ? ro : en;
  const title = l("Bine ai venit la Transilvania Trivia! 🎉", "Your account is ready!");
  const greeting = details.copy?.message || l(`Bună, ${name}! Bine ai venit la Transilvania Trivia. Contul tău este pregătit pentru următoarea provocare.`, `Hello, ${name}! Welcome to Transilvania Trivia. Your account is ready for the next challenge.`);
  const nextStep = l("Intră în „Echipa mea” pentru a crea o echipă sau pentru a te alătura uneia folosind codul de invitație primit de la căpitan. Căpitanul poate înscrie echipa mai rapid. Rezolvați împreună jocurile săptămânii și vedeți rezultatele verificate ale echipei când sunt disponibile.", "Go to “My team” to create a team or join one using the invitation code from your captain. Captains can register faster. Solve the weekly games together and see verified team results when available.");
  const date = `${formatEventDate(createdAt, language)} (${l("ora României", "Romania time")})`;
  const url = `${EMAIL_WEBSITE_URL}/echipa`;
  return {
    to: email, subject: details.copy?.subject || title,
    text: `${greeting}\n\n${l("Email", "Email")}: ${email}\n${l("Cont creat la", "Account created on")}: ${date}\n\n${nextStep}\n${l("Mergi la Echipa mea", "Go to My team")}: ${url}`,
    html: brandedEmail({
      language, title, label: l("BINE AI VENIT ÎN JOC", "WELCOME TO THE GAME"),
      preheader: l("Contul tău este gata. Creează o echipă sau alătură-te prietenilor cu un cod de invitație.", "Your account is ready. Create a team or join your friends with an invitation code."),
      body: `<p style="margin:12px 0 24px;">${emailText(greeting)}</p>
        <table class="email-bg-1c0d2d" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1c0d2d" style="width:100%;background-color:#1c0d2d;border:1px solid #55316c;border-radius:10px;">
          ${eventDetailRow("EMAIL", email)}
          ${eventDetailRow(l("CONT CREAT LA", "ACCOUNT CREATED ON"), date, true)}

        </table>
        <p style="margin:24px 0 0;">${emailText(nextStep)}</p>
        ${emailButton(l("Mergi la Echipa mea", "Go to My team"), url)}`,
      footer: l("Curiozitatea se joacă în echipă. Ne bucurăm că ești alături de noi!", "Curiosity is a team sport. We're glad you're here!"),
    }),
  };
}

export function buildGamesCompletedEmail(details: { solvers?: string[]; copy?: EmailCopy; email: string; name: string; teamName: string; language?: "ro" | "en" }): EmailPayload {
  const { email, name, teamName, language = "ro" } = details;
  const l = (ro: string, en: string) => language === "ro" ? ro : en;
  const title = l("5/5! Ați deblocat secretul ediției! 🔓", "All games completed!");
  const message = details.copy?.message || l(`Felicitări, ${name}! ${teamName} a rezolvat toate cele 5 jocuri ale săptămânii.`, `Congratulations, ${name}! Your team, ${teamName}, has solved all five of this week's games.`);
  const nextStep = l("Secretul ediției este acum deblocat. Intră în secțiunea Jocuri și descoperă-l alături de echipă!", "The edition's secret is now unlocked. Head to the Games section and discover it with your team!");
  const rows = (language === "ro" ? ["Wordle", "Atinge Ținta", "Cronologie", "Conexiuni", "Ghicește Țara"] : ["Wordle", "Target", "Timeline", "Connections", "Globle"]).map((game, index) =>
    [game, details.solvers?.[index] || l("Rezolvat în echipă", "Solved as a team")]);
  const url = `${EMAIL_WEBSITE_URL}/#games`;
  return {
    to: email, subject: details.copy?.subject || (l("5/5! Ați deblocat secretul ediției! 🔓", "You've unlocked the edition's secret! — Transilvania Trivia")),
    text: `${message}\n${rows.map(row => row.join(" · ")).join("\n")}\n\n${nextStep}\n${l("Descoperă secretul", "Discover the secret")}: ${url}`,
    html: brandedEmail({
      language, title, label: l("5 DIN 5 · SECRET DEBLOCAT", "5 OUT OF 5 · SECRET UNLOCKED"),
      preheader: nextStep,
      body: `<p style="margin:12px 0 20px;">${emailText(message)}</p>
        <table role="presentation" width="100%">${rows.map(([game, solver]) => `<tr><td>${emailText(game, "#ffc30b")}</td><td>${emailText(solver)}</td></tr>`).join("")}</table>
        <p style="margin:0;">${emailText(nextStep)}</p>
        ${emailButton(l("Descoperă secretul", "Discover the secret"), url)}`,
      footer: l("Un efort de echipă, un secret câștigat. Ne vedem la quiz!", "A team effort, a secret earned. See you at the quiz!"),
    }),
  };
}
