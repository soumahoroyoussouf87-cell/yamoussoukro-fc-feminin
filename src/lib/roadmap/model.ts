/**
 * Feuille de route (programme de la journée de match) : modèle de données.
 * Partagé entre le serveur (enregistrement) et le studio graphique (client).
 *
 * Trois blocs enregistrés séparément :
 *   - RoadmapInfo   : informations du match (match_roadmaps.info) ;
 *   - RoadmapItem[] : programme de la journée (table match_roadmap_items) ;
 *   - RoadmapDesign : configuration graphique (match_roadmaps.design).
 */

/** Référence d'image : chemin statique (« /brand/… », « /adversaires/… »), « media:<id> » (médiathèque) ou « player:<id> » (photo de l'effectif). */
export type MediaRef = string | null;

export type RoadmapInfo = {
  competition: string;
  competitionLogo: MediaRef;
  season: string;
  matchday: string;
  /** AAAA-MM-JJ */
  date: string;
  homeName: string;
  homeLogo: MediaRef;
  awayName: string;
  awayLogo: MediaRef;
  stadium: string;
  city: string;
  /** HH:MM */
  kickoff: string;
  title: string;
  slogan: string;
  clubName: string;
  clubTagline: string;
  photo: MediaRef;
  photoKind: "collective" | "individuelle";
  background: MediaRef;
};

export const ICON_KEYS = [
  "reveil", "petit_dejeuner", "repas", "collation", "reunion", "video", "causerie", "rassemblement", "depart",
  "arrivee", "vestiaires", "echauffement", "retour_vestiaires", "entree", "coup_envoi", "fin", "retour",
  "horaire", "soins", "priere", "media", "repos",
] as const;
export type IconKey = (typeof ICON_KEYS)[number];

export const ICON_LABELS: Record<IconKey, string> = {
  reveil: "Réveil", petit_dejeuner: "Petit-déjeuner", repas: "Repas", collation: "Collation", reunion: "Réunion",
  video: "Vidéo", causerie: "Causerie", rassemblement: "Rassemblement", depart: "Bus / départ", arrivee: "Lieu / arrivée",
  vestiaires: "Vestiaires", echauffement: "Échauffement", retour_vestiaires: "Retour vestiaires", entree: "Entrée terrain",
  coup_envoi: "Ballon / coup d'envoi", fin: "Fin du match", retour: "Retour au club", horaire: "Horloge",
  soins: "Soins", priere: "Recueillement", media: "Médias", repos: "Repos",
};

export type RoadmapItem = {
  id: string;
  time: string;
  label: string;
  description: string;
  location: string;
  icon: IconKey;
  /** Couleur d'accent de l'activité (#RRGGBB) ; null = couleur du modèle. */
  color: string | null;
  /** Jour de l'activité par rapport au match : 0 = jour du match, -1 = veille, +1 = lendemain… */
  dayOffset: number;
};

/** Bibliothèque d'activités prédéfinies. */
export const ACTIVITY_LIBRARY: { label: string; icon: IconKey }[] = [
  { label: "Réveil", icon: "reveil" },
  { label: "Petit-déjeuner", icon: "petit_dejeuner" },
  { label: "Repas", icon: "repas" },
  { label: "Collation", icon: "collation" },
  { label: "Réunion technique", icon: "reunion" },
  { label: "Séance vidéo", icon: "video" },
  { label: "Causerie d'avant-match", icon: "causerie" },
  { label: "Rassemblement", icon: "rassemblement" },
  { label: "Départ du club", icon: "depart" },
  { label: "Arrivée au stade", icon: "arrivee" },
  { label: "Passage aux vestiaires", icon: "vestiaires" },
  { label: "Début de l'échauffement", icon: "echauffement" },
  { label: "Retour aux vestiaires", icon: "retour_vestiaires" },
  { label: "Entrée sur le terrain", icon: "entree" },
  { label: "Coup d'envoi", icon: "coup_envoi" },
  { label: "Fin du match", icon: "fin" },
  { label: "Retour au club", icon: "retour" },
];

