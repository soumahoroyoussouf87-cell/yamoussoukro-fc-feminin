"use server";

/**
 * Actions serveur « sport science » (tests physiques, RPE hors entraînement). Écritures sous la
 * session de l'utilisateur : RLS, versionnage des protocoles, copie du protocole dans chaque
 * résultat, calcul du meilleur essai et de l'indice, validation et verrouillage par la base.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission, requireStaff, can } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbError } from "@/lib/phase2/forms";
import { getScope } from "@/lib/phase2/data";

type R = { error?: string };
const uuid = z.uuid();
const optText = (max: number) => z.string().trim().max(max, `${max} caractères maximum`).transform((v) => (v === "" ? null : v)).nullable();
const nullable = (v: unknown) => (v === "" || v == null ? null : v);

function touch(id?: string) {
  revalidatePath("/sport-science", "layout");
  if (id) revalidatePath(`/sport-science/tests-physiques/${id}`);
}

// ----------------------------------------------------------------- Séances de tests physiques
const sessionSchema = z.object({
  tested_on: z.iso.date("Date requise"),
  title: z.string().trim().min(2, "Titre requis").max(160),
  location: z.preprocess((v) => v ?? "", optText(160)),
  conditions: z.preprocess((v) => v ?? "", optText(1000)),
  training_session_id: z.preprocess(nullable, uuid.nullable()),
});

export type PhysicalCreateState = { error?: string; fieldErrors?: Record<string, string> } | undefined;

export async function createPhysicalSession(_: PhysicalCreateState, form: FormData): Promise<PhysicalCreateState> {
  const ctx = await requirePermission("sportscience.write");
  const parsed = sessionSchema.safeParse(Object.fromEntries(form.entries()));
  const protocolIds = form.getAll("protocol_ids").map(String).filter((v) => uuid.safeParse(v).success);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { error: "Certains champs sont invalides.", fieldErrors: fe };
  }
  if (!protocolIds.length) return { error: "Choisissez au moins un test.", fieldErrors: { protocol_ids: "Au moins un test" } };
  const supabase = await createClient();
  const scope = await getScope(ctx);
  const { data, error } = await supabase
    .from("physical_test_sessions")
    .insert({ club_id: ctx.clubId, season_id: scope.seasonId, ...parsed.data, protocol_ids: protocolIds.slice(0, 15) })
    .select("id")
    .single();
  if (error || !data) return { error: dbError(error, "Création refusée.") };
  touch();
  redirect(`/sport-science/tests-physiques/${data.id}?nouvelle=1`);
}

export async function updatePhysicalSession(id: string, patch: { title?: string; tested_on?: string; location?: string | null; conditions?: string | null; notes?: string | null; protocol_ids?: string[]; player_ids?: string[] }): Promise<R> {
  await requirePermission("sportscience.write");
  const s = z.object({
    title: z.string().trim().min(2, "Titre requis").max(160).optional(),
    tested_on: z.iso.date().optional(),
    location: optText(160).optional(),
    conditions: optText(1000).optional(),
    notes: optText(2000).optional(),
    protocol_ids: z.array(uuid).min(1, "Au moins un test").max(15).optional(),
    player_ids: z.array(uuid).max(60).optional(),
  }).safeParse(patch);
  if (!uuid.safeParse(id).success || !s.success) return { error: s.success ? "Action invalide." : s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("physical_test_sessions").update(s.data).eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Modification refusée.") };
  touch(id);
  return {};
}

export async function setPhysicalSessionStatus(id: string, to: string): Promise<R> {
  await requireStaff();
  const st = z.enum(["brouillon", "soumis", "valide", "publie", "archive"]).safeParse(to);
  if (!uuid.safeParse(id).success || !st.success) return { error: "Action invalide." };
  const supabase = await createClient();
  if (["soumis", "valide", "publie"].includes(st.data)) {
    const { data: rows } = await supabase.from("physical_test_results").select("best_value").eq("test_session_id", id).not("best_value", "is", null).limit(1);
    if (!rows?.length) return { error: "Aucun résultat saisi : renseignez au moins un test avant de soumettre." };
  }
  const { data, error } = await supabase.from("physical_test_sessions").update({ status: st.data }).eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Changement de statut refusé pour votre rôle.") };
  touch(id);
  return {};
}

export async function deletePhysicalSession(id: string): Promise<R> {
  await requirePermission("sportscience.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("physical_test_sessions").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Suppression refusée.") };
  touch();
  redirect("/sport-science/tests-physiques");
}

/** Essais d'une joueuse pour un test (une ligne). Tableau vide et note vide = effacer la ligne. */
export async function savePhysicalResults(sessionId: string, rows: { protocolId: string; playerId: string; trials: (number | null)[]; notes?: string | null }[]): Promise<R> {
  const ctx = await requirePermission("sportscience.write");
  const s = z.array(z.object({
    protocolId: uuid, playerId: uuid,
    trials: z.array(z.number().min(0, "Valeur positive").max(100000, "Valeur trop grande").nullable()).max(10),
    notes: optText(500).optional(),
  })).min(1).max(200).safeParse(rows);
  if (!uuid.safeParse(sessionId).success || !s.success) return { error: s.success ? "Action invalide." : s.error.issues[0].message };
  const supabase = await createClient();
  const { data: existing } = await supabase.from("physical_test_results").select("protocol_id, player_id, notes").eq("test_session_id", sessionId);
  const prev = new Map((existing ?? []).map((e) => [`${e.protocol_id}|${e.player_id}`, e]));
  const upserts = [];
  for (const r of s.data) {
    // Les essais vides en fin de liste ne sont pas conservés.
    const trials = [...r.trials];
    while (trials.length && trials.at(-1) == null) trials.pop();
    const notes = r.notes !== undefined ? r.notes : prev.get(`${r.protocolId}|${r.playerId}`)?.notes ?? null;
    if (!trials.length && !notes) {
      if (prev.has(`${r.protocolId}|${r.playerId}`)) {
        const { error } = await supabase.from("physical_test_results").delete()
          .eq("test_session_id", sessionId).eq("protocol_id", r.protocolId).eq("player_id", r.playerId);
        if (error) return { error: dbError(error, "Effacement refusé.") };
      }
      continue;
    }
    upserts.push({ club_id: ctx.clubId, test_session_id: sessionId, protocol_id: r.protocolId, player_id: r.playerId, trial_values: trials as number[], notes });
  }
  if (upserts.length) {
    const { error } = await supabase.from("physical_test_results").upsert(upserts, { onConflict: "test_session_id,protocol_id,player_id" });
    if (error) return { error: error.message?.includes("essais") ? error.message : dbError(error, "Enregistrement refusé.") };
  }
  return {};
}

