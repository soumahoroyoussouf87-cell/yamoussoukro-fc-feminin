export const VIDEO_KINDS = ["match", "entrainement", "adversaire", "autre"] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number];
export const VIDEO_KIND_LABELS: Record<VideoKind, string> = { match: "Match", entrainement: "Entraînement", adversaire: "Analyse adverse", autre: "Autre" };
export const VIDEO_KIND_PLURAL: Record<VideoKind, string> = { match: "Matchs", entrainement: "Entraînements", adversaire: "Analyse adverse", autre: "Autres vidéos" };

export const CLIP_SCOPES = ["individuel", "sectoriel", "collectif"] as const;
export type ClipScope = (typeof CLIP_SCOPES)[number];
export const CLIP_SCOPE_LABELS: Record<ClipScope, string> = { individuel: "Individuelle", sectoriel: "Sectorielle", collectif: "Collective" };

/** Qualification couleur du cahier des charges. */
export const QUALIFICATIONS = ["positive", "a_corriger", "a_ameliorer", "reference", "objectif", "neutre"] as const;
export type Qualification = (typeof QUALIFICATIONS)[number];
export const QUALIFICATION_META: Record<Qualification, { label: string; color: string }> = {
  positive: { label: "Positive", color: "#16a34a" },
  a_corriger: { label: "À corriger", color: "#dc2626" },
  a_ameliorer: { label: "À améliorer", color: "#ea580c" },
  reference: { label: "Référence", color: "#2563eb" },
  objectif: { label: "Objectif", color: "#7c3aed" },
  neutre: { label: "Neutre", color: "#6b7280" },
};