export const FORMATS = {
  portrait: { label: "Portrait 1080 × 1350", short: "Portrait", width: 1080, height: 1350, scale: 2, print: null },
  carre: { label: "Carré 1080 × 1080", short: "Carré", width: 1080, height: 1080, scale: 2, print: null },
  story: { label: "Story WhatsApp / Instagram 1080 × 1920", short: "Story", width: 1080, height: 1920, scale: 2, print: null },
  paysage: { label: "Paysage 1920 × 1080", short: "Paysage", width: 1920, height: 1080, scale: 2, print: null },
  a4_portrait: { label: "A4 portrait", short: "A4 portrait", width: 1240, height: 1754, scale: 2, print: { w: 595.28, h: 841.89 } },
  a4_paysage: { label: "A4 paysage", short: "A4 paysage", width: 1754, height: 1240, scale: 2, print: { w: 841.89, h: 595.28 } },
} as const;
export type FormatKey = keyof typeof FORMATS;
export const FORMAT_KEYS = Object.keys(FORMATS) as FormatKey[];

export const TEMPLATES = {
  elite: { label: "01 — Elite Matchday", description: "Premium, bleu marine et rose fuchsia, chronologie verticale." },
  institutional: { label: "02 — Institutional", description: "Épuré, fond blanc et bleu marine, très structuré." },
  performance: { label: "03 — Performance", description: "Fond sombre, esprit centre de haute performance, organisation technique." },
  women: { label: "04 — Women Football", description: "Moderne, bleu royal, rose et blanc, formes arrondies." },
} as const;
export type TemplateKey = keyof typeof TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];

export const FONTS = {
  barlow: { label: "Barlow Condensed", css: "var(--font-barlow), 'Arial Narrow', sans-serif" },
  oswald: { label: "Oswald", css: "var(--font-oswald), 'Arial Narrow', sans-serif" },
  anton: { label: "Anton", css: "var(--font-anton), Impact, sans-serif" },
  inter: { label: "Inter", css: "var(--font-inter), Arial, sans-serif" },
} as const;
export type FontKey = keyof typeof FONTS;

/** Palette officielle (modifiable dans le studio). */
export type Palette = { night: string; royal: string; accent: string; light: string; secondary: string };
export const DEFAULT_PALETTE: Palette = { night: "#071B49", royal: "#0057B8", accent: "#EC008C", light: "#FFFFFF", secondary: "#FF8500" };

export type PhotoAdjust = { zoom: number; fx: number; fy: number; brightness: number; contrast: number; opacity: number };
export const DEFAULT_PHOTO: PhotoAdjust = { zoom: 1, fx: 0.5, fy: 0.35, brightness: 100, contrast: 100, opacity: 100 };

// ----------------------------------------------------------------- Éléments graphiques
type ElBase = {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  opacity?: number;
  locked?: boolean;
  hidden?: boolean;
  /** Élément ajouté par l'utilisateur (supprimable). */
  custom?: boolean;
};
export type ShapeEl = ElBase & {
  type: "shape";
  fill: string;
  clip?: string;
  radius?: number;
  border?: string;
  pattern?: "stripes" | "grid" | "dots" | "pitch" | null;
  patternColor?: string;
};
/** Textes liés à une donnée : la modification directe met à jour la donnée elle-même. */
export type TextBind = "title" | "homeName" | "awayName" | "stadium" | "city" | "slogan" | "clubName" | "clubTagline" | "season" | "competition" | "matchday";
export type TextEl = ElBase & {
  type: "text";
  text: string;
  bind?: TextBind;
  font: FontKey;
  size: number;
  weight: number;
  color: string;
  align: "left" | "center" | "right";
  italic?: boolean;
  upper?: boolean;
  spacing?: number;
  lineHeight?: number;
  bg?: string;
  pad?: number;
  radius?: number;
  clip?: string;
  icon?: IconKey | "calendrier" | "horloge" | "lieu";
  iconColor?: string;
  /** Sur une seule ligne : le texte rétrécit au lieu de passer à la ligne. */
  nowrap?: boolean;
  /** Le fond épouse le texte (au lieu de remplir tout le cadre). */
  hug?: boolean;
};
export type ImageBind = "photo" | "homeLogo" | "awayLogo" | "competitionLogo" | "background";
export type ImageEl = ElBase & {
  type: "image";
  src: MediaRef;
  bind?: ImageBind;
  fit: "cover" | "contain";
  round?: boolean;
  bg?: string;
  radius?: number;
  border?: string;
  clip?: string;
  /** Réglages de la photo (cadrage, zoom, luminosité…). */
  adjust?: PhotoAdjust;
  /** Ce qui s'affiche sans image : logo du club en filigrane, pavé du championnat, initiales. */
  fallback?: "club" | "competition" | "initials" | "none";
  fallbackText?: string;
  pad?: number;
};
export type TimelineStyle = {
  timeBg: string;
  timeColor: string;
  labelColor: string;
  descColor: string;
  lineColor: string;
  iconBg: string;
  iconColor: string;
  iconBorder: string;
  kickBg: string;
  kickColor: string;
  card?: string;
  cardBorder?: string;
  radius: number;
  timeShape: "pill" | "slant" | "plain";
  timeFont: FontKey;
  labelFont: FontKey;
  countdown?: boolean;
};
export type TimelineEl = ElBase & { type: "timeline"; columns: 1 | 2; style: TimelineStyle };
export type El = ShapeEl | TextEl | ImageEl | TimelineEl;
export type ElPatch = Partial<Omit<ShapeEl, "type">> & Partial<Omit<TextEl, "type">> & Partial<Omit<ImageEl, "type">> & Partial<Omit<TimelineEl, "type" | "style">> & { style?: Partial<TimelineStyle> };

