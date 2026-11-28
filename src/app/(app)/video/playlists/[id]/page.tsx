import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { getPlaylist } from "@/lib/video/data";
import { PageHeader } from "@/components/ui/page-header";
import { PlaylistView } from "@/components/video/playlists";
import { MontageExport } from "@/components/video/montage-export";
import { PLAYLIST_PURPOSE_LABELS } from "@/components/video/labels";

export const metadata = { title: "Playlist vidéo" };

export default async function PlaylistPage({ params }: PageProps<"/video/playlists/[id]">) {
  const ctx = await requirePermission("video.read");
  const { id } = await params;
  const pl = await getPlaylist(ctx, id);
  if (!pl) notFound();
  const { list, ...playlist } = pl;
  return (
    <div className="flex flex-col gap-3">
      <Link href={`/video/playlists?usage=${playlist.purpose}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">← Playlists</Link>
      <PageHeader eyebrow={`Playlist · ${PLAYLIST_PURPOSE_LABELS[playlist.purpose]}${playlist.player ? ` · ${playlist.player.name}` : ""}`} title={playlist.title}
        description={playlist.description ?? undefined} />
      <PlaylistView playlist={playlist} items={list} editable={can(ctx, "video.write")} />
      <MontageExport title={playlist.title} description={playlist.description} items={list} />
    </div>
  );
}