// ----------------------------------------------------------------- Protocoles
const protocolSchema = z.object({
  name: z.string().trim().min(2, "Nom requis").max(120).optional(),
  objective: optText(500).optional(),
  setup: z.string().trim().min(5, "Décrivez les conditions").max(2000).optional(),
  trials: z.number().int().min(1).max(10).optional(),
  ref_best: z.number().min(0).max(100000).nullable().optional(),
  ref_limit: z.number().min(0).max(100000).nullable().optional(),
  active: z.boolean().optional(),
});

export async function updatePhysicalProtocol(id: string, patch: z.input<typeof protocolSchema>): Promise<R> {
  await requirePermission("sportscience.write");
  const s = protocolSchema.safeParse(patch);
  if (!uuid.safeParse(id).success || !s.success) return { error: s.success ? "Action invalide." : s.error.issues[0].message };
  if ((s.data.ref_best === null) !== (s.data.ref_limit === null)) return { error: "Barème : renseignez les deux valeurs, ou aucune." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("physical_test_protocols").update(s.data).eq("id", id).select("id");
  if (error || !data?.length) {
    return { error: error?.code === "23514" && !error.message.includes("ne changent pas")
      ? "Barème incohérent : la valeur « 100 » doit être meilleure que la valeur « 0 » dans le sens du test."
      : dbError(error, "Modification refusée.") };
  }
  touch();
  return {};
}

const newProtocolSchema = z.object({
  name: z.string().trim().min(2, "Nom requis").max(120),
  quality: z.enum(["endurance", "vitesse", "acceleration", "deceleration", "explosivite", "agilite", "coordination", "puissance", "repetition_efforts", "recuperation"]),
  unit: z.enum(["s", "cm", "m", "km/h", "palier", "bpm", "nombre"]),
  better: z.enum(["bas", "haut"]),
  trials: z.coerce.number().int().min(1, "Au moins 1 essai").max(10, "10 essais maximum"),
  setup: z.string().trim().min(5, "Décrivez les conditions").max(2000),
  objective: z.preprocess((v) => v ?? "", optText(500)),
});

export type ProtocolCreateState = { error?: string; fieldErrors?: Record<string, string>; ok?: boolean } | undefined;

export async function createPhysicalProtocol(_: ProtocolCreateState, form: FormData): Promise<ProtocolCreateState> {
  const ctx = await requirePermission("sportscience.write");
  const parsed = newProtocolSchema.safeParse(Object.fromEntries(form.entries()));
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { error: "Certains champs sont invalides.", fieldErrors: fe };
  }
  const base = parsed.data.name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40) || "test";
  const supabase = await createClient();
  const { data: max } = await supabase.from("physical_test_protocols").select("sort_order").eq("club_id", ctx.clubId).order("sort_order", { ascending: false }).limit(1);
  const { error } = await supabase.from("physical_test_protocols").insert({
    club_id: ctx.clubId, code: `${base}_${Date.now().toString(36).slice(-4)}`, ...parsed.data, sort_order: (max?.[0]?.sort_order ?? 0) + 1,
  });
  if (error) return { error: dbError(error, "Création refusée.") };
  touch();
  return { ok: true };
}

