/**
 * Moteur « sport science » (pur, sans accès aux données) : tests physiques et charge
 * d'entraînement. Tout est calculé à partir des valeurs saisies ; sans données
 * suffisantes, le résultat est `null` (« Données insuffisantes ») et jamais estimé.
 */

// ----------------------------------------------------------------- Tests physiques
export type Better = "bas" | "haut";
export type Quality =
  | "endurance" | "vitesse" | "acceleration" | "deceleration" | "explosivite"
  | "agilite" | "coordination" | "puissance" | "repetition_efforts" | "recuperation";

export const QUALITY_LABELS: Record<Quality, string> = {
  endurance: "Endurance",
  vitesse: "Vitesse",
  acceleration: "Accélération",
  deceleration: "Décélération",
  explosivite: "Explosivité",
  agilite: "Agilité",
  coordination: "Coordination",
  puissance: "Puissance",
  repetition_efforts: "Répétition des efforts",
  recuperation: "Récupération",
};

export const UNIT_LABELS: Record<string, string> = {
  s: "secondes", cm: "centimètres", m: "mètres", "km/h": "km/h", palier: "palier", bpm: "battements/min", nombre: "nombre",
};

/** Meilleur essai selon le sens du protocole (temps : le plus bas ; saut : le plus haut). */
export function bestTrial(values: (number | null | undefined)[], better: Better): number | null {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  if (!v.length) return null;
  return better === "bas" ? Math.min(...v) : Math.max(...v);
}

/** Indice 0-100 selon le barème (ref_best = 100, ref_limit = 0), borné. Sans barème : null. */
export function physicalIndex(best: number | null, refBest: number | null, refLimit: number | null): number | null {
  if (best == null || refBest == null || refLimit == null || refBest === refLimit) return null;
  const r = Math.max(0, Math.min(1, (best - refLimit) / (refBest - refLimit)));
  return Math.round(r * 1000) / 10;
}

export type Evolution = { first: number; last: number; delta: number; relative: number | null; improved: boolean | null; n: number };

/**
 * Évolution entre le premier et le dernier résultat d'une même version de protocole.
 * `delta` est exprimé dans l'unité du test ; `relative` en % ; `improved` tient compte du sens.
 */
export function evolution(points: { date: string; value: number | null }[], better: Better): Evolution | null {
  const v = points.filter((p) => p.value != null).sort((a, b) => a.date.localeCompare(b.date)) as { date: string; value: number }[];
  if (v.length < 2) return null;
  const first = v[0].value;
  const last = v.at(-1)!.value;
  const delta = Math.round((last - first) * 100) / 100;
  const relative = first === 0 ? null : Math.round(((last - first) / Math.abs(first)) * 1000) / 10;
  const improved = delta === 0 ? null : better === "bas" ? delta < 0 : delta > 0;
  return { first, last, delta, relative, improved, n: v.length };
}

// ----------------------------------------------------------------- Charge d'entraînement
export type LoadSource = "entrainement" | "match" | "complementaire" | "autre";
export type LoadEntry = { playerId: string; date: string; srpe: number; minutes: number; rpe: number; source: LoadSource; label?: string };

const DAY = 86_400_000;
const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const addDays = (iso: string, n: number) => new Date(toDay(iso) + n * DAY).toISOString().slice(0, 10);
/** Lundi de la semaine (ISO) d'une date. */
export const mondayOf = (iso: string) => {
  const d = new Date(toDay(iso));
  return addDays(iso, -((d.getUTCDay() + 6) % 7));
};

/** Repères courants de la littérature (Gabbett 2016, Foster 1998), à adapter par le staff. */
export const LOAD_THRESHOLDS = { acwrLow: 0.8, acwrHigh: 1.3, acwrAlert: 1.5, monotonyHigh: 2 } as const;
/** Historique minimal (jours) avant de calculer un ratio aigu/chronique. */
export const MIN_HISTORY_DAYS = 21;

export type AcwrZone = "sous_charge" | "cible" | "vigilance" | "alerte";
export const ACWR_ZONE_LABELS: Record<AcwrZone, string> = {
  sous_charge: "Sous-charge", cible: "Zone cible", vigilance: "Vigilance", alerte: "Pic de charge",
};
export function acwrZone(v: number | null): AcwrZone | null {
  if (v == null) return null;
  if (v < LOAD_THRESHOLDS.acwrLow) return "sous_charge";
  if (v <= LOAD_THRESHOLDS.acwrHigh) return "cible";
  if (v <= LOAD_THRESHOLDS.acwrAlert) return "vigilance";
  return "alerte";
}

