"use server";

/** Vidéothèque : vidéos (liens YouTube non répertoriés) et séquences. Cohérence et droits appliqués par la base. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { videoDbError } from "@/lib/video/errors";
import { parseTime, parseYouTube } from "@/lib/video/youtube";
import { CLIP_SCOPES, QUALIFICATIONS, VIDEO_KINDS } from "@/components/video/labels";

type R = { ok?: boolean; error?: string };
const dbError = (e: { message?: string; code?: string } | null, fallback: string) => videoDbError(e, fallback);
const uuid = z.uuid();
const nullable = (v: unknown) => (v === "" || v == null ? null : v);
const optText = (max: number) => z.preprocess((v) => v ?? "", z.string().trim().max(max, `${max} caractères maximum`).transform((v) => (v === "" ? null : v)).nullable());
const optDuration = z.preprocess((v) => {
  if (v === "" || v == null) return null;
  return typeof v === "string" ? parseTime(v) ?? Number.NaN : v;
}, z.number("Durée invalide (ex. 1:35:00)").int().min(1).max(36000).nullable());
const SECTOR_CODES = ["gardiennes", "defense", "milieu", "attaque", "couloir_droit", "couloir_gauche", "axe_central"] as const;
const MOMENTS = ["organisation_offensive", "organisation_defensive", "transition_offensive", "transition_defensive", "cpa"] as const;

function touch(videoId?: string) {
  revalidatePath("/video", "layout");
  if (videoId) revalidatePath(`/video/${videoId}`);
}

// ----------------------------------------------------------------- Vidéos
const videoSchema = z.object({
  title: z.string().trim().min(2, "Titre requis (2 caractères minimum)").max(160),
  kind: z.enum(VIDEO_KINDS),
  match_id: z.preprocess(nullable, uuid.nullable()),
  training_session_id: z.preprocess(nullable, uuid.nullable()),
  opponent_id: z.preprocess(nullable, uuid.nullable()),
  recorded_on: z.preprocess(nullable, z.iso.date("Date invalide").nullable()),
  duration_s: optDuration,
  notes: optText(2000),
});

export type VideoFormState = { error?: string } | undefined;

export async function createVideo(_: VideoFormState, fd: FormData): Promise<VideoFormState> {
  const ctx = await requirePermission("video.write");
  const yt = parseYouTube(String(fd.get("url") ?? ""));
  if (!yt) return { error: "Lien YouTube non reconnu. Copie l'adresse depuis le bouton « Partager » de YouTube." };
  const s = videoSchema.safeParse({
    title: fd.get("title"), kind: fd.get("kind") || "match", match_id: fd.get("match_id"), training_session_id: fd.get("training_session_id"),
    opponent_id: fd.get("opponent_id"), recorded_on: fd.get("recorded_on"), duration_s: fd.get("duration"), notes: fd.get("notes"),
  });
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").insert({ club_id: ctx.clubId, provider: "youtube", external_id: yt.id, ...s.data }).select("id").single();
  if (error || !data) return { error: dbError(error, "Ajout refusé.") };
  touch();
  redirect(`/video/${data.id}`);
}

export async function updateVideo(id: string, patch: Partial<z.input<typeof videoSchema>>): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const s = videoSchema.partial().safeParse(patch);
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").update(s.data).eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Modification refusée.") };
  touch(id);
  return { ok: true };
}

export async function deleteVideo(id: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("videos").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: dbError(error, "Suppression refusée.") };
  touch();
  redirect("/video");
}

// ----------------------------------------------------------------- Séquences
const clipSchema = z.object({
  title: z.string().trim().min(2, "Titre de la séquence requis").max(160),
  start_s: z.number().min(0),
  end_s: z.number(),
  scope: z.enum(CLIP_SCOPES),
  sector_code: z.preprocess(nullable, z.enum(SECTOR_CODES).nullable()),
  moment: z.preprocess(nullable, z.enum(MOMENTS).nullable()),
  qualification: z.enum(QUALIFICATIONS),
  fact: optText(1000),
  interpretation: optText(1000),
});

export async function createClip(videoId: string, input: z.input<typeof clipSchema> & { players: string[] }): Promise<R> {
  const ctx = await requirePermission("video.write");
  if (!uuid.safeParse(videoId).success) return { error: "Action invalide." };
  const s = clipSchema.safeParse(input);
  if (!s.success) return { error: s.error.issues[0].message };
  const players = z.array(uuid).max(30).safeParse(input.players ?? []);
  if (!players.success) return { error: "Joueuses invalides." };
  if (s.data.end_s <= s.data.start_s) return { error: "La fin doit suivre le début." };
  if (s.data.scope === "individuel" && !players.data.length) return { error: "Choisis au moins une joueuse pour une séquence individuelle." };
  if (s.data.scope === "sectoriel" && !s.data.sector_code) return { error: "Choisis le secteur." };
  const row = { ...s.data, sector_code: s.data.scope === "sectoriel" ? s.data.sector_code : null };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_clips").insert({ club_id: ctx.clubId, video_id: videoId, ...row }).select("id").single();
  if (error || !data) return { error: dbError(error, "Séquence refusée.") };
  if (players.data.length) {
    const { error: e2 } = await supabase.from("clip_players").insert([...new Set(players.data)].map((p) => ({ club_id: ctx.clubId, clip_id: data.id, player_id: p })));
    if (e2) {
      await supabase.from("video_clips").delete().eq("id", data.id);
      return { error: dbError(e2, "Joueuses refusées.") };
    }
  }
  touch(videoId);
  return { ok: true };
}

export async function updateClip(id: string, patch: Partial<z.input<typeof clipSchema>>): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const s = clipSchema.partial().safeParse(patch);
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_clips").update(s.data).eq("id", id).select("video_id");
  if (error || !data?.length) return { error: dbError(error, "Modification refusée.") };
  touch(data[0].video_id);
  return { ok: true };
}

export async function setClipPlayers(id: string, players: string[]): Promise<R> {
  const ctx = await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const p = z.array(uuid).max(30).safeParse(players);
  if (!p.success) return { error: "Joueuses invalides." };
  const supabase = await createClient();
  const { data: current } = await supabase.from("clip_players").select("player_id").eq("clip_id", id);
  const have = new Set((current ?? []).map((c) => c.player_id));
  const want = new Set(p.data);
  const add = [...want].filter((x) => !have.has(x));
  const remove = [...have].filter((x) => !want.has(x));
  if (add.length) {
    const { error } = await supabase.from("clip_players").insert(add.map((player_id) => ({ club_id: ctx.clubId, clip_id: id, player_id })));
    if (error) return { error: dbError(error, "Ajout refusé.") };
  }
  if (remove.length) {
    const { error } = await supabase.from("clip_players").delete().eq("clip_id", id).in("player_id", remove);
    if (error) return { error: dbError(error, "Retrait refusé.") };
  }
  touch();
  return { ok: true };
}

export async function deleteClip(id: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_clips").delete().eq("id", id).select("video_id");
  if (error || !data?.length) return { error: dbError(error, "Suppression refusée.") };
  touch(data[0].video_id);
  return { ok: true };
}

/** Rend la séquence visible dans l'espace de la joueuse concernée (le fait observé, jamais l'interprétation du staff). */
export async function setClipShared(clipId: string, playerId: string, shared: boolean): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(clipId).success || !uuid.safeParse(playerId).success || typeof shared !== "boolean") return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("clip_players").update({ shared_with_player: shared })
    .eq("clip_id", clipId).eq("player_id", playerId).select("clip_id");
  if (error || !data?.length) return { error: dbError(error, "Modification refusée.") };
  revalidatePath(`/video/sequences/${clipId}`);
  return { ok: true };
}
