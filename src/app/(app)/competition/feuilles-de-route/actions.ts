"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getRoadmap, infoFromMatch } from "@/lib/roadmap/data";
import { ICON_KEYS, defaultDesign, defaultInfo, defaultItems, normalizeDesign, normalizeInfo, MAX_DAY_OFFSET, MIN_DAY_OFFSET, type RoadmapItem } from "@/lib/roadmap/model";

const LIST = "/competition/feuilles-de-route";

const itemSchema = z.object({
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide"),
  label: z.string().trim().min(1, "Intitulé obligatoire").max(80),
  description: z.string().max(200).default(""),
  location: z.string().max(80).default(""),
  icon: z.enum(ICON_KEYS),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  dayOffset: z.number().int().min(MIN_DAY_OFFSET).max(MAX_DAY_OFFSET).default(0),
});

const saveSchema = z.object({
  title: z.string().trim().min(1).max(120),
  info: z.record(z.string(), z.unknown()),
  design: z.record(z.string(), z.unknown()),
  items: z.array(itemSchema).max(40, "40 activités au maximum"),
  thumbnail: z.string().startsWith("data:image/jpeg;base64,").max(300000).nullable().optional(),
});

export type SaveResult = { ok: true; savedAt: string } | { ok: false; error: string };

/** Sauvegarde (automatique ou manuelle) : infos, programme et design en une transaction. */
export async function saveRoadmap(id: string, payload: unknown): Promise<SaveResult> {
  await requirePermission("roadmaps.write");
  const parsed = saveSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Données invalides" };
  const p = parsed.data;
  const design = normalizeDesign(p.design);
  if (JSON.stringify(design).length > 380000) return { ok: false, error: "Design trop volumineux : réinitialisez quelques éléments." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_match_roadmap", {
    p_roadmap: id,
    p_title: p.title,
    p_info: normalizeInfo(p.info),
    p_design: design,
    p_items: p.items,
    p_thumbnail: p.thumbnail ?? undefined,
  });
  if (error) return { ok: false, error: "Enregistrement impossible. Vérifiez vos droits et votre connexion." };
  return { ok: true, savedAt: String(data) };
}

export async function setRoadmapStatus(id: string, status: "brouillon" | "valide") {
  await requirePermission("roadmaps.write");
  const supabase = await createClient();
  const { error } = await supabase.from("match_roadmaps").update({ status }).eq("id", id);
  if (error) return { ok: false as const, error: "Changement de statut impossible." };
  revalidatePath(LIST);
  return { ok: true as const };
}

/** Nouvelle feuille de route, pré-remplie depuis le calendrier si une rencontre est choisie. */
export async function createRoadmap(formData: FormData) {
  const ctx = await requirePermission("roadmaps.write");
  const matchId = String(formData.get("match_id") ?? "") || null;
  const supabase = await createClient();
  const info = { ...defaultInfo(), ...(matchId ? (await infoFromMatch(matchId)) ?? {} : {}) };
  const { data, error } = await supabase
    .from("match_roadmaps")
    .insert({ club_id: ctx.clubId, match_id: matchId, title: titleFor(info.matchday, info.awayName, info.homeName), info, design: defaultDesign() })
    .select("id")
    .single();
  if (error || !data) redirect(`${LIST}?erreur=creation`);
  await insertItems(ctx.clubId, data.id, defaultItems(info.kickoff));
  revalidatePath(LIST);
  redirect(`${LIST}/${data.id}`);
}

function titleFor(matchday: string, away: string, home: string) {
  const opp = /yamoussoukro/i.test(home) ? away : home;
  return `Feuille de route${matchday ? ` ${matchday}` : ""}${opp ? ` — ${opp}` : ""}`.slice(0, 120);
}

async function insertItems(clubId: string, roadmapId: string, items: RoadmapItem[]) {
  if (!items.length) return;
  const supabase = await createClient();
  await supabase.from("match_roadmap_items").insert(items.map((i, k) => ({
    club_id: clubId, roadmap_id: roadmapId, position: k, time: i.time, label: i.label,
    description: i.description || null, location: i.location || null, icon: i.icon, color: i.color, day_offset: i.dayOffset || 0,
  })));
}

/**
 * Duplique une feuille de route (programme et design conservés).
 * Si une autre rencontre est choisie, les informations du match sont reprises du calendrier.
 */
