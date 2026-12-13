/**
 * Rapports bilan : les 7 domaines, leurs droits et les périodes fixes.
 * Les mêmes règles de droits sont appliquées par la base (`app.can_report_domain`).
 */
export const BILAN_DOMAINS = ["general", "coach", "performance", "medical", "video", "competition", "tactique", "joueuses"] as const;
export type BilanDomain = (typeof BILAN_DOMAINS)[number];

export const DOMAIN_META: Record<BilanDomain, { label: string; title: string; description: string }> = {
  general: { label: "Général", title: "Bilan général", description: "Vue d'ensemble de la saison (ou du mois choisi) : chiffres clés de chaque domaine et synthèses validées par le staff, sur un seul document." },
  coach: { label: "Coach", title: "Bilan du coach", description: "Séances, thèmes travaillés, présences, axes relevés après les matchs, plans de développement et tâches du staff." },
  performance: { label: "Performance", title: "Bilan performance", description: "IPI et dimensions, tests physiques, charges d'entraînement (sRPE), GPS et récupération." },
  medical: { label: "Médical", title: "Bilan médical", description: "Blessures, jours d'absence, retours au jeu et disponibilités. Rédigé par le staff médical, consultable par l'entraîneur principal et l'administrateur." },
  video: { label: "Analyse vidéo", title: "Bilan analyse vidéo", description: "Vidéos, séquences codées par qualification et par moment, playlists et partages aux joueuses." },
  competition: { label: "Compétition", title: "Bilan compétition", description: "Résultats, buts, points, classement, buteuses, passeuses et temps de jeu." },
  tactique: { label: "Tactique", title: "Bilan tactique", description: "IPC, maîtrise du projet de jeu, moments, secteurs, systèmes utilisés et coups de pied arrêtés." },
  joueuses: { label: "Joueuses", title: "Bilan des joueuses", description: "Une ligne par joueuse : matchs, minutes, buts, présences, IPI, charge et indisponibilités." },
};

type Perms = { has(p: string): boolean };

export function canReadDomain(p: Perms, d: BilanDomain) {
  if (d !== "medical" && !p.has("reports.read")) return false;
  switch (d) {
    case "medical": return p.has("medical.read") || p.has("medical.report.read");
    case "general": return p.has("reports.read");
    case "coach": return p.has("reports.read");
    case "performance": return p.has("evaluations.read") || p.has("sportscience.read");
    case "video": return p.has("video.read");
    case "competition": return p.has("matches.read");
    case "tactique": return p.has("evaluations.read");
    case "joueuses": return p.has("players.read") && p.has("evaluations.read");
  }
}

export function canWriteDomain(p: Perms, d: BilanDomain) {
  if (d === "medical") return p.has("medical.write");
  return canReadDomain(p, d) && p.has("reports.write");
}

export const isDomain = (v: unknown): v is BilanDomain => typeof v === "string" && (BILAN_DOMAINS as readonly string[]).includes(v);

// ----------------------------------------------------------------- Périodes fixes
export type BilanPeriod = { key: string; label: string; from: string; to: string; kind: "saison" | "mois" };

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Bilan de la saison active puis un bilan par mois (du plus récent au plus ancien), jusqu'au mois en cours. */
export function bilanPeriods(season: { id: string; label: string; starts_on: string; ends_on: string } | null, today: string): BilanPeriod[] {
  const out: BilanPeriod[] = [];
  if (season) out.push({ key: `saison:${season.id}`, label: `Saison ${season.label}`, from: season.starts_on, to: season.ends_on, kind: "saison" });
  const start = season?.starts_on ?? `${Number(today.slice(0, 4)) - 1}${today.slice(4, 7)}-01`;
  const end = season && season.ends_on < today ? season.ends_on : today;
  let y = Number(end.slice(0, 4));
  let m = Number(end.slice(5, 7));
  const sy = Number(start.slice(0, 4));
  const sm = Number(start.slice(5, 7));
  for (let i = 0; i < 24 && (y > sy || (y === sy && m >= sm)); i++) {
    out.push({ key: `mois:${y}-${pad(m)}`, label: `${MONTHS[m - 1].charAt(0).toUpperCase()}${MONTHS[m - 1].slice(1)} ${y}`, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}`, kind: "mois" });
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

export function pickBilanPeriod(list: BilanPeriod[], key: string | string[] | undefined) {
  const k = Array.isArray(key) ? key[0] : key;
  return list.find((p) => p.key === k) ?? list[0];
}

/** Titre affiché : « Bilan général de la saison » / « Bilan général du mois ». */
export function domainTitle(d: BilanDomain, p: { kind: "saison" | "mois" }) {
  return d === "general" ? `Bilan général ${p.kind === "saison" ? "de la saison" : "du mois"}` : DOMAIN_META[d].title;
}

export const REVIEW_STATUS_LABELS = { brouillon: "Brouillon", valide: "Validé" } as const;
