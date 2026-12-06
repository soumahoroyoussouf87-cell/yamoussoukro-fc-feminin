import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Image de la médiathèque du studio Feuille de route, servie depuis le stockage
 * privé avec la session de l'utilisateur (RLS). Même origine que le studio :
 * l'export de l'affiche en image n'est pas bloqué par le navigateur.
 */
export async function GET(_req: Request, { params }: RouteContext<"/competition/feuilles-de-route/media/[id]">) {
  await requirePermission("matches.read");
  const { id } = await params;
  const supabase = await createClient();
  const { data: m } = await supabase.from("roadmap_media").select("storage_path").eq("id", id).maybeSingle();
  if (!m) return new Response(null, { status: 404 });
  const { data } = await supabase.storage.from("roadmap-media").download(m.storage_path);
  if (!data) return new Response(null, { status: 404 });
  return new Response(data, { headers: { "Content-Type": data.type || "image/jpeg", "Cache-Control": "private, max-age=3600" } });
}
