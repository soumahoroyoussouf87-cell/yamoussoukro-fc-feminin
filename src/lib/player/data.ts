import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { requireUser, type AccessContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type PlayerSelf = { id: string; first_name: string; last_name: string };

/** Contexte de l'espace joueuse : compte joueuse relié à sa fiche (sinon `player` est nul). */
export const requirePlayer = cache(async (): Promise<{ ctx: AccessContext; player: PlayerSelf | null }> => {
  const ctx = await requireUser();
  if (ctx.isStaff) redirect("/tableau-de-bord");
  const supabase = await createClient();
  const { data } = await supabase.from("players").select("id, first_name, last_name").eq("profile_id", ctx.userId).maybeSingle();
  return { ctx, player: data };
});

/** Appel d'une fonction `player_*` (données de la joueuse connectée uniquement). */
export async function playerRpc<T>(fn: "player_physical_results" | "player_recent_sessions" | "player_development" | "player_videos" | "player_convocations"): Promise<T[]>;
export async function playerRpc<T>(fn: "player_load", args: { p_from: string }): Promise<T[]>;
export async function playerRpc<T>(fn: string, args?: Record<string, unknown>): Promise<T[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn as "player_videos", args as never);
  if (error) throw new Error("Lecture de l'espace joueuse impossible.");
  return (data ?? []) as unknown as T[];
}

export const todayAbidjan = () => new Date().toISOString().slice(0, 10);
