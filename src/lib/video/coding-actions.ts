"use server";

/** Codification, playlists et annotations (Phase 4 · livraison 3). Cohérence et droits appliqués par la base. */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { videoDbError } from "@/lib/video/errors";
import { drawingSchema } from "@/lib/video/drawing";
import { formatTime } from "@/lib/video/youtube";
import { DEFAULT_CODE_BUTTONS, PLAYLIST_PURPOSES, QUALIFICATIONS } from "@/components/video/labels";

type R = { ok?: boolean; error?: string; message?: string };
const uuid = z.uuid();
const nullable = (v: unknown) => (v === "" || v == null ? null : v);
const SECTOR_CODES = ["gardiennes", "defense", "milieu", "attaque", "couloir_droit", "couloir_gauche", "axe_central"] as const;
const MOMENTS = ["organisation_offensive", "organisation_defensive", "transition_offensive", "transition_defensive", "cpa"] as const;
const err = (e: { message?: string; code?: string } | null, fallback: string, dup?: string) => videoDbError(e, fallback, dup ?? "Cet élément existe déjà.");

// ----------------------------------------------------------------- Boutons de codification
const buttonSchema = z.object({
  label: z.string().trim().min(2, "Nom du bouton requis (2 caractères minimum)").max(40, "40 caractères maximum"),
  hotkey: z.preprocess((v) => (typeof v === "string" ? v.trim().toLowerCase() : v) || null,
    z.string().regex(/^[a-z0-9]$/, "Touche : une lettre ou un chiffre").refine((k) => k !== "i" && k !== "o", "I et O sont réservées au début et à la fin").nullable()),
  qualification: z.enum(QUALIFICATIONS),
  moment: z.preprocess(nullable, z.enum(MOMENTS).nullable()),
  sector_code: z.preprocess(nullable, z.enum(SECTOR_CODES).nullable()),
  pre_s: z.coerce.number().int().min(0, "Avant : 0 à 60 s").max(60, "Avant : 0 à 60 s"),
  post_s: z.coerce.number().int().min(1, "Après : 1 à 120 s").max(120, "Après : 1 à 120 s"),
});
const BTN_DUP = "Ce nom ou cette touche est déjà utilisé par un autre bouton.";

export async function createCodeButton(input: z.input<typeof buttonSchema>): Promise<R> {
  const ctx = await requirePermission("video.write");
  const s = buttonSchema.safeParse(input);
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data: last } = await supabase.from("video_code_buttons").select("sort_order").eq("club_id", ctx.clubId).order("sort_order", { ascending: false }).limit(1);
  const { error } = await supabase.from("video_code_buttons").insert({ club_id: ctx.clubId, ...s.data, sort_order: (last?.[0]?.sort_order ?? 0) + 1 });
  if (error) return { error: err(error, "Bouton refusé.", BTN_DUP) };
  revalidatePath("/video", "layout");
  return { ok: true };
}

export async function updateCodeButton(id: string, patch: Partial<z.input<typeof buttonSchema>>): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const s = buttonSchema.partial().safeParse(patch);
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_code_buttons").update(s.data).eq("id", id).select("id");
  if (error || !data?.length) return { error: err(error, "Modification refusée.", BTN_DUP) };
  revalidatePath("/video", "layout");
  return { ok: true };
}

export async function deleteCodeButton(id: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_code_buttons").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: err(error, "Suppression refusée.") };
  revalidatePath("/video", "layout");
  return { ok: true };
}

/** Installe le jeu de départ, seulement si le club n'a encore aucun bouton. */
export async function seedCodeButtons(): Promise<R> {
  const ctx = await requirePermission("video.write");
  const supabase = await createClient();
  const { count } = await supabase.from("video_code_buttons").select("id", { count: "exact", head: true }).eq("club_id", ctx.clubId);
  if (count) return { error: "Le club a déjà des boutons de codification." };
  const { error } = await supabase.from("video_code_buttons").insert(DEFAULT_CODE_BUTTONS.map((b, i) => ({ club_id: ctx.clubId, ...b, sort_order: i + 1 })));
  if (error) return { error: err(error, "Installation refusée.", BTN_DUP) };
  revalidatePath("/video", "layout");
  return { ok: true };
}

