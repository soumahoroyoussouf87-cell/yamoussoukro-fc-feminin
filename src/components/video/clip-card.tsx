import Link from "next/link";
import { Card } from "@/components/ui/card";
import type { Clip } from "@/lib/video/data";
import { formatTime } from "@/lib/video/youtube";
import { MOMENT_LABELS, SECTOR_LABELS } from "@/lib/performance/collective";
import { CLIP_SCOPE_LABELS, QUALIFICATION_META, VIDEO_KIND_LABELS } from "./labels";
import { ClipEmbed } from "./youtube-player";
import { AddToPlaylist } from "./playlists";

/** Carte d'une séquence : lecture limitée à l'intervalle, fait / interprétation, liens. */
export function ClipCard({ c, playlists }: { c: Clip; playlists?: { value: string; label: string }[] }) {
  return (
    <Card className="min-w-0 overflow-hidden" aria-label={`Séquence ${c.title}`}>
      <ClipEmbed videoId={c.video!.external_id} start={c.start_s} end={c.end_s} title={c.title} />
      <div className="flex flex-col gap-1 p-3">
        <p className="flex items-center gap-2 font-semibold leading-tight">
          <span className="size-3 shrink-0 rounded-full" style={{ background: QUALIFICATION_META[c.qualification].color }} aria-label={QUALIFICATION_META[c.qualification].label} />
          <Link href={`/video/sequences/${c.id}`} className="hover:underline">{c.title}</Link>
        </p>
        <p className="text-xs text-muted-foreground">
          {QUALIFICATION_META[c.qualification].label} · {CLIP_SCOPE_LABELS[c.scope]}{c.sector_code ? ` · ${SECTOR_LABELS[c.sector_code]}` : ""}{c.moment ? ` · ${MOMENT_LABELS[c.moment as keyof typeof MOMENT_LABELS]}` : ""}
        </p>
        {c.players.length ? <p className="text-xs">{c.players.map((p) => p.name).join(", ")}</p> : null}
        {c.fact ? <p className="text-xs"><strong>Fait :</strong> {c.fact}</p> : null}
        {c.interpretation ? <p className="text-xs"><strong>Lecture :</strong> {c.interpretation}</p> : null}
        <Link href={`/video/${c.video!.id}`} className="text-xs text-primary hover:underline">
          {VIDEO_KIND_LABELS[c.video!.kind]} : {c.video!.title} · {formatTime(c.start_s)} → {formatTime(c.end_s)}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
          <Link href={`/video/sequences/${c.id}`} className="font-medium text-primary hover:underline">Annotations</Link>
          <Link href={`/video/comparaison?a=${c.id}`} className="font-medium text-primary hover:underline">Comparer</Link>
          {playlists ? <AddToPlaylist clipId={c.id} playlists={playlists} compact /> : null}
        </div>
      </div>
    </Card>
  );
}
