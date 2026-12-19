import type { CSSProperties } from "react";

export interface ChecklistFontOption {
  /** Exact Google Fonts family name, or "" for the app's default font. */
  value: string;
  category: "Sans serif" | "Serif" | "Display" | "Handwriting" | "Monospace";
}

/** A large, Google Docs-style font catalog. Loaded lazily — see ensureAllChecklistFontsLoaded. */
export const CHECKLIST_FONT_FAMILY_OPTIONS: ChecklistFontOption[] = [
  { value: "", category: "Sans serif" },
  // Sans serif
  { value: "Roboto", category: "Sans serif" },
  { value: "Open Sans", category: "Sans serif" },
  { value: "Lato", category: "Sans serif" },
  { value: "Montserrat", category: "Sans serif" },
  { value: "Poppins", category: "Sans serif" },
  { value: "Inter", category: "Sans serif" },
  { value: "Nunito", category: "Sans serif" },
  { value: "Raleway", category: "Sans serif" },
  { value: "Work Sans", category: "Sans serif" },
  { value: "Source Sans 3", category: "Sans serif" },
  { value: "Mulish", category: "Sans serif" },
  { value: "Rubik", category: "Sans serif" },
  { value: "Karla", category: "Sans serif" },
  { value: "DM Sans", category: "Sans serif" },
  { value: "Manrope", category: "Sans serif" },
  { value: "Barlow", category: "Sans serif" },
  { value: "Quicksand", category: "Sans serif" },
  { value: "Figtree", category: "Sans serif" },
  { value: "Outfit", category: "Sans serif" },
  { value: "Urbanist", category: "Sans serif" },
  { value: "Josefin Sans", category: "Sans serif" },
  { value: "Space Grotesk", category: "Sans serif" },
  { value: "Plus Jakarta Sans", category: "Sans serif" },
  { value: "Noto Sans", category: "Sans serif" },
  { value: "PT Sans", category: "Sans serif" },
  { value: "Oxygen", category: "Sans serif" },
  { value: "Cabin", category: "Sans serif" },
  { value: "Hind", category: "Sans serif" },
  { value: "Heebo", category: "Sans serif" },
  { value: "Fira Sans", category: "Sans serif" },
  // Serif
  { value: "Playfair Display", category: "Serif" },
  { value: "Merriweather", category: "Serif" },
  { value: "Lora", category: "Serif" },
  { value: "PT Serif", category: "Serif" },
  { value: "Noto Serif", category: "Serif" },
  { value: "Libre Baskerville", category: "Serif" },
  { value: "Cormorant Garamond", category: "Serif" },
  { value: "Crimson Text", category: "Serif" },
  { value: "EB Garamond", category: "Serif" },
  { value: "Bitter", category: "Serif" },
  { value: "Spectral", category: "Serif" },
  { value: "Domine", category: "Serif" },
  { value: "Vollkorn", category: "Serif" },
  { value: "Alegreya", category: "Serif" },
  { value: "Zilla Slab", category: "Serif" },
  { value: "Source Serif 4", category: "Serif" },
  { value: "Frank Ruhl Libre", category: "Serif" },
  { value: "Cardo", category: "Serif" },
  // Monospace
  { value: "JetBrains Mono", category: "Monospace" },
  { value: "Roboto Mono", category: "Monospace" },
  { value: "Source Code Pro", category: "Monospace" },
  { value: "IBM Plex Mono", category: "Monospace" },
  { value: "Space Mono", category: "Monospace" },
  { value: "Fira Code", category: "Monospace" },
  { value: "Inconsolata", category: "Monospace" },
  { value: "Courier Prime", category: "Monospace" },
  { value: "Ubuntu Mono", category: "Monospace" },
  // Display
  { value: "Abril Fatface", category: "Display" },
  { value: "Bebas Neue", category: "Display" },
  { value: "Comfortaa", category: "Display" },
  { value: "Righteous", category: "Display" },
  { value: "Archivo Black", category: "Display" },
  { value: "Alfa Slab One", category: "Display" },
  { value: "Passion One", category: "Display" },
  { value: "Fredoka", category: "Display" },
  { value: "Baloo 2", category: "Display" },
  // Handwriting
  { value: "Pacifico", category: "Handwriting" },
  { value: "Dancing Script", category: "Handwriting" },
  { value: "Caveat", category: "Handwriting" },
  { value: "Satisfy", category: "Handwriting" },
  { value: "Great Vibes", category: "Handwriting" },
  { value: "Lobster", category: "Handwriting" },
  { value: "Permanent Marker", category: "Handwriting" },
  { value: "Shadows Into Light", category: "Handwriting" },
  { value: "Indie Flower", category: "Handwriting" },
  { value: "Amatic SC", category: "Handwriting" },
  { value: "Patrick Hand", category: "Handwriting" },
  { value: "Kalam", category: "Handwriting" },
];

export const CHECKLIST_FONT_SIZE_MIN = 10;
export const CHECKLIST_FONT_SIZE_MAX = 28;
export const CHECKLIST_FONT_SIZE_DEFAULT = 14;
export const CHECKLIST_FONT_FAMILY_DEFAULT = "";

export function isChecklistFontFamily(value: unknown): value is string {
  if (typeof value !== "string") return false;
  return CHECKLIST_FONT_FAMILY_OPTIONS.some((option) => option.value === value);
}

export function isChecklistFontSize(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= CHECKLIST_FONT_SIZE_MIN &&
    value <= CHECKLIST_FONT_SIZE_MAX
  );
}

export function getChecklistFontStyle(family: string, sizePx: number): CSSProperties {
  return {
    ...(family ? { fontFamily: `"${family}", sans-serif` } : {}),
    fontSize: `${sizePx}px`,
  };
}

const loadedGoogleFontLinks = new Set<string>();

function injectGoogleFontsLink(id: string, families: string[]) {
  if (typeof document === "undefined" || families.length === 0) return;
  if (loadedGoogleFontLinks.has(id) || document.getElementById(id)) return;
  loadedGoogleFontLinks.add(id);
  const query = families
    .map((family) => `family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@400;500;600;700`)
    .join("&");
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?${query}&display=swap`;
  document.head.appendChild(link);
}

/** Loads just the one family the user has selected, so the live checklist renders correctly. */
export function ensureChecklistFontLoaded(family: string) {
  if (!family) return;
  injectGoogleFontsLink(`checklist-font-${family.replace(/\s+/g, "-").toLowerCase()}`, [family]);
}

/** Loads every catalog font in one request — call only when the font picker is actually opened. */
export function ensureAllChecklistFontsLoaded() {
  injectGoogleFontsLink(
    "checklist-google-fonts-all",
    CHECKLIST_FONT_FAMILY_OPTIONS.map((option) => option.value).filter(Boolean)
  );
}