export type RoadmapDesign = {
  template: TemplateKey;
  format: FormatKey;
  palette: Palette;
  /** Police des titres (affiche entière). */
  displayFont: FontKey;
  photo: PhotoAdjust;
  backgroundOpacity: number;
  /** Modifications de l'éditeur, par « modèle/format » puis par élément. */
  overrides: Record<string, Record<string, ElPatch>>;
  /** Éléments ajoutés (textes, formes), par « modèle/format ». */
  custom: Record<string, El[]>;
};

export const designKey = (d: Pick<RoadmapDesign, "template" | "format">) => `${d.template}/${d.format}`;

export function defaultDesign(): RoadmapDesign {
  return { template: "elite", format: "portrait", palette: { ...DEFAULT_PALETTE }, displayFont: "barlow", photo: { ...DEFAULT_PHOTO }, backgroundOpacity: 25, overrides: {}, custom: {} };
}

export const CLUB_LOGO = "/brand/logo-officiel-yfc.png";
export const CLUB_SYMBOL = "/brand/symbole-yfc-blanc.png";

export function defaultInfo(): RoadmapInfo {
  return {
    competition: "Championnat National de Football Féminin",
    competitionLogo: null,
    season: "",
    matchday: "",
    date: "",
    homeName: "Yamoussoukro FC",
    homeLogo: CLUB_LOGO,
    awayName: "",
    awayLogo: null,
    stadium: "",
    city: "",
    kickoff: "",
    title: "Feuille de route",
    slogan: "Le cœur de la capitale bat avec vous !",
    clubName: "Yamoussoukro FC Féminin",
    clubTagline: "High Performance Center",
    photo: null,
    photoKind: "collective",
    background: null,
  };
}

let seq = 0;
export const newId = () => `a${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Programme type proposé à la création (modifiable). */
export function defaultItems(kickoff: string): RoadmapItem[] {
  const ko = /^\d{2}:\d{2}$/.test(kickoff) ? kickoff : "16:00";
  const at = (min: number) => addMinutes(ko, min);
  const mk = (time: string, label: string, icon: IconKey): RoadmapItem => ({ id: newId(), time, label, description: "", location: "", icon, color: null, dayOffset: 0 });
  return [
    mk(at(-150), "Départ du club", "depart"),
    mk(at(-120), "Arrivée au stade", "arrivee"),
    mk(at(-45), "Début de l'échauffement", "echauffement"),
    mk(ko, "Coup d'envoi", "coup_envoi"),
  ];
}

export function addMinutes(hhmm: string, minutes: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const t = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** « 07:30 » → « 07H30 ». */
export const timeLabel = (hhmm: string) => (/^\d{2}:\d{2}$/.test(hhmm) ? hhmm.replace(":", "H") : hhmm);

const fmtDate = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
/** « 2026-12-05 » → « Samedi 05 décembre 2026 ». */
export function dateLabel(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const s = fmtDate.format(new Date(`${iso}T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** « Journée 6 » → « J6 » ; texte libre conservé. */
export function matchdayShort(matchday: string) {
  const m = /journ[ée]e\s*(\d+)/i.exec(matchday);
  return m ? `J${m[1]}` : matchday.trim();
}

/** Activité « coup d'envoi » (mise en valeur sur l'affiche). */
export function isKickoff(item: Pick<RoadmapItem, "icon" | "label" | "time"> & { dayOffset?: number }, kickoff: string) {
  if (item.dayOffset) return false;
  return item.icon === "coup_envoi" || /coup d.envoi/i.test(item.label) || (!!kickoff && item.time === kickoff && item.icon !== "fin");
}

// ----------------------------------------------------------------- Programme sur plusieurs jours
export const DAY_OFFSETS = [-3, -2, -1, 0, 1] as const;
export const MIN_DAY_OFFSET = -7;
export const MAX_DAY_OFFSET = 7;

