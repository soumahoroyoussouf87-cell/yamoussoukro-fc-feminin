import { Anton, Oswald } from "next/font/google";

/** Polices supplémentaires du studio Feuille de route (Barlow Condensed et Inter sont chargées par l'application). */
const oswald = Oswald({ variable: "--font-oswald", subsets: ["latin"], weight: ["500", "600", "700"], display: "swap" });
const anton = Anton({ variable: "--font-anton", subsets: ["latin"], weight: "400", display: "swap" });

export const roadmapFontsClass = `${oswald.variable} ${anton.variable}`;