// ----------------------------------------------------------------- RPE hors entraînement
const canLoad = (ctx: Awaited<ReturnType<typeof requireStaff>>) => can(ctx, "sportscience.write") || can(ctx, "planning.write");

/** RPE de match, une ligne par joueuse. RPE vide = ligne supprimée. */
export async function saveMatchRpe(matchId: string, rows: { playerId: string; minutes: number | null; rpe: number | null }[]): Promise<R> {
  const ctx = await requireStaff();
  if (!canLoad(ctx)) return { error: "Action non autorisée pour votre rôle." };
  const s = z.array(z.object({
    playerId: uuid,
    minutes: z.number().int().min(1, "Minutes : au moins 1").max(300, "Minutes : 300 maximum").nullable(),
    rpe: z.number().int().min(0, "RPE entre 0 et 10").max(10, "RPE entre 0 et 10").nullable(),
  })).min(1).max(60).safeParse(rows);
  if (!uuid.safeParse(matchId).success || !s.success) return { error: s.success ? "Action invalide." : s.error.issues[0].message };
  const supabase = await createClient();
  const keep = s.data.filter((r) => r.rpe != null && r.minutes != null);
  const drop = s.data.filter((r) => r.rpe == null).map((r) => r.playerId);
  if (drop.length) {
    const { error } = await supabase.from("rpe_records").delete().eq("match_id", matchId).in("player_id", drop);
    if (error) return { error: dbError(error, "Effacement refusé.") };
  }
  if (keep.length) {
    // La date est recalculée par la base à partir du coup d'envoi.
    const { error } = await supabase.from("rpe_records").upsert(
      keep.map((r) => ({ club_id: ctx.clubId, player_id: r.playerId, source: "match", match_id: matchId, activity_on: "2000-01-01", minutes: r.minutes!, rpe: r.rpe! })),
      { onConflict: "match_id,player_id" },
    );
    if (error) return { error: error.code === "23514" ? error.message : dbError(error, "Enregistrement refusé.") };
  }
  touch();
  return {};
}

