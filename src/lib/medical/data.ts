import "server-only";
import type { AccessContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Injury } from "./labels";

/** Blessures du club (ou d'une joueuse) : passe par la fonction réservée au staff médical. */
export async function loadInjuries(ctx: AccessContext, playerId?: string): Promise<Injury[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("medical_injuries", { p_club: ctx.clubId, ...(playerId ? { p_player: playerId } : {}) });
  if (error) throw new Error("Lecture du suivi médical impossible.");
  return (data ?? []) as unknown as Injury[];
}
