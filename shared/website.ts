export interface Bilingual { ro: string; en: string }
export interface Venue { name: string; short: string; address: string }
export interface Prize { title: Bilingual; description: Bilingual; image: string }
export interface Website {
  venue: Venue;
  logo: string;
  title: Bilingual;
  subtitle: Bilingual;
  prizes: Prize[];
}
export type Section = keyof Website;
export type Preset = { [K in Section]: { id: string; label: string; section: K; value: Website[K] } }[Section];
export interface Library { presets: Preset[]; selected: Record<Section, string>; revision: number }

export const prizeGiftIcon = "icon:gift";

export function venueMapUrl(venue: Venue) {
  const name = venue.name.trim();
  const address = venue.address.trim().replace(/(\d)–(?=\d)/g, "$1-");
  if (!name || !address) return null;
  const country = /Cluj-Napoca$/i.test(address) ? ", Romania" : "";
  const params = new URLSearchParams({ api: "1", query: name + ", " + address + country });
  return "https://www.google.com/maps/search/?" + params.toString();
}

export const defaultWebsite: Website = {
  venue: { name: "CinCin", short: "CinCin", address: "Str. Observatorului 32–34, Cluj-Napoca" },
  logo: "/logo-hero.webp",
  title: { ro: "QUIZ SĂPTĂMÂNAL LA {location}", en: "WEEKLY QUIZ AT {location}" },
  subtitle: { ro: "5 runde, 10 întrebări pe rundă + **Pariul**.", en: "5 rounds, 10 questions per round + **the Wager**." },
  prizes: [
    { title: { ro: "Sticlă de Vin", en: "Bottle of wine" }, image: "/prize_wine.webp",
      description: { ro: "Sărbătoriți victoria cu vinul preferat: alb, roșu sau rosé.", en: "Celebrate victory with your favourite wine: white, red or rosé." } },
    { title: { ro: "Bere pentru echipă", en: "Beer for the team" }, image: prizeGiftIcon,
      description: { ro: "Echipa de pe locul al doilea primește bere din partea casei.", en: "The second-place team gets beer on the house." } },
    { title: { ro: "Rând de shoturi", en: "Round of shots" }, image: "/prize_shots.webp",
      description: { ro: "Un rând de shoturi la {location} pentru a sărbători bronzul.", en: "A round of shots at {location} to celebrate bronze." } },
  ],
};

// Existing presets can still contain the original all-caps spelling.
export function displayVenue(venue: Venue): Venue {
  if (venue.name !== "CINCIN" && venue.short !== "CINCIN") return venue;
  return {
    ...venue,
    name: venue.name === "CINCIN" ? "CinCin" : venue.name,
    short: venue.short === "CINCIN" ? "CinCin" : venue.short,
  };
}

export function renderCopy(value: Bilingual, venue: Venue, language: keyof Bilingual) {
  const text = value[language] || value.ro;
  const surrounding = text.replaceAll("{location}", "");
  const allCaps = /\p{Lu}/u.test(surrounding) && !/\p{Ll}/u.test(surrounding);
  return text.replaceAll("{location}", () => allCaps && venue.short === "CinCin" ? "CINCIN" : venue.short);
}

export const smallLogo = (logo: string) => logo === defaultWebsite.logo ? "/logo-small.webp" : logo;
