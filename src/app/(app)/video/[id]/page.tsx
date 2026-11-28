import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { getVideo, listClipsOfVideo, listCodeButtons, listPlaylists } from "@/lib/video/data";
import { formatTime } from "@/lib/video/youtube";
import { listPlayerOptions } from "@/lib/phase2/data";
import { MOMENTS, SECTORS } from "@/lib/performance/collective";
import { PageHeader } from "@/components/ui/page-header";
import { VideoWorkspace } from "@/components/video/workspace";
import { VIDEO_KIND_LABELS } from "@/components/video/labels";

export const metadata = { title: "Vidéo" };

export default async function VideoPage({ params }: PageProps<"/video/[id]">) {
  const ctx = await requirePermission("video.read");
  const { id } = await params;
  const video = await getVideo(ctx, id);
  if (!video) notFound();
  const editable = can(ctx, "video.write");
  const [clips, players, buttons, playlists] = await Promise.all([
    listClipsOfVideo(video.id), listPlayerOptions(ctx), editable ? listCodeButtons(ctx) : Promise.resolve([]), editable ? listPlaylists(ctx) : Promise.resolve([]),
  ]);
  const links = [
    video.match ? { href: `/competition/rencontres/${video.match.id}`, label: `Match : ${video.match.label}` } : null,
    video.session ? { href: `/entrainement/seances/${video.session.id}`, label: video.session.label } : null,
    video.opponent && can(ctx, "evaluations.read") ? { href: `/tactique/adversaires/${video.opponent.id}`, label: `Adversaire : ${video.opponent.name}` } : null,
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <div className="flex flex-col gap-3">
      <Link href={`/video?type=${video.kind}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">← Vidéothèque</Link>
      <PageHeader eyebrow={VIDEO_KIND_LABELS[video.kind]} title={video.title}
        description={[video.recorded_on?.split("-").reverse().join("/"), video.duration_s ? formatTime(video.duration_s) : null].filter(Boolean).join(" · ") || undefined} />
      {links.length ? <p className="flex flex-wrap gap-3 text-sm">{links.map((l) => <Link key={l.href} href={l.href} className="font-medium text-primary hover:underline">{l.label}</Link>)}</p> : null}
      <VideoWorkspace video={video} clips={clips} editable={editable} buttons={buttons}
        playlists={playlists.map((p) => ({ value: p.id, label: p.title }))}
        players={players.map((p) => ({ value: p.id, label: `${p.shirt ? `${p.shirt} · ` : ""}${p.short}` }))}
        sectors={SECTORS.map((s) => ({ value: s.code, label: s.label }))}
        moments={MOMENTS.map((m) => ({ value: m.code, label: m.label }))} />
    </div>
  );
}