/** Codification en direct : un clic (ou une touche) crée la séquence [t - avant, t + après] sur la vidéo. */
export async function codeClip(videoId: string, buttonId: string, t: number, playerId?: string | null): Promise<R> {
  const ctx = await requirePermission("video.write");
  if (!uuid.safeParse(videoId).success || !uuid.safeParse(buttonId).success) return { error: "Action invalide." };
  if (playerId && !uuid.safeParse(playerId).success) return { error: "Joueuse invalide." };
  if (!Number.isFinite(t) || t < 0 || t > 36000) return { error: "Temps invalide." };
  const supabase = await createClient();
  const [{ data: b }, { data: v }] = await Promise.all([
    supabase.from("video_code_buttons").select("label, qualification, moment, sector_code, pre_s, post_s").eq("id", buttonId).eq("club_id", ctx.clubId).maybeSingle(),
    supabase.from("videos").select("duration_s").eq("id", videoId).eq("club_id", ctx.clubId).maybeSingle(),
  ]);
  if (!b || !v) return { error: "Bouton ou vidéo introuvable." };
  const start = Math.max(0, Math.round((t - b.pre_s) * 10) / 10);
  let end = Math.round((t + b.post_s) * 10) / 10;
  if (v.duration_s != null) end = Math.min(end, v.duration_s);
  if (end <= start) return { error: "Le temps dépasse la durée de la vidéo." };
  const scope = playerId ? "individuel" : b.sector_code ? "sectoriel" : "collectif";
  const { data: clip, error } = await supabase.from("video_clips").insert({
    club_id: ctx.clubId, video_id: videoId, title: b.label, start_s: start, end_s: end, scope,
    sector_code: scope === "sectoriel" ? b.sector_code : null, moment: b.moment, qualification: b.qualification,
  }).select("id").single();
  if (error || !clip) return { error: err(error, "Séquence refusée.") };
  if (playerId) {
    const { error: e2 } = await supabase.from("clip_players").insert({ club_id: ctx.clubId, clip_id: clip.id, player_id: playerId });
    if (e2) {
      await supabase.from("video_clips").delete().eq("id", clip.id);
      return { error: err(e2, "Joueuse refusée.") };
    }
  }
  revalidatePath(`/video/${videoId}`);
  return { ok: true, message: `${b.label} codé à ${formatTime(t)} (${formatTime(start)} → ${formatTime(end)}).` };
}

// ----------------------------------------------------------------- Playlists
const playlistSchema = z.object({
  title: z.string().trim().min(2, "Titre requis (2 caractères minimum)").max(120),
  purpose: z.enum(PLAYLIST_PURPOSES),
  player_id: z.preprocess(nullable, uuid.nullable()),
  description: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(1000, "1000 caractères maximum").nullable()),
});
export type PlaylistFormState = { error?: string } | undefined;

export async function createPlaylist(_: PlaylistFormState, fd: FormData): Promise<PlaylistFormState> {
  const ctx = await requirePermission("video.write");
  const s = playlistSchema.safeParse({ title: fd.get("title"), purpose: fd.get("purpose") || "seance_video", player_id: fd.get("player_id"), description: fd.get("description") });
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_playlists").insert({ club_id: ctx.clubId, ...s.data }).select("id").single();
  if (error || !data) return { error: err(error, "Playlist refusée.") };
  const clip = fd.get("clip_id");
  if (typeof clip === "string" && uuid.safeParse(clip).success) {
    await supabase.from("playlist_items").insert({ club_id: ctx.clubId, playlist_id: data.id, clip_id: clip, sort_order: 1 });
  }
  revalidatePath("/video/playlists");
  redirect(`/video/playlists/${data.id}`);
}

export async function updatePlaylist(id: string, patch: Partial<z.input<typeof playlistSchema>>): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const s = playlistSchema.partial().safeParse(patch);
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_playlists").update(s.data).eq("id", id).select("id");
  if (error || !data?.length) return { error: err(error, "Modification refusée.") };
  revalidatePath("/video/playlists", "layout");
  return { ok: true };
}

export async function deletePlaylist(id: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("video_playlists").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: err(error, "Suppression refusée.") };
  revalidatePath("/video/playlists", "layout");
  redirect("/video/playlists");
}

