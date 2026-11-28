"use server";

/**
 * Actions du suivi médical (fonctions `public.medical_*`, réservées au staff médical et
 * vérifiées par la base) et du questionnaire de récupération (RLS sport science / médical).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requirePermission, requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { dbError } from "@/lib/phase2/forms";
import { CONTEXT_LABELS, MECHANISM_LABELS, PHASE_LABELS, SIDE_LABELS, WELLNESS_FIELDS, ZONE_LABELS } from "./labels";

type R = { error?: string };
const uuid = z.uuid();
const keys = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const msg = (e: { message?: string; code?: string } | null, fallback: string) =>
  e && (e.code === "23514" || e.code === "42501" || e.code === "P0002") && e.message ? e.message : dbError(e, fallback);

function touch(id?: string) {
  revalidatePath("/medical", "layout");
  revalidatePath("/disponibilites");
  revalidatePath("/effectif", "layout");
  if (id) revalidatePath(`/medical/${id}`);
}

const injurySchema = z.object({
  id: z.preprocess((v) => (v === "" || v == null ? null : v), uuid.nullable()),
  player_id: uuid,
  occurred_on: z.iso.date("Date requise"),
  context: z.enum(keys(CONTEXT_LABELS)),
  mechanism: z.enum(keys(MECHANISM_LABELS)),
  body_zone: z.enum(keys(ZONE_LABELS)),
  side: z.enum(keys(SIDE_LABELS)),
  expected_return_on: z.preprocess((v) => (v === "" || v == null ? null : v), z.iso.date().nullable()),
  care_notes: z.string().trim().max(1000, "1000 caractères maximum").default(""),
});
export type InjuryState = { error?: string } | undefined;

export async function saveInjury(_: InjuryState, form: FormData): Promise<InjuryState> {
  const ctx = await requirePermission("medical.write");
  const s = injurySchema.safeParse(Object.fromEntries(form.entries()));
  if (!s.success) return { error: s.error.issues[0].message };
  const d = s.data;
  if (d.expected_return_on && d.expected_return_on < d.occurred_on) return { error: "Le retour prévu précède la blessure." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("medical_save_injury", {
    p_club: ctx.clubId, p_id: d.id as string, p_player: d.player_id, p_occurred_on: d.occurred_on, p_context: d.context,
    p_mechanism: d.mechanism, p_body_zone: d.body_zone, p_side: d.side, p_expected_return_on: d.expected_return_on as string, p_care_notes: d.care_notes,
  });
  if (error || !data) return { error: msg(error, "Enregistrement refusé.") };
  touch(data);
  redirect(`/medical/${data}${d.id ? "" : "?nouvelle=1"}`);
}

const stepSchema = z.object({
  step_on: z.iso.date("Date requise"),
  phase: z.enum(keys(PHASE_LABELS)),
  note: z.string().trim().max(500, "500 caractères maximum").default(""),
});

export async function addInjuryStep(injuryId: string, _: InjuryState, form: FormData): Promise<InjuryState> {
  await requirePermission("medical.write");
  const s = stepSchema.safeParse(Object.fromEntries(form.entries()));
  if (!uuid.safeParse(injuryId).success) return { error: "Action invalide." };
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.rpc("medical_add_step", { p_injury: injuryId, p_step_on: s.data.step_on, p_phase: s.data.phase, p_note: s.data.note });
  if (error) return { error: msg(error, "Étape refusée.") };
  touch(injuryId);
  return {};
}

export async function deleteInjuryStep(injuryId: string, stepId: string): Promise<R> {
  await requirePermission("medical.write");
  if (!uuid.safeParse(stepId).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("medical_delete_step", { p_step: stepId });
  if (error) return { error: msg(error, "Suppression refusée.") };
  touch(injuryId);
  return {};
}

export async function deleteInjury(id: string): Promise<R> {
  await requirePermission("medical.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("medical_delete_injury", { p_id: id });
  if (error) return { error: msg(error, "Suppression refusée.") };
  touch();
  redirect("/medical");
}

// ----------------------------------------------------------------- Récupération
const scale = z.number().int().min(1, "Échelle de 1 à 5").max(5, "Échelle de 1 à 5").nullable();
const wellnessRow = z.object({
  playerId: uuid,
  sleep_hours: z.number().min(0, "Sommeil : 0 à 16 h").max(16, "Sommeil : 0 à 16 h").nullable(),
  sleep_quality: scale, fatigue: scale, soreness: scale, stress: scale, mood: scale,
});

export async function saveWellness(date: string, rows: z.input<typeof wellnessRow>[]): Promise<R> {
  const ctx = await requireStaff();
  if (!can(ctx, "sportscience.write") && !can(ctx, "medical.write")) return { error: "Action non autorisée pour votre rôle." };
  const s = z.array(wellnessRow).min(1).max(60).safeParse(rows);
  if (!z.iso.date().safeParse(date).success || !s.success) return { error: s.success ? "Date invalide." : s.error.issues[0].message };
  const supabase = await createClient();
  const empty = s.data.filter((r) => WELLNESS_FIELDS.every((f) => r[f] == null)).map((r) => r.playerId);
  const keep = s.data.filter((r) => !empty.includes(r.playerId));
  if (empty.length) {
    const { error } = await supabase.from("wellness_records").delete().eq("recorded_on", date).in("player_id", empty);
    if (error) return { error: dbError(error, "Effacement refusé.") };
  }
  if (keep.length) {
    const { error } = await supabase.from("wellness_records").upsert(
      keep.map(({ playerId, ...v }) => ({ club_id: ctx.clubId, player_id: playerId, recorded_on: date, ...v })),
      { onConflict: "player_id,recorded_on" },
    );
    if (error) return { error: msg(error, "Enregistrement refusé.") };
  }
  revalidatePath("/sport-science/recuperation");
  return {};
}
