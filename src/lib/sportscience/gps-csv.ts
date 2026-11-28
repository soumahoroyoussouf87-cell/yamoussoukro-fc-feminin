/**
 * Lecture des exports CSV des capteurs GPS (STATSports, Catapult, Polar, PlayerTek…), dans le
 * navigateur. Rien n'est inventé : une cellule vide reste vide, une valeur illisible est signalée.
 * Seules des conversions d'unité explicites sont faites (m/s → km/h, h:mm:ss → minutes, km → m).
 */

export type GpsField =
  | "player" | "shirt" | "drill" | "date"
  | "duration_min" | "total_distance_m" | "hsr_distance_m" | "sprint_distance_m" | "max_speed_kmh"
  | "sprints" | "accelerations" | "decelerations" | "hr_avg" | "hr_max" | "player_load";

export const METRIC_FIELDS = [
  "duration_min", "total_distance_m", "hsr_distance_m", "sprint_distance_m", "max_speed_kmh",
  "sprints", "accelerations", "decelerations", "hr_avg", "hr_max", "player_load",
] as const;
export type MetricField = (typeof METRIC_FIELDS)[number];

export const FIELD_LABELS: Record<GpsField, string> = {
  player: "Joueuse (nom)",
  shirt: "Numéro de maillot",
  drill: "Exercice / période",
  date: "Date",
  duration_min: "Durée (min)",
  total_distance_m: "Distance totale (m)",
  hsr_distance_m: "Distance à haute intensité (m)",
  sprint_distance_m: "Distance en sprint (m)",
  max_speed_kmh: "Vitesse maximale (km/h)",
  sprints: "Nombre de sprints",
  accelerations: "Accélérations",
  decelerations: "Décélérations",
  hr_avg: "FC moyenne (bpm)",
  hr_max: "FC maximale (bpm)",
  player_load: "Charge mécanique (Player Load / DSL)",
};

export const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/]+/g, " ").trim();

/** Noms de colonnes connus (normalisés), du plus précis au plus général. */
const ALIASES: Record<GpsField, string[]> = {
  player: ["player name", "player display name", "athlete name", "athlete", "player", "joueuse", "nom joueuse", "nom", "name"],
  shirt: ["shirt number", "jersey number", "jersey", "shirt", "numero", "dossard", "number"],
  drill: ["drill title", "drill name", "drill", "period name", "period", "split name", "segment", "exercice", "phase"],
  date: ["session date", "date"],
  duration_min: ["total duration", "duration", "session duration", "total time", "duree", "temps total", "temps"],
  total_distance_m: ["total distance", "distance total", "distance totale", "total distance m", "distance m", "distance"],
  hsr_distance_m: ["high speed running absolute", "high speed running", "hsr distance", "hsr", "high speed distance", "distance haute intensite", "distance haute vitesse"],
  sprint_distance_m: ["sprint distance", "sprint distance m", "distance sprint", "distance en sprint"],
  max_speed_kmh: ["max speed", "maximum speed", "top speed", "max velocity", "maximum velocity", "vitesse max", "vitesse maximale", "vmax"],
  sprints: ["sprints", "number of sprints", "sprint efforts", "nombre de sprints", "nb sprints"],
  accelerations: ["accelerations", "accels", "number of accelerations", "acc", "accelerations nb"],
  decelerations: ["decelerations", "decels", "number of decelerations", "dec", "decelerations nb"],
  hr_avg: ["average heart rate", "avg heart rate", "heart rate avg", "hr avg", "fc moyenne", "fc moy"],
  hr_max: ["max heart rate", "maximum heart rate", "heart rate max", "hr max", "fc max", "fc maximale"],
  player_load: ["player load", "total player load", "dynamic stress load", "dsl", "charge mecanique"],
};

// ----------------------------------------------------------------- CSV
export function detectDelimiter(text: string): string {
  const line = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const counts = [";", ",", "\t"].map((d) => [d, line.split(d).length] as const).sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ",";
}

/** Analyse CSV (guillemets, séparateurs dans les guillemets, BOM, fins de ligne Windows). */
export function parseCsv(text: string, delimiter = detectDelimiter(text)): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row.map((x) => x.trim()));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row.map((x) => x.trim()));
  return rows;
}

