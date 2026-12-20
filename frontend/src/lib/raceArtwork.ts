// Artwork is illustrative. Livery selection here does not change the team's race entry.
import type { RaceCalendarEvent } from "./raceCalendar";
import daytona from "../assets/races/2027/daytona.webp";
import sebring from "../assets/races/2027/sebring.webp";
import nurburgring from "../assets/races/2027/nurburgring.webp";
import watkinsGlen from "../assets/races/2027/watkins-glen.webp";
import spa from "../assets/races/2027/spa.webp";
import suzuka from "../assets/races/2027/suzuka.webp";
import silverstone from "../assets/races/2027/silverstone.webp";
import creventic from "../assets/races/2027/creventic.webp";
import previousSpa from "../assets/images/spa-porsche-cup-black.png";

export type RaceArtwork = { src: string; alt: string };

const artwork = {
  daytona: { src: daytona, alt: "Inca Edition Porsche 911 GT3 R racing under fireworks at Daytona" },
  sebring: { src: sebring, alt: "Original Porsche 911 GT3 R at Sebring in golden light" },
  nurburgring: { src: nurburgring, alt: "Spectrum Porsche 911 GT3 R among spectators and flags at the Nürburgring" },
  watkins: { src: watkinsGlen, alt: "Inca Edition Porsche 911 GT3 R at Watkins Glen" },
  spa: { src: spa, alt: "Spectrum Porsche 911 GT3 R at Spa-Francorchamps at night" },
  suzuka: { src: suzuka, alt: "Spectrum Porsche 911 GT3 R at Suzuka" },
  silverstone: { src: silverstone, alt: "Inca Edition Porsche 911 GT3 R at Silverstone" },
  creventic: { src: creventic, alt: "The Clean Sector Porsche 911 GT3 Cup at Spa-Francorchamps" },
} satisfies Record<string, RaceArtwork>;

export function getRaceArtwork(event: RaceCalendarEvent): RaceArtwork | undefined {
  const key = [event.slug, event.name, event.track].join(" ").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (event.season === 2026 && key.includes("spa")) {
    return { src: previousSpa, alt: "The Clean Sector Porsche 911 GT3 Cup at Spa" };
  }
  if (event.season !== 2027) return undefined;
  if (key.includes("creventic")) return artwork.creventic;
  if (key.includes("daytona")) return artwork.daytona;
  if (key.includes("sebring")) return artwork.sebring;
  if (/nurburgring|nuerburgring|nurburgr/.test(key)) return artwork.nurburgring;
  if (key.includes("watkins")) return artwork.watkins;
  if (key.includes("spa")) return artwork.spa;
  if (key.includes("suzuka")) return artwork.suzuka;
  if (key.includes("silverstone")) return artwork.silverstone;
  return undefined;
}