const extraSchema = z.object({
  activity_on: z.iso.date("Date requise"),
  source: z.enum(["complementaire", "autre"]),
  label: z.string().trim().min(2, "Intitulé requis").max(160),
  minutes: z.coerce.number().int().min(1, "Au moins 1 minute").max(300, "300 minutes maximum"),
  rpe: z.coerce.number().int().min(0, "RPE entre 0 et 10").max(10, "RPE entre 0 et 10"),
});

export type ExtraState = { error?: string; fieldErrors?: Record<string, string>; ok?: number } | undefined;

/** Séance complémentaire (même durée et même RPE pour les joueuses cochées). */
export async function createExtraActivity(_: ExtraState, form: FormData): Promise<ExtraState> {
  const ctx = await requireStaff();
  if (!canLoad(ctx)) return { error: "Action non autorisée pour votre rôle." };
  const parsed = extraSchema.safeParse(Object.fromEntries(form.entries()));
  const players = form.getAll("player_ids").map(String).filter((v) => uuid.safeParse(v).success).slice(0, 60);
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { error: "Certains champs sont invalides.", fieldErrors: fe };
  }
  if (!players.length) return { error: "Cochez au moins une joueuse.", fieldErrors: { player_ids: "Au moins une joueuse" } };
  const supabase = await createClient();
  const { error } = await supabase.from("rpe_records").insert(players.map((p) => ({ club_id: ctx.clubId, player_id: p, ...parsed.data })));
  if (error) return { error: error.code === "23514" ? error.message : dbError(error, "Enregistrement refusé.") };
  touch();
  return { ok: players.length };
}

export async function deleteRpeRecord(id: string): Promise<R> {
  const ctx = await requireStaff();
  if (!canLoad(ctx) || !uuid.safeParse(id).success) return { error: "Action non autorisée." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("rpe_records").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Suppression refusée.") };
  touch();
  return {};
}

// ----------------------------------------------------------------- Données GPS
const metricSchema = z.object({
  duration_min: z.number().positive().max(600).optional(),
  total_distance_m: z.number().min(0).max(30000).optional(),
  hsr_distance_m: z.number().min(0).max(15000).optional(),
  sprint_distance_m: z.number().min(0).max(10000).optional(),
  max_speed_kmh: z.number().positive().max(45).optional(),
  sprints: z.number().int().min(0).max(500).optional(),
  accelerations: z.number().int().min(0).max(2000).optional(),
  decelerations: z.number().int().min(0).max(2000).optional(),
  hr_avg: z.number().int().min(30).max(230).optional(),
  hr_max: z.number().int().min(30).max(240).optional(),
  player_load: z.number().min(0).max(5000).optional(),
}).refine((m) => Object.keys(m).length > 0, { message: "Ligne sans aucune mesure." });

const gpsImportSchema = z.object({
  session_date: z.iso.date("Date requise"),
  label: z.string().trim().min(2, "Intitulé requis").max(160),
  source: z.enum(["statsports", "catapult", "polar", "playertek", "autre"]),
  file_name: z.string().max(255).nullable(),
  training_session_id: uuid.nullable(),
  match_id: uuid.nullable(),
  notes: optText(1000),
  rows: z.array(z.object({
    playerId: uuid,
    drill: z.string().max(120),
    metrics: metricSchema,
    raw: z.record(z.string(), z.string()),
  })).min(1, "Aucune ligne à importer.").max(1000, "1 000 lignes maximum par importation."),
});

/** Importe un fichier GPS déjà lu et vérifié dans le navigateur. Tout ou rien. */
export async function importGps(payload: z.input<typeof gpsImportSchema>): Promise<R & { id?: string }> {
  const ctx = await requirePermission("sportscience.write");
  const s = gpsImportSchema.safeParse(payload);
  if (!s.success) return { error: s.error.issues[0].message };
  const { rows, ...meta } = s.data;
  const keys = new Set<string>();
  for (const r of rows) {
    const k = `${r.playerId}|${r.drill}`;
    if (keys.has(k)) return { error: "Deux lignes pour la même joueuse et le même exercice : retirez le doublon." };
    keys.add(k);
  }
  const supabase = await createClient();
  const { data: session, error } = await supabase.from("gps_sessions").insert({ club_id: ctx.clubId, ...meta }).select("id").single();
  if (error || !session) return { error: error?.code === "23514" ? error.message : dbError(error, "Importation refusée.") };
  for (let i = 0; i < rows.length; i += 200) {
    const { error: e } = await supabase.from("gps_metrics").insert(rows.slice(i, i + 200).map((r) => ({
      club_id: ctx.clubId, gps_session_id: session.id, player_id: r.playerId, drill: r.drill, raw: r.raw, ...r.metrics,
    })));
    if (e) {
      await supabase.from("gps_sessions").delete().eq("id", session.id);
      return { error: e.code === "23514" ? `Ligne refusée par la base : ${e.message}` : dbError(e, "Importation refusée : rien n'a été enregistré.") };
    }
  }
  revalidatePath("/sport-science", "layout");
  return { id: session.id };
}

export async function deleteGpsSession(id: string): Promise<R> {
  await requirePermission("sportscience.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("gps_sessions").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Suppression refusée.") };
  revalidatePath("/sport-science", "layout");
  redirect("/sport-science/gps");
}

