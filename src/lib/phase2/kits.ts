/** Tenues officielles du club, choisies sur la délégation (photos dans public/maillots). */
export const KITS = {
  domicile: { label: "Domicile", colors: "Bleu / rose", image: "/maillots/domicile.jpg" },
  exterieur: { label: "Extérieur", colors: "Blanc / bleu ciel", image: "/maillots/exterieur.jpg" },
} as const;

export type KitId = keyof typeof KITS;

export const isKit = (v: unknown): v is KitId => typeof v === "string" && v in KITS;
