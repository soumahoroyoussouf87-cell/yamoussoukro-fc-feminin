import { watchUrl } from "@/lib/video/youtube";

type ClipRef = { start_s: number; video: { external_id: string } | null } | null;

/**
 * Lien vidéo d'un événement de match : la séquence de la vidéothèque (YouTube au bon moment)
 * en priorité, sinon le lien saisi à la main. Null s'il n'y en a pas.
 */
export function eventVideoUrl(e: { video_url?: string | null; clip?: ClipRef }): string | null {
  const ext = e.clip?.video?.external_id;
  if (ext) return watchUrl(ext, e.clip?.start_s);
  return e.video_url && /^https?:\/\//.test(e.video_url) ? e.video_url : null;
}