// ----------------------------------------------------------------- En-têtes
const headerScore = (cells: string[]) => cells.filter((c) => guessField(c) != null).length;

/** Ligne d'en-tête : la première des 10 premières lignes qui contient au moins 3 colonnes reconnues. */
export function findHeaderRow(rows: string[][]): number {
  let best = 0;
  let score = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const s = headerScore(rows[i]);
    if (s >= 3) return i;
    if (s > score) { score = s; best = i; }
  }
  return best;
}

export function guessField(header: string): GpsField | null {
  const h = norm(header).replace(/\s*\((m|km\/h|m\/s|min|bpm|s|au|km)\)\s*$/, "").replace(/ (m|km\/h|m\/s|min|bpm|km)$/, "").trim();
  for (const [field, list] of Object.entries(ALIASES) as [GpsField, string[]][]) if (list.includes(h)) return field;
  // Correspondance partielle, seulement pour des alias de plus de 5 lettres.
  for (const [field, list] of Object.entries(ALIASES) as [GpsField, string[]][]) {
    if (list.some((a) => a.length > 5 && h.startsWith(a))) return field;
  }
  return null;
}

/** Correspondance automatique colonne → champ (un champ n'est attribué qu'une fois). */
export function autoMapping(headers: string[]): (GpsField | null)[] {
  const used = new Set<GpsField>();
  return headers.map((h) => {
    const f = guessField(h);
    if (!f || used.has(f)) return null;
    used.add(f);
    return f;
  });
}

