import { useEffect } from "react";
import { regulation } from "@shared/christmas-rules";
import { tag } from "@/components/ChristmasLink";

function inline(content: string) {
  return content.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).map((text, i) => {
    const link = text.match(/^\[([^\]]+)\]\(((?:https:\/\/|mailto:)[^)]+)\)$/);
    if (link)
      return (
        <a key={i} href={link[2]} rel="noreferrer" target="_blank" className="text-amber-200 underline break-words">
          {link[1]}
        </a>
      );
    return text.startsWith("**") ? <strong key={i}>{text.slice(2, -2)}</strong> : text;
  });
}
export default function ChristmasRules() {
  useEffect(() => {
    if (location.hash === "#date-personale") document.getElementById("date-personale")?.scrollIntoView();
  }, []);
  return (
    <main className="min-h-screen bg-[#0d041a] px-5 py-12 text-purple-50">
      <article className="mx-auto max-w-3xl space-y-4 leading-relaxed">
        <a className="text-amber-200 underline" href={"/pariudecraciun" + tag}>
          ← Înapoi la concurs
        </a>
        {regulation
          .trim()
          .split(/\n\n+/)
          .map((block, i) => {
            if (block.startsWith("# "))
              return (
                <h1 key={i} className="font-heading text-4xl text-gold-gradient">
                  {block.slice(2)}
                </h1>
              );
            if (block.startsWith("## "))
              return (
                <h2
                  key={i}
                  id={block.startsWith("## 10.") ? "date-personale" : undefined}
                  className="scroll-mt-6 pt-5 text-2xl font-bold text-amber-200"
                >
                  {block.slice(3)}
                </h2>
              );
            if (/^(- |1\. )/.test(block)) {
              const List = block.startsWith("-") ? "ul" : "ol";
              return (
                <List
                  key={i}
                  className="ml-5 space-y-3 marker:text-amber-300"
                  style={{ listStyle: List === "ul" ? "disc" : "decimal" }}
                >
                  {block.split("\n").map((line, j) => (
                    <li key={j}>{inline(line.replace(/^(- |\d+\. )/, ""))}</li>
                  ))}
                </List>
              );
            }
            return <p key={i}>{inline(block)}</p>;
          })}
      </article>
    </main>
  );
}