/** Charge quotidienne (somme des sRPE) entre deux dates incluses, jours sans activité = 0. */
export function dailySeries(entries: LoadEntry[], from: string, to: string) {
  const sums = new Map<string, number>();
  for (const e of entries) if (e.date >= from && e.date <= to) sums.set(e.date, (sums.get(e.date) ?? 0) + e.srpe);
  const out: { date: string; load: number }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, load: sums.get(d) ?? 0 });
  return out;
}

export type LoadMetrics = {
  /** Charge des 7 derniers jours (UA). */
  acute: number;
  /** Charge hebdomadaire moyenne des 28 derniers jours (UA). */
  chronic: number | null;
  acwr: number | null;
  zone: AcwrZone | null;
  /** Moyenne ÷ écart-type des charges quotidiennes sur 7 jours (Foster). */
  monotony: number | null;
  /** Charge de la semaine × monotonie. */
  strain: number | null;
  sessions7: number;
  minutes7: number;
  lastDate: string | null;
  historyDays: number;
};

/** Indicateurs de charge d'une joueuse au jour `ref` (inclus). */
export function loadMetrics(entries: LoadEntry[], ref: string): LoadMetrics {
  const past = entries.filter((e) => e.date <= ref);
  const first = past.reduce<string | null>((m, e) => (m == null || e.date < m ? e.date : m), null);
  const historyDays = first ? Math.round((toDay(ref) - toDay(first)) / DAY) + 1 : 0;
  const week = dailySeries(past, addDays(ref, -6), ref);
  const acute = week.reduce((s, d) => s + d.load, 0);
  const in7 = past.filter((e) => e.date >= addDays(ref, -6));
  const sum28 = dailySeries(past, addDays(ref, -27), ref).reduce((s, d) => s + d.load, 0);
  const chronic = historyDays >= MIN_HISTORY_DAYS ? Math.round(sum28 / 4) : null;
  const acwr = chronic != null && chronic > 0 ? Math.round((acute / chronic) * 100) / 100 : null;
  const mean = acute / 7;
  const sd = Math.sqrt(week.reduce((s, d) => s + (d.load - mean) ** 2, 0) / 7);
  const monotony = in7.length >= 2 && sd > 0 ? Math.round((mean / sd) * 100) / 100 : null;
  const strain = monotony != null ? Math.round(acute * monotony) : null;
  return {
    acute, chronic, acwr, zone: acwrZone(acwr), monotony, strain,
    sessions7: in7.length, minutes7: in7.reduce((s, e) => s + e.minutes, 0),
    lastDate: past.reduce<string | null>((m, e) => (m == null || e.date > m ? e.date : m), null),
    historyDays,
  };
}

/** Charge par semaine (lundi → dimanche) sur `weeks` semaines finissant à la semaine de `ref`. */
export function weeklySeries(entries: LoadEntry[], ref: string, weeks: number) {
  const lastMonday = mondayOf(ref);
  const out: { week: string; load: number; sessions: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(lastMonday, -7 * i);
    const end = addDays(start, 6);
    const list = entries.filter((e) => e.date >= start && e.date <= end);
    out.push({ week: start, load: list.reduce((s, e) => s + e.srpe, 0), sessions: list.length });
  }
  return out;
}

/** Moyenne d'équipe par semaine : moyenne des joueuses ayant au moins une activité cette semaine. */
export function teamWeeklyMean(entries: LoadEntry[], ref: string, weeks: number) {
  const players = [...new Set(entries.map((e) => e.playerId))];
  const per = players.map((p) => weeklySeries(entries.filter((e) => e.playerId === p), ref, weeks));
  return weeklySeries([], ref, weeks).map((w, i) => {
    const active = per.map((s) => s[i]).filter((s) => s.sessions > 0);
    return { week: w.week, mean: active.length ? Math.round(active.reduce((s, x) => s + x.load, 0) / active.length) : null, players: active.length };
  });
}

/** Affichage d'une mesure : deux décimales pour les temps, sinon décimales utiles ; virgule française. */
export function formatMeasure(v: number | null | undefined, unit?: string): string {
  if (v == null) return "—";
  const s = unit === "s" ? v.toFixed(2) : String(Math.round(v * 100) / 100);
  return s.replace(".", ",");
}
