"use server";

/** Saisies de la joueuse : RPE d'une séance récente et questionnaire de récupération. */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WELLNESS_FIELDS } from "@/lib/medical/labels";

type R = { error?: string };

export async function setMySessionRpe(sessionId: string, rpe: number): Promise<R> {
  const ctx = await requireUser();
  if (ctx.isStaff) return { error: "Réservé aux joueuses." };
  if (!z.uuid().safeParse(sessionId).success || !Number.isInteger(rpe) || rpe < 0 || rpe > 10) return { error: "RPE entre 0 et 10." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("player_set_session_rpe", { p_session: sessionId, p_rpe: rpe });
  if (error) return { error: error.code === "23514" || error.code === "42501" ? error.message : "Enregistrement refusé." };
  revalidatePath("/espace-joueuse", "layout");
  return {};
}

const scale = z.number().int().min(1, "Échelle de 1 à 5").max(5, "Échelle de 1 à 5").nullable();
const wellness = z.object({
  sleep_hours: z.number().min(0, "Sommeil : 0 à 16 h").max(16, "Sommeil : 0 à 16 h").nullable(),
  sleep_quality: scale, fatigue: scale, soreness: scale, stress: scale, mood: scale,
});

export async function saveMyWellness(date: string, values: z.input<typeof wellness>): Promise<R> {
  const ctx = await requireUser();
  if (ctx.isStaff) return { error: "Réservé aux joueuses." };
  const s = wellness.safeParse(values);
  if (!z.iso.date().safeParse(date).success || !s.success) return { error: s.success ? "Date invalide." : s.error.issues[0].message };
  const supabase = await createClient();
  const { data: me } = await supabase.from("players").select("id, club_id").eq("profile_id", ctx.userId).maybeSingle();
  if (!me) return { error: "Compte non relié à une fiche joueuse." };
  if (WELLNESS_FIELDS.every((f) => s.data[f] == null)) {
    const { error } = await supabase.from("wellness_records").delete().eq("player_id", me.id).eq("recorded_on", date);
    return error ? { error: "Effacement refusé." } : {};
  }
  const { error } = await supabase.from("wellness_records").upsert(
    { club_id: me.club_id, player_id: me.id, recorded_on: date, ...s.data }, { onConflict: "player_id,recorded_on" });
  if (error) return { error: error.code === "42501" ? "Seuls aujourd'hui et hier peuvent être renseignés." : error.code === "23514" ? error.message : "Enregistrement refusé." };
  revalidatePath("/espace-joueuse", "layout");
  return {};
}
