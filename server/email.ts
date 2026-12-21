import { weeklyFeePerPerson } from "../shared/booking.js";
import { defaultWebsite, displayVenue, type Venue } from "../shared/website.js";
import { createHash } from "node:crypto";
import { formatEventDate } from "../shared/event-time.js";
import { EMAIL_WEBSITE_URL } from "../shared/email-brand.js";
import { brandedEmail, emailButton, emailText, eventDetailRow } from "./email-layout.js";
export { escapeHtml } from "./email-layout.js";

export interface EmailPayload { to: string; subject: string; html: string; text: string; }
export interface EmailResult { success: boolean; skipped?: boolean; error?: string; }
export interface EmailCopy { subject: string; message: string }
export interface EventEmailDetails {
  venue?: Venue;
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
export type EmailKind = "confirmation" | "reminder" | "waitlist";
export const CONTACT_EMAIL = "contact@transilvaniatrivia.ro";
export const FROM_EMAIL = `Transilvania Trivia <${CONTACT_EMAIL}>`;

export function buildWaitlistAlert(teamName: string, memberCount: number, eventDate: Date, edition: string): EmailPayload {
  const title = "O echipă nouă pe lista de așteptare";
  const detail = `${teamName} · ${memberCount} jucători · ${edition} · ${formatEventDate(eventDate, "ro")} (ora României)`;
  const message = "Dacă ai loc, acceptă echipa din secțiunea Ediții a panoului de administrare.";
  const url = `${EMAIL_WEBSITE_URL}/admin`;
  return {
    to: CONTACT_EMAIL,
    subject: `Listă de așteptare — ${teamName.replace(/[\r\n]/g, " ")}`,
    text: [title, detail, message, url].join("\n"),
    html: brandedEmail({
      title, language: "ro", label: "ÎNSCRIERI", preheader: detail,
      body: `<p>${emailText(detail)}</p><p>${emailText(message)}</p>${emailButton("Deschide panoul de administrare", url)}`,
      footer: "Echipa va primi confirmarea după acceptare.",
    }),
  };
}

export function buildEventEmail(kind: EmailKind, details: EventEmailDetails): EmailPayload {
  if (details.customEvent) return buildCustomEventEmail(kind, details);
  const { email, name, teamName, memberCount, eventDate, isCaptain, language = "ro" } = details;
  const ro = language === "ro";
  const l = (romanian: string, english: string) => ro ? romanian : english;
  const englishTitle = kind === "waitlist" ? "You're on the waiting list" : kind === "reminder" ? "See You Tonight!" : "Registration Confirmed!";
  const englishMessage = kind === "reminder"
    ? `your team ${teamName} is registered for tonight's trivia.`
    : kind === "waitlist"
      ? `${isCaptain ? `you added your team ${teamName}` : `your captain added your team ${teamName}`} to the waiting list. Your place is not confirmed. If the quizmaster accepts your team, we'll send a separate confirmation email. Please wait for that confirmation before attending.`
      : isCaptain ? `you registered your team ${teamName}. Your team's place is now confirmed.` : `your team ${teamName} was registered by your captain. Your team's place is now confirmed.`;
  const title = ro ? kind === "waitlist" ? "Echipa ta este pe lista de așteptare" : kind === "reminder" ? "Ne vedem diseară!" : "Înscriere confirmată!" : englishTitle;
  const message = details.copy?.message || (ro ? kind === "reminder"
    ? `echipa ta, ${teamName}, este înscrisă la quizul din această seară.`
    : kind === "waitlist"
      ? `${isCaptain ? `ai înscris echipa ${teamName}` : `căpitanul a înscris echipa ta, ${teamName},`} pe lista de așteptare. Locul nu este încă rezervat. Dacă quizmasterul acceptă echipa, veți primi un email de confirmare. Așteptați confirmarea înainte de a veni la eveniment.`
      : isCaptain ? `ai înscris echipa ${teamName}. Locul echipei este confirmat.` : `echipa ta, ${teamName}, a fost înscrisă de căpitan. Locul echipei este confirmat.`
    : englishMessage);
  const dateLabel = `${formatEventDate(eventDate, language)} (${l("ora României", "Romania time")})`;
  const venue = displayVenue(details.venue ?? defaultWebsite.venue);
  const place = `${venue.name} · ${venue.address}`;
  const fee = memberCount * weeklyFeePerPerson;
  return {
    to: email,
    subject: details.copy?.subject || (kind === "reminder" ? l("Ne vedem DISEARĂ la Transilvania Trivia!", "Reminder: Transilvania Trivia is TONIGHT!") : `${kind === "waitlist" ? l("Listă de așteptare", "Waiting list") : l("Înscriere confirmată", "Registration confirmed")}: ${teamName.replace(/[\r\n]/g, " ")}`),
    text: `${l("Bună", "Hello")} ${name}, ${message}\n${dateLabel}\n${place}\n${l("Membri", "Team size")}: ${memberCount}\n${l("Taxă de participare", "Entry fee")}: ${weeklyFeePerPerson} LEI ${l("de persoană", "per person")} (${fee} LEI ${l("pentru întreaga echipă", "for the whole team")}).`,
    html: brandedEmail({
      title, language,
      label: kind === "waitlist" ? l("ÎN AȘTEPTAREA UNUI LOC", "WAITING FOR A PLACE") : kind === "reminder" ? l("DISEARĂ LA ", "TONIGHT AT ") + venue.short.toUpperCase() : l("LOCUL VOSTRU ESTE CONFIRMAT", "YOUR PLACE IS CONFIRMED"),
      preheader: kind === "waitlist" ? l(`${teamName} este pe lista de așteptare. Așteptați confirmarea.`, `${teamName} is on the waiting list. Please wait for confirmation.`) : `${teamName} · ${dateLabel} · ${place}`,
      body: `<p style="margin:12px 0 24px;">${emailText(l("Bună", "Hello") + " ")}<strong style="color:#ffc30b;">${emailText(name, "#ffc30b")}</strong>${emailText(", " + message)}</p>
        <table class="email-bg-1c0d2d" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1c0d2d" style="width:100%;background-color:#1c0d2d;border:1px solid #55316c;border-radius:10px;">
          ${eventDetailRow(l("ECHIPA TA", "YOUR TEAM"), `${teamName} · ${memberCount} ${memberCount === 1 ? l("jucător", "player") : l("jucători", "players")}`)}
          ${eventDetailRow(l("CÂND", "WHEN"), dateLabel)}
          ${eventDetailRow(l("UNDE", "WHERE"), place)}
          ${eventDetailRow(kind === "waitlist" ? l("TAXĂ DACĂ SUNTEȚI ACCEPTAȚI", "ENTRY FEE IF ACCEPTED") : l("TAXĂ DE PARTICIPARE", "ENTRY FEE"), `${weeklyFeePerPerson} LEI ${l("de persoană", "per person")} · ${fee} LEI ${l("pentru întreaga echipă", "for the whole team")}`, true)}
        </table>
        ${emailButton(l("Vezi detaliile evenimentului", "View event details"), EMAIL_WEBSITE_URL)}`,
      footer: kind === "waitlist" ? l("Acest email confirmă înscrierea pe lista de așteptare. Masa nu este încă rezervată. Vă anunțăm pe email dacă echipa este acceptată.", "This email confirms your waiting-list entry, not a reserved table. We will email you if your team is accepted.") : l(`Voi aduceți curiozitatea, noi aducem întrebările. Ne vedem la ${venue.name}!`, `Bring your curiosity. We'll bring the questions. See you at ${venue.name}!`),
    }),
  };
}

function buildCustomEventEmail(kind: EmailKind, details: EventEmailDetails): EmailPayload {
  const { email, name, teamName, memberCount, eventDate, language = "ro", customEvent: event } = details;
  const l = (ro: string, en: string) => language === "ro" ? ro : en;
  const title = kind === "waitlist" ? l("Echipa ta este pe lista de așteptare", "Your team is on the waiting list") : kind === "reminder" ? l("Ne vedem la eveniment!", "See you at the event!") : l("Înscriere confirmată!", "Registration confirmed!");
  const message = details.copy?.message || (kind === "waitlist"
    ? l(`Echipa ${teamName} este pe lista de așteptare pentru ${event!.name}. Locul nu este confirmat. Așteptați emailul de confirmare înainte de a veni.`, `Team ${teamName} is on the waiting list for ${event!.name}. Your place is not confirmed. Please wait for a confirmation email before attending.`)
    : l(`Echipa ${teamName} are locul confirmat la ${event!.name}.`, `Team ${teamName} has a confirmed place at ${event!.name}.`));
  const date = `${formatEventDate(eventDate, language)} (${l("ora României", "Romania time")})`;
  const venue = `${event!.venue} · ${event!.address}`;
  const url = `${EMAIL_WEBSITE_URL}/${event!.slug}`;
  return {
    to: email,
    subject: details.copy?.subject || (`${title.replace(/!/g, "")} — ${event!.name.replace(/[\r\n]/g, " ")}`),
    text: `${l("Bună", "Hello")} ${name},\n${message}\n${date}\n${venue}\n${l("Membri", "Team size")}: ${memberCount}\n${l("Taxă de participare", "Entry fee")}: ${event!.feeLabel}\n${url}`,
    html: brandedEmail({
      title, language, label: event!.name,
      preheader: `${teamName} · ${date} · ${event!.venue}`,
      body: `<p style="margin:12px 0 24px;">${emailText(`${l("Bună", "Hello")} ${name}, ${message}`)}</p>
        <table class="email-bg-1c0d2d" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1c0d2d" style="width:100%;background-color:#1c0d2d;border:1px solid #55316c;border-radius:10px;">
          ${eventDetailRow(l("EVENIMENT", "EVENT"), event!.name)}
          ${eventDetailRow(l("ECHIPA TA", "YOUR TEAM"), `${teamName} · ${memberCount} ${l("jucători", "players")}`)}
          ${eventDetailRow(l("CÂND", "WHEN"), date)}
          ${eventDetailRow(l("UNDE", "WHERE"), venue)}
          ${eventDetailRow(l("TAXĂ DE PARTICIPARE", "ENTRY FEE"), event!.feeLabel, true)}
        </table>${emailButton(l("Vezi detaliile evenimentului", "View event details"), url)}`,
      footer: kind === "waitlist" ? l("Acest email confirmă înscrierea pe lista de așteptare. Vă anunțăm pe email dacă echipa este acceptată.", "This email confirms your waiting-list entry. We will email you if your team is accepted.") : l("Voi aduceți curiozitatea, noi aducem întrebările. Ne vedem la eveniment!", "Bring your curiosity. We'll bring the questions. See you at the event!"),
    }),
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
      body: JSON.stringify({ from: FROM_EMAIL, ...payload }),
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
  const title = l("Cont creat cu succes!", "Your account is ready!");
  const greeting = details.copy?.message || l(`Bună, ${name}! Bine ai venit la Transilvania Trivia. Contul tău este pregătit pentru următoarea provocare.`, `Hello, ${name}! Welcome to Transilvania Trivia. Your account is ready for the next challenge.`);
  const nextStep = l("Intră în „Echipa mea” pentru a crea o echipă sau pentru a te alătura uneia folosind codul de invitație primit de la căpitan. Apoi puteți rezolva împreună jocurile săptămânii.", "Go to “My team” to create a team or join one using the invitation code from your captain. Then you can solve the weekly games together.");
  const date = `${formatEventDate(createdAt, language)} (${l("ora României", "Romania time")})`;
  const url = `${EMAIL_WEBSITE_URL}/echipa`;
  return {
    to: email, subject: details.copy?.subject || (`${title} — Transilvania Trivia`),
    text: `${greeting}\n\n${l("Email", "Email")}: ${email}\n${l("Cont creat la", "Account created on")}: ${date}\n${l("Platformă", "Website")}: ${EMAIL_WEBSITE_URL}\n\n${nextStep}\n${l("Mergi la Echipa mea", "Go to My team")}: ${url}`,
    html: brandedEmail({
      language, title, label: l("BINE AI VENIT ÎN JOC", "WELCOME TO THE GAME"),
      preheader: l("Contul tău este gata. Creează o echipă sau alătură-te prietenilor cu un cod de invitație.", "Your account is ready. Create a team or join your friends with an invitation code."),
      body: `<p style="margin:12px 0 24px;">${emailText(greeting)}</p>
        <table class="email-bg-1c0d2d" role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1c0d2d" style="width:100%;background-color:#1c0d2d;border:1px solid #55316c;border-radius:10px;">
          ${eventDetailRow("EMAIL", email)}
          ${eventDetailRow(l("CONT CREAT LA", "ACCOUNT CREATED ON"), date)}
          ${eventDetailRow(l("PLATFORMĂ", "WEBSITE"), "transilvaniatrivia.ro", true)}
        </table>
        <p style="margin:24px 0 0;">${emailText(nextStep)}</p>
        ${emailButton(l("Mergi la Echipa mea", "Go to My team"), url)}`,
      footer: l("Curiozitatea se joacă în echipă. Ne bucurăm că ești alături de noi!", "Curiosity is a team sport. We're glad you're here!"),
    }),
  };
}

export function buildGamesCompletedEmail(details: { copy?: EmailCopy; email: string; name: string; teamName: string; language?: "ro" | "en" }): EmailPayload {
  const { email, name, teamName, language = "ro" } = details;
  const l = (ro: string, en: string) => language === "ro" ? ro : en;
  const title = l("Toate jocurile, rezolvate!", "All games completed!");
  const message = details.copy?.message || l(`Felicitări, ${name}! Echipa ta, ${teamName}, a rezolvat toate cele cinci jocuri ale săptămânii.`, `Congratulations, ${name}! Your team, ${teamName}, has solved all five of this week's games.`);
  const nextStep = l("Secretul ediției este acum deblocat. Intră în secțiunea Jocuri și descoperă-l alături de echipă!", "The edition's secret is now unlocked. Head to the Games section and discover it with your team!");
  const url = `${EMAIL_WEBSITE_URL}/#games`;
  return {
    to: email, subject: details.copy?.subject || (l("Ați deblocat secretul ediției! — Transilvania Trivia", "You've unlocked the edition's secret! — Transilvania Trivia")),
    text: `${message}\n\n${nextStep}\n${l("Descoperă secretul", "Discover the secret")}: ${url}`,
    html: brandedEmail({
      language, title, label: l("5 DIN 5 · SECRET DEBLOCAT", "5 OUT OF 5 · SECRET UNLOCKED"),
      preheader: nextStep,
      body: `<p style="margin:12px 0 20px;">${emailText(message)}</p>
        <p style="margin:0;">${emailText(nextStep)}</p>
        ${emailButton(l("Descoperă secretul", "Discover the secret"), url)}`,
      footer: l("Un efort de echipă, un secret câștigat. Ne vedem la quiz!", "A team effort, a secret earned. See you at the quiz!"),
    }),
  };
}