/** Date (AAAA-MM-JJ) d'une activité : date du match décalée de « offset » jours ; "" si la date du match manque. */
export function itemDate(matchDate: string, offset: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(matchDate)) return "";
  const d = new Date(`${matchDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** Nom du jour relatif au match : « Jour du match », « Veille du match », « J-2 », « Lendemain »… */
export function relativeDayLabel(offset: number) {
  if (offset === 0) return "Jour du match";
  if (offset === -1) return "Veille du match";
  if (offset === 1) return "Lendemain du match";
  return offset < 0 ? `J${offset}` : `J+${offset}`;
}

const fmtDayShort = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const fmtDayLong = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/** Libellé de saisie : « Ven. 11/12 · Veille du match ». */
export function dayOptionLabel(matchDate: string, offset: number) {
  const iso = itemDate(matchDate, offset);
  const rel = relativeDayLabel(offset);
  return iso ? `${cap(fmtDayShort.format(new Date(`${iso}T12:00:00Z`)))} · ${rel}` : rel;
}

/** En-tête d'un jour sur l'affiche : « Vendredi 11 décembre ». */
export function dayHeading(matchDate: string, offset: number) {
  const iso = itemDate(matchDate, offset);
  return iso ? cap(fmtDayLong.format(new Date(`${iso}T12:00:00Z`))) : relativeDayLabel(offset);
}

/** Programme regroupé par jour (ordre des jours chronologique, ordre de saisie conservé dans chaque jour). */
export function programDays(items: RoadmapItem[]): { offset: number; items: RoadmapItem[] }[] {
  const map = new Map<number, RoadmapItem[]>();
  for (const it of items) {
    const o = it.dayOffset || 0;
    if (!map.has(o)) map.set(o, []);
    map.get(o)!.push(it);
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([offset, list]) => ({ offset, items: list }));
}

/** Le programme couvre-t-il un autre jour que celui du match ? (affichage des dates sur l'affiche) */
export const isMultiDay = (items: RoadmapItem[]) => items.some((i) => (i.dayOffset || 0) !== 0);

/** Écart avec le coup d'envoi, façon « H-2:30 » (modèle Performance). */
export function countdown(time: string, kickoff: string, dayOffset = 0) {
  if (!/^\d{2}:\d{2}$/.test(time) || !/^\d{2}:\d{2}$/.test(kickoff)) return "";
  const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  const d = toMin(time) - toMin(kickoff) + dayOffset * 1440;
  if (d === 0) return "KO";
  const a = Math.abs(d);
  return `H${d < 0 ? "-" : "+"}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

/** URL servie pour une référence d'image (même origine : l'export en image n'est pas bloqué). */
export function mediaUrl(ref: MediaRef): string | null {
  if (!ref) return null;
  if (ref.startsWith("/")) return ref;
  if (ref.startsWith("media:")) return `/competition/feuilles-de-route/media/${ref.slice(6)}`;
  if (ref.startsWith("player:")) return `/competition/feuilles-de-route/media/joueuse/${ref.slice(7)}`;
  return null;
}

/** Complète un design enregistré (anciennes versions, champs manquants). */
export function normalizeDesign(raw: unknown): RoadmapDesign {
  const d = defaultDesign();
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<RoadmapDesign>;
  return {
    template: r.template && r.template in TEMPLATES ? r.template : d.template,
    format: r.format && r.format in FORMATS ? r.format : d.format,
    palette: { ...d.palette, ...(r.palette ?? {}) },
    displayFont: r.displayFont && r.displayFont in FONTS ? r.displayFont : d.displayFont,
    photo: { ...d.photo, ...(r.photo ?? {}) },
    backgroundOpacity: typeof r.backgroundOpacity === "number" ? r.backgroundOpacity : d.backgroundOpacity,
    overrides: r.overrides && typeof r.overrides === "object" ? r.overrides : {},
    custom: r.custom && typeof r.custom === "object" ? r.custom : {},
  };
}

export function normalizeInfo(raw: unknown): RoadmapInfo {
  const r = (raw && typeof raw === "object" ? raw : {}) as Partial<RoadmapInfo>;
  const d = defaultInfo();
  const out = { ...d } as Record<string, unknown>;
  for (const k of Object.keys(d) as (keyof RoadmapInfo)[]) {
    const v = r[k];
    if (v === null || typeof v === "string") out[k] = v;
  }
  if (out.photoKind !== "individuelle") out.photoKind = "collective";
  return out as RoadmapInfo;
}
