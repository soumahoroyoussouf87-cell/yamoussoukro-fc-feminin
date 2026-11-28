/** Libellés du suivi médical (aucun diagnostic) et de la récupération. */
export const CONTEXT_LABELS = { entrainement: "Entraînement", match: "Match", hors_football: "Hors football", inconnu: "Inconnu" } as const;
export const MECHANISM_LABELS = { contact: "Avec contact", sans_contact: "Sans contact", surutilisation: "Surutilisation", inconnu: "Inconnu" } as const;
export const ZONE_LABELS = {
  tete_cou: "Tête / cou", epaule: "Épaule", bras_coude: "Bras / coude", poignet_main: "Poignet / main", dos_lombaires: "Dos / lombaires",
  thorax_abdomen: "Thorax / abdomen", hanche_aine: "Hanche / aine", cuisse_avant: "Cuisse (avant)", cuisse_arriere: "Cuisse (arrière)",
  genou: "Genou", jambe_mollet: "Jambe / mollet", cheville: "Cheville", pied: "Pied", autre: "Autre",
} as const;
export const SIDE_LABELS = { gauche: "Gauche", droite: "Droite", bilateral: "Les deux", sans_objet: "Sans objet" } as const;
export const PHASE_LABELS = {
  soins: "Soins", reathletisation: "Réathlétisation", reprise_individuelle: "Reprise individuelle",
  reprise_partielle: "Reprise partielle avec le groupe", reprise_complete: "Reprise complète",
} as const;
/** Effet de chaque étape sur la disponibilité vue par le staff. */
export const PHASE_AVAILABILITY = {
  soins: "Indisponible", reathletisation: "Indisponible", reprise_individuelle: "Indisponible",
  reprise_partielle: "Restreinte", reprise_complete: "Disponible",
} as const;
export type Phase = keyof typeof PHASE_LABELS;

export type InjuryStep = { id: string; step_on: string; phase: Phase; note: string | null; created_at: string };
export type Injury = {
  id: string; player_id: string; occurred_on: string; context: keyof typeof CONTEXT_LABELS; mechanism: keyof typeof MECHANISM_LABELS;
  body_zone: keyof typeof ZONE_LABELS; side: keyof typeof SIDE_LABELS; phase: Phase; expected_return_on: string | null;
  returned_on: string | null; care_notes: string | null; created_at: string; steps: InjuryStep[];
};

/** Jours d'absence : de la blessure au retour complet (ou à aujourd'hui). */
export function daysOut(i: Pick<Injury, "occurred_on" | "returned_on">, today: string) {
  const end = i.returned_on ?? today;
  return Math.max(0, Math.round((Date.parse(end) - Date.parse(i.occurred_on)) / 86_400_000));
}

// ----------------------------------------------------------------- Récupération
export const WELLNESS_FIELDS = ["sleep_hours", "sleep_quality", "fatigue", "soreness", "stress", "mood"] as const;
export type WellnessField = (typeof WELLNESS_FIELDS)[number];
export const WELLNESS_LABELS: Record<WellnessField, string> = {
  sleep_hours: "Sommeil (h)", sleep_quality: "Qualité du sommeil", fatigue: "Fatigue", soreness: "Courbatures", stress: "Stress", mood: "Humeur",
};
export const WELLNESS_HINTS: Record<WellnessField, string> = {
  sleep_hours: "0 à 16", sleep_quality: "1 très mauvais · 5 excellent", fatigue: "1 très fraîche · 5 épuisée",
  soreness: "1 aucune · 5 très fortes", stress: "1 détendue · 5 très stressée", mood: "1 très mauvaise · 5 excellente",
};
/** Valeur à surveiller (repère pour le staff, jamais un diagnostic). */
export function wellnessFlag(field: WellnessField, v: number | null | undefined) {
  if (v == null) return false;
  if (field === "sleep_hours") return v < 6;
  if (field === "sleep_quality" || field === "mood") return v <= 2;
  return v >= 4;
}
