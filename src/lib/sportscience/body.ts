/** Pesées : calculs partagés entre l'écran, la fiche joueuse et les actions. */

/** IMC = poids (kg) / taille (m)², arrondi à 0,1 — même formule que la colonne calculée en base. */
export function bmi(weightKg: number | null | undefined, heightCm: number | null | undefined): number | null {
  if (weightKg == null || heightCm == null || heightCm <= 0) return null;
  return Math.round((weightKg * 10000) / (heightCm * heightCm) * 10) / 10;
}

export const fmt1 = (n: number | null | undefined) =>
  n == null ? "—" : n.toLocaleString("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });

export const fmtDelta = (n: number | null | undefined) =>
  n == null ? "—" : n === 0 ? "0" : `${n > 0 ? "+" : "−"}${fmt1(Math.abs(n))}`;

export const BMI_NOTE =
  "IMC indicatif : ne pas l'utiliser seul pour fixer un poids cible, surtout chez les sportives et les moins de 18 ans. Peser dans des conditions comparables (même moment de la journée, même tenue).";

export type Measurement = { player_id: string; measured_on: string; weight_kg: number; height_cm: number; bmi: number | null };