// ----------------------------------------------------------------- Pesées
const measurementRow = z.object({
  playerId: uuid,
  weight_kg: z.number().min(25, "Poids : 25 à 150 kg").max(150, "Poids : 25 à 150 kg").nullable(),
  height_cm: z.number().int("Taille en cm entiers").min(120, "Taille : 120 à 210 cm").max(210, "Taille : 120 à 210 cm").nullable(),
});

/** Enregistre les pesées d'un jour. Un poids vidé efface la pesée de ce jour. */
export async function saveMeasurements(date: string, rows: z.input<typeof measurementRow>[]): Promise<R> {
  const ctx = await requireStaff();
  if (!can(ctx, "sportscience.write") && !can(ctx, "medical.write")) return { error: "Action non autorisée pour votre rôle." };
  const s = z.array(measurementRow).min(1).max(60).safeParse(rows);
  if (!z.iso.date().safeParse(date).success || !s.success) return { error: s.success ? "Date invalide." : s.error.issues[0].message };
  const supabase = await createClient();
  const empty = s.data.filter((r) => r.weight_kg == null).map((r) => r.playerId);
  const keep = s.data.filter((r) => r.weight_kg != null);
  if (keep.some((r) => r.height_cm == null)) return { error: "Indiquez la taille pour calculer l'IMC." };
  if (empty.length) {
    const { error } = await supabase.from("body_measurements").delete().eq("measured_on", date).in("player_id", empty);
    if (error) return { error: dbError(error, "Effacement refusé.") };
  }
  if (keep.length) {
    const { error } = await supabase.from("body_measurements").upsert(
      keep.map((r) => ({ club_id: ctx.clubId, player_id: r.playerId, measured_on: date, weight_kg: r.weight_kg!, height_cm: r.height_cm! })),
      { onConflict: "player_id,measured_on" },
    );
    if (error) return { error: error.code === "23514" && error.message ? error.message : dbError(error, "Enregistrement refusé.") };
  }
  revalidatePath("/sport-science/pesees");
  revalidatePath("/effectif", "layout");
  return {};
}
