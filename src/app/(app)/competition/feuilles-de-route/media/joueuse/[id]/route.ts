import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Photo d'une joueuse de l'effectif (stockage privé), pour l'affiche Feuille de route. */
export async function GET(_req: Request, { params }: RouteContext<"/competition/feuilles-de-route/media/joueuse/[id]">) {
  await requirePermission("matches.read");
  const { id } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase.from("players").select("photo_path").eq("id", id).maybeSingle();
  if (!p?.photo_path) return new Response(null, { status: 404 });
  const { data } = await supabase.storage.from("player-photos").download(p.photo_path);
  if (!data) return new Response(null, { status: 404 });
  return new Response(data, { headers: { "Content-Type": data.type || "image/webp", "Cache-Control": "private, max-age=600" } });
}
