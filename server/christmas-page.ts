import { regulation } from "../shared/christmas-rules.js";
import { names, stamp, type PublicStatus } from "../shared/christmas.js";
import { escapeHtml as escape } from "./email-layout.js";

// The two unlisted URLs are served directly so retirement also works without JavaScript.
function rulesHtml() {
  const inline = (text: string) => escape(text)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\(((?:https:\/\/|mailto:)[^)]+)\)/g, '<a href="$2" rel="noreferrer">$1</a>');
  return regulation.trim().split(/\n\n+/).map(block => {
    if (block.startsWith("# ")) return "<h1>" + inline(block.slice(2)) + "</h1>";
    if (block.startsWith("## ")) return '<h2' + (block.startsWith("## 10.") ? ' id="date-personale"' : "") + '>' + inline(block.slice(3)) + "</h2>";
    if (/^(- |1\. )/.test(block)) {
      const tag = block.startsWith("-") ? "ul" : "ol";
      const items = block.split("\n").map(line => "<li>" + inline(line.replace(/^(- |\d+\. )/, "")) + "</li>");
      return "<" + tag + ">" + items.join("") + "</" + tag + ">";
    }
    return "<p>" + inline(block) + "</p>";
  }).join("\n");
}

function results(data: PublicStatus) {
  const title = data.final ? "Rezultate finale" : data.updated ? "Rezultate provizorii" : "Înscrierile s-au încheiat.";
  return `<h1>Pariul de Crăciun 2026</h1><h2>${title}</h2>
    ${data.incident ? "<p>" + escape(data.incident) + "</p>" : ""}
    ${data.reference ? "<p>Răspunsul corect — " + escape(data.reference) + "</p>" : ""}
    ${data.updated ? "<p>Publicat pe " + stamp(data.final ?? data.updated) + " · ora României</p>" : ""}
    ${data.phase === "provisional" ? "<p>Dacă te recunoști, scrie-ne din contul înscris în 48 de ore de la anunțul tău. Dacă nu poți trimite mesaj privat, folosește e-mailul.</p>" : ""}
    ${data.winners?.map(w => `<article><strong>${w.place}. ${names[w.platform]} · @${escape(w.handle)}</strong>
      <p>Estimare — ${escape(w.estimate)} · ${escape(w.award)}</p>
      Anunț · ${stamp(w.published)}<br>Termen · ${stamp(w.deadline)}</article>`).join("") ?? ""}
    ${data.final && !data.winners ? "<p>Perioada de afișare a rezultatelor individuale s-a încheiat.</p>" : ""}
    <a href="/pariudecraciun/regulament">Regulament</a> · <a href="mailto:contact@transilvaniatrivia.ro">Contact</a>`;
}

export function closeoutPage(data: PublicStatus, rules: boolean) {
  return `<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    ${rules ? "" : '<meta http-equiv="refresh" content="60">'}
    <title>${rules ? "Regulament" : "Rezultate"} · Pariul de Crăciun 2026</title>
    <style>body{background:#0d041a;color:#faf5ff;margin:0;font:1rem/1.6 system-ui}
    main{max-width:46rem;margin:auto;padding:2rem 1.25rem;overflow-wrap:anywhere}
    article{margin:1rem 0;background:#28113f;padding:1rem;border-radius:1rem}
    a,h1,h2,strong{color:#fde68a}li{margin-bottom:.75rem}</style></head>
    <body><main><a href="/">← Transilvania Trivia</a>${rules ? rulesHtml() : results(data)}</main></body></html>`;
}