export async function addToPlaylist(playlistId: string, clipId: string): Promise<R> {
  const ctx = await requirePermission("video.write");
  if (!uuid.safeParse(playlistId).success || !uuid.safeParse(clipId).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data: last } = await supabase.from("playlist_items").select("sort_order").eq("playlist_id", playlistId).order("sort_order", { ascending: false }).limit(1);
  const { error } = await supabase.from("playlist_items").insert({ club_id: ctx.clubId, playlist_id: playlistId, clip_id: clipId, sort_order: (last?.[0]?.sort_order ?? 0) + 1 });
  if (error) return { error: err(error, "Ajout refusé.", "Cette séquence est déjà dans la playlist.") };
  await supabase.from("video_playlists").update({ updated_at: new Date().toISOString() }).eq("id", playlistId);
  revalidatePath(`/video/playlists/${playlistId}`);
  revalidatePath("/video/playlists");
  return { ok: true };
}

/** Déplace un élément d'un cran (échange avec son voisin) puis renumérote 1..n. */
export async function movePlaylistItem(itemId: string, dir: -1 | 1): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(itemId).success || (dir !== -1 && dir !== 1)) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data: it } = await supabase.from("playlist_items").select("playlist_id").eq("id", itemId).maybeSingle();
  if (!it) return { error: "Élément introuvable." };
  const { data: all } = await supabase.from("playlist_items").select("id").eq("playlist_id", it.playlist_id).order("sort_order").order("created_at");
  const ids = (all ?? []).map((x) => x.id);
  const i = ids.indexOf(itemId), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return { ok: true };
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (const [k, id] of ids.entries()) {
    const { error } = await supabase.from("playlist_items").update({ sort_order: k + 1 }).eq("id", id);
    if (error) return { error: err(error, "Déplacement refusé.") };
  }
  revalidatePath(`/video/playlists/${it.playlist_id}`);
  return { ok: true };
}

export async function setPlaylistItemNote(itemId: string, note: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(itemId).success) return { error: "Action invalide." };
  const n = z.string().trim().max(500, "500 caractères maximum").safeParse(note ?? "");
  if (!n.success) return { error: n.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("playlist_items").update({ note: n.data || null }).eq("id", itemId).select("playlist_id");
  if (error || !data?.length) return { error: err(error, "Modification refusée.") };
  revalidatePath(`/video/playlists/${data[0].playlist_id}`);
  return { ok: true };
}

export async function removePlaylistItem(itemId: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(itemId).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("playlist_items").delete().eq("id", itemId).select("playlist_id");
  if (error || !data?.length) return { error: err(error, "Retrait refusé.") };
  revalidatePath(`/video/playlists/${data[0].playlist_id}`);
  revalidatePath("/video/playlists");
  return { ok: true };
}

// ----------------------------------------------------------------- Annotations
const annotationSchema = z.object({
  at_s: z.number().min(0).max(36000).transform((v) => Math.round(v * 10) / 10),
  caption: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(300, "300 caractères maximum").nullable()),
  drawing: drawingSchema,
}).refine((a) => a.caption || a.drawing.length, "Dessine ou écris quelque chose avant d'enregistrer.");

export async function createAnnotation(clipId: string, input: z.input<typeof annotationSchema>): Promise<R> {
  const ctx = await requirePermission("video.write");
  if (!uuid.safeParse(clipId).success) return { error: "Action invalide." };
  const s = annotationSchema.safeParse(input);
  if (!s.success) return { error: s.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.from("clip_annotations").insert({ club_id: ctx.clubId, clip_id: clipId, ...s.data });
  if (error) return { error: err(error, "Annotation refusée.") };
  revalidatePath(`/video/sequences/${clipId}`);
  return { ok: true };
}

export async function deleteAnnotation(id: string): Promise<R> {
  await requirePermission("video.write");
  if (!uuid.safeParse(id).success) return { error: "Action invalide." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("clip_annotations").delete().eq("id", id).select("clip_id");
  if (error || !data?.length) return { error: err(error, "Suppression refusée.") };
  revalidatePath(`/video/sequences/${data[0].clip_id}`);
  return { ok: true };
}