export async function duplicateRoadmap(formData: FormData) {
  const ctx = await requirePermission("roadmaps.write");
  const sourceId = String(formData.get("source_id") ?? "");
  const matchId = String(formData.get("match_id") ?? "") || null;
  const src = await getRoadmap(sourceId);
  if (!src) redirect(`${LIST}?erreur=introuvable`);
  const fresh = matchId && matchId !== src.matchId ? await infoFromMatch(matchId) : null;
  const info = { ...src.info, ...(fresh ?? {}) };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("match_roadmaps")
    .insert({ club_id: ctx.clubId, match_id: matchId ?? src.matchId, title: fresh ? titleFor(info.matchday, info.awayName, info.homeName) : `${src.title} (copie)`.slice(0, 120), info, design: src.design })
    .select("id")
    .single();
  if (error || !data) redirect(`${LIST}?erreur=duplication`);
  await insertItems(ctx.clubId, data.id, src.items);
  revalidatePath(LIST);
  redirect(`${LIST}/${data.id}`);
}

export async function deleteRoadmap(formData: FormData) {
  await requirePermission("roadmaps.write");
  const supabase = await createClient();
  await supabase.from("match_roadmaps").delete().eq("id", String(formData.get("id") ?? ""));
  revalidatePath(LIST);
  redirect(LIST);
}

const MAX_MEDIA = 10 * 1024 * 1024;
const MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp"];

export type UploadResult = { ok: true; ref: string; id: string; label: string; kind: "photo" | "logo" | "arriere_plan" } | { ok: false; error: string };

/** Import d'une image dans la médiathèque du studio (stockage privé). L'image est conservée telle quelle. */
export async function uploadRoadmapMedia(formData: FormData): Promise<UploadResult> {
  const ctx = await requirePermission("roadmaps.write");
  const file = formData.get("file");
  const kind = String(formData.get("kind") ?? "photo");
  if (!["photo", "logo", "arriere_plan"].includes(kind)) return { ok: false, error: "Type d'image inconnu." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Aucun fichier." };
  if (file.size > MAX_MEDIA) return { ok: false, error: "Image trop lourde (10 Mo maximum)." };
  if (!MEDIA_TYPES.includes(file.type)) return { ok: false, error: "Format non accepté (PNG, JPEG ou WebP)." };
  const label = (String(formData.get("label") ?? "") || file.name.replace(/\.[a-z0-9]+$/i, "")).slice(0, 120) || "Image";
  const width = Number(formData.get("width")) || null;
  const height = Number(formData.get("height")) || null;
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${ctx.clubId}/feuilles-de-route/${crypto.randomUUID()}.${ext}`;
  const supabase = await createClient();
  const { error: upErr } = await supabase.storage.from("roadmap-media").upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return { ok: false, error: "Échec de l'envoi de l'image." };
  const { data, error } = await supabase
    .from("roadmap_media")
    .insert({ club_id: ctx.clubId, kind, label, storage_path: path, width, height })
    .select("id")
    .single();
  if (error || !data) {
    await supabase.storage.from("roadmap-media").remove([path]);
    return { ok: false, error: "Enregistrement de l'image impossible." };
  }
  return { ok: true, ref: `media:${data.id}`, id: data.id, label, kind: kind as "photo" | "logo" | "arriere_plan" };
}

/** Retire une image de la médiathèque (les affiches qui l'utilisaient affichent alors l'image par défaut). */
export async function deleteRoadmapMedia(id: string) {
  await requirePermission("roadmaps.write");
  const supabase = await createClient();
  const { data } = await supabase.from("roadmap_media").delete().eq("id", id).select("storage_path");
  if (!data?.length) return { ok: false as const, error: "Suppression impossible." };
  await supabase.storage.from("roadmap-media").remove([data[0].storage_path]);
  return { ok: true as const };
}

/** Associe la feuille de route à une rencontre du calendrier et renvoie ses informations (à fusionner dans le formulaire). */
export async function linkRoadmapMatch(id: string, matchId: string) {
  await requirePermission("roadmaps.write");
  const info = await infoFromMatch(matchId);
  if (!info) return { ok: false as const, error: "Rencontre introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.from("match_roadmaps").update({ match_id: matchId }).eq("id", id);
  if (error) return { ok: false as const, error: "Association impossible." };
  revalidatePath(LIST);
  return { ok: true as const, info };
}