// ----------------------------------------------------------------- Valeurs
/** Nombre lisible : virgule ou point décimal, espaces de milliers. NaN si illisible, null si vide. */
export function toNumber(v: string | undefined): number | null {
  if (v == null) return null;
  const t = v.trim().replace(/\s| /g, "");
  if (t === "" || t === "-" || t === "--") return null;
  const n = Number(/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, "") : t.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

/** Durée en minutes : « 01:32:10 », « 92:10 » (min:s) ou un nombre de minutes. */
export function toMinutes(v: string | undefined, header = ""): number | null {
  if (v == null || v.trim() === "") return null;
  const t = v.trim();
  const m = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (m) {
    const r = m[3] != null ? +m[1] * 60 + +m[2] + +m[3] / 60 : +m[1] + +m[2] / 60;
    return Math.round(r * 10) / 10;
  }
  const n = toNumber(t);
  if (n == null || Number.isNaN(n)) return n;
  if (/\(s\)|seconds|secondes/i.test(header)) return Math.round((n / 60) * 10) / 10;
  if (/\(h\)|hours|heures/i.test(header)) return Math.round(n * 600) / 10;
  return Math.round(n * 10) / 10;
}

/** Date d'un export : AAAA-MM-JJ, JJ/MM/AAAA ou JJ-MM-AAAA. */
export function toIsoDate(v: string | undefined): string | null {
  if (!v) return null;
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export type ParsedMetric = Partial<Record<MetricField, number>>;
export type ParsedRow = {
  line: number; playerText: string; shirt: number | null; drill: string; date: string | null;
  metrics: ParsedMetric; problems: string[]; raw: Record<string, string>;
};

const INTEGER: MetricField[] = ["sprints", "accelerations", "decelerations", "hr_avg", "hr_max"];

/** Transforme les lignes du fichier selon la correspondance choisie. */
export function extractRows(headers: string[], body: string[][], mapping: (GpsField | null)[], offset = 2): ParsedRow[] {
  const col = (f: GpsField) => mapping.indexOf(f);
  const speedInMs = col("max_speed_kmh") >= 0 && /m\/s|ms-1|m s/i.test(headers[col("max_speed_kmh")]);
  const distInKm = (f: GpsField) => col(f) >= 0 && /\(km\)|\bkm\b/i.test(headers[col(f)]) && !/km\/h/i.test(headers[col(f)]);
  return body.map((cells, i) => {
    const get = (f: GpsField) => (col(f) >= 0 ? cells[col(f)] : undefined);
    const problems: string[] = [];
    const metrics: ParsedMetric = {};
    for (const f of METRIC_FIELDS) {
      if (col(f) < 0) continue;
      let n = f === "duration_min" ? toMinutes(get(f), headers[col(f)]) : toNumber(get(f));
      if (n == null) continue;
      if (Number.isNaN(n)) { problems.push(`${FIELD_LABELS[f]} illisible (« ${get(f)} »)`); continue; }
      if (f === "max_speed_kmh" && speedInMs) n = Math.round(n * 36) / 10;
      if ((f === "total_distance_m" || f === "hsr_distance_m" || f === "sprint_distance_m") && distInKm(f)) n = Math.round(n * 10000) / 10;
      if (INTEGER.includes(f)) n = Math.round(n);
      else n = Math.round(n * 10) / 10;
      metrics[f] = n;
    }
    const shirt = toNumber(get("shirt"));
    const raw: Record<string, string> = {};
    headers.forEach((h, j) => { if (cells[j] != null && cells[j] !== "" && h) raw[h.slice(0, 80)] = cells[j].slice(0, 200); });
    return {
      line: i + offset, playerText: (get("player") ?? "").trim(), shirt: shirt != null && Number.isInteger(shirt) ? shirt : null,
      drill: (get("drill") ?? "").trim().slice(0, 120), date: toIsoDate(get("date")), metrics, problems: [...problems, ...plausibility(metrics)], raw,
    };
  });
}

/** Valeurs hors des bornes enregistrables : signalées, jamais corrigées. */
export function plausibility(m: ParsedMetric): string[] {
  const out: string[] = [];
  const bounds: Partial<Record<MetricField, [number, number]>> = {
    duration_min: [0.1, 600], total_distance_m: [0, 30000], hsr_distance_m: [0, 15000], sprint_distance_m: [0, 10000],
    max_speed_kmh: [0.1, 45], sprints: [0, 500], accelerations: [0, 2000], decelerations: [0, 2000], hr_avg: [30, 230], hr_max: [30, 240], player_load: [0, 5000],
  };
  for (const [f, [lo, hi]] of Object.entries(bounds) as [MetricField, [number, number]][]) {
    const v = m[f];
    if (v != null && (v < lo || v > hi)) out.push(`${FIELD_LABELS[f]} hors limites (${String(v).replace(".", ",")})`);
  }
  if (m.hsr_distance_m != null && m.total_distance_m != null && m.hsr_distance_m > m.total_distance_m) out.push("Distance à haute intensité supérieure à la distance totale");
  if (m.sprint_distance_m != null && m.total_distance_m != null && m.sprint_distance_m > m.total_distance_m) out.push("Distance en sprint supérieure à la distance totale");
  if (m.hr_avg != null && m.hr_max != null && m.hr_avg > m.hr_max) out.push("FC moyenne supérieure à la FC maximale");
  return out;
}

// ----------------------------------------------------------------- Joueuses
export type PlayerRef = { id: string; firstName: string; lastName: string; shirt: number | null };

/**
 * Joueuse correspondant au texte du fichier : nom complet (dans les deux ordres), puis nom seul ou
 * prénom + initiale s'ils sont uniques, puis numéro de maillot. Null si ambigu : le staff choisit.
 */
export function matchPlayer(text: string, shirt: number | null, players: PlayerRef[]): string | null {
  const t = norm(text);
  if (t) {
    const full = players.filter((p) => {
      const a = norm(`${p.firstName} ${p.lastName}`);
      const b = norm(`${p.lastName} ${p.firstName}`);
      return t === a || t === b;
    });
    if (full.length === 1) return full[0].id;
    const tokens = t.split(" ");
    const byLast = players.filter((p) => norm(p.lastName) === t || (tokens.length > 1 && tokens.includes(norm(p.lastName)) && tokens.some((x) => norm(p.firstName).startsWith(x.replace(/\.$/, "")) && x.length >= 1)));
    if (byLast.length === 1) return byLast[0].id;
  }
  if (shirt != null) {
    const s = players.filter((p) => p.shirt === shirt);
    if (s.length === 1) return s[0].id;
  }
  return null;
}
