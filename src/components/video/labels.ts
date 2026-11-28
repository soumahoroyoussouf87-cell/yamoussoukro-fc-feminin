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

export const PLAYLIST_PURPOSES = ["seance_video", "individuel", "sectoriel", "collectif", "adversaire", "autre"] as const;
export type PlaylistPurpose = (typeof PLAYLIST_PURPOSES)[number];
export const PLAYLIST_PURPOSE_LABELS: Record<PlaylistPurpose, string> = {
  seance_video: "Séance vidéo", individuel: "Individuelle", sectoriel: "Sectorielle", collectif: "Collective", adversaire: "Analyse adverse", autre: "Autre",
};

/** Jeu de départ proposé (configuration, modifiable) : touche, qualification, moment, marges avant / après. */
export const DEFAULT_CODE_BUTTONS = [
  { label: "Récupération haute", hotkey: "r", qualification: "positive", moment: "transition_offensive", pre_s: 5, post_s: 10 },
  { label: "Perte de balle", hotkey: "p", qualification: "a_corriger", moment: "transition_defensive", pre_s: 5, post_s: 10 },
  { label: "Occasion créée", hotkey: "c", qualification: "positive", moment: "organisation_offensive", pre_s: 10, post_s: 5 },
  { label: "Occasion concédée", hotkey: "x", qualification: "a_corriger", moment: "organisation_defensive", pre_s: 10, post_s: 5 },
  { label: "But marqué", hotkey: "b", qualification: "reference", moment: "organisation_offensive", pre_s: 15, post_s: 5 },
  { label: "But encaissé", hotkey: "e", qualification: "a_corriger", moment: "organisation_defensive", pre_s: 15, post_s: 5 },
  { label: "Pressing", hotkey: "h", qualification: "neutre", moment: "organisation_defensive", pre_s: 3, post_s: 10 },
  { label: "Coup de pied arrêté", hotkey: "a", qualification: "neutre", moment: "cpa", pre_s: 3, post_s: 12 },
  { label: "Duel gagné", hotkey: "d", qualification: "positive", moment: null, pre_s: 3, post_s: 4 },
] as const;
