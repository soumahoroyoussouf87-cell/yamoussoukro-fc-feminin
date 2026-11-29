import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { getClip, listPlaylists } from "@/lib/video/data";
import { formatTime } from "@/lib/video/youtube";
import { MOMENT_LABELS, SECTOR_LABELS } from "@/lib/performance/collective";
import { PageHeader } from "@/components/ui/page-header";
import { AnnotationStudio } from "@/components/video/annotations";
import { AddToPlaylist } from "@/components/video/playlists";
import { ShareToggle } from "@/components/player/share-toggle";
import { setClipShared } from "@/lib/video/actions";
import { CLIP_SCOPE_LABELS, QUALIFICATION_META, VIDEO_KIND_LABELS } from "@/components/video/labels";

export const metadata = { title: "Séquence vidéo" };

export default async function ClipPage({ params }: PageProps<"/video/sequences/[id]">) {
  const ctx = await requirePermission("video.read");
  const { id } = await params;
  const clip = await getClip(ctx, id);
  if (!clip) notFound();
  const editable = can(ctx, "video.write");
  const playlists = editable ? (await listPlaylists(ctx)).map((p) => ({ value: p.id, label: p.title })) : [];
  const { annotations, ...c } = clip;
  return (
    <div className="flex flex-col gap-3">
      <Link href={`/video/${c.video!.id}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">← {c.video!.title}</Link>
      <PageHeader eyebrow={`Séquence · ${VIDEO_KIND_LABELS[c.video!.kind]}`} title={c.title}
        description={`${formatTime(c.start_s)} → ${formatTime(c.end_s)} · ${QUALIFICATION_META[c.qualification].label} · ${CLIP_SCOPE_LABELS[c.scope]}${c.sector_code ? ` · ${SECTOR_LABELS[c.sector_code]}` : ""}${c.moment ? ` · ${MOMENT_LABELS[c.moment as keyof typeof MOMENT_LABELS]}` : ""}`} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {c.players.length ? <span>{c.players.map((p) => p.name).join(", ")}</span> : null}
        <Link href={`/video/comparaison?a=${c.id}`} className="font-medium text-primary hover:underline">Comparer avec une autre séquence</Link>
        {editable ? <AddToPlaylist clipId={c.id} playlists={playlists} /> : null}
      </div>
      {editable && c.players.length ? (
        <section aria-label="Partage avec les joueuses" className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-sm">
          <p className="text-muted-foreground">Espace joueuse : la joueuse voit la séquence et le fait observé, jamais l&apos;interprétation du staff.</p>
          <ul className="flex flex-wrap gap-3">
            {c.players.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                <span className="font-medium">{p.name}</span>
                <ShareToggle shared={p.shared} label={`Partager avec ${p.name}`} onChange={setClipShared.bind(null, c.id, p.id)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {c.fact || c.interpretation ? (
        <div className="grid gap-2 rounded-xl border bg-card p-3 text-sm sm:grid-cols-2">
          {c.fact ? <p><strong>Fait observé :</strong> {c.fact}</p> : null}
          {c.interpretation ? <p><strong>Interprétation du staff :</strong> {c.interpretation}</p> : null}
        </div>
      ) : null}
      <AnnotationStudio clip={c} annotations={annotations} editable={editable} />
    </div>
  );
}
