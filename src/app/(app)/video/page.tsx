import Link from "next/link";
import { Video } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listVideos } from "@/lib/video/data";
import { formatTime, thumbUrl } from "@/lib/video/youtube";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { AddVideoForm } from "@/components/video/workspace";
import { VIDEO_KINDS, VIDEO_KIND_LABELS, VIDEO_KIND_PLURAL, type VideoKind } from "@/components/video/labels";
import { cn } from "@/lib/utils";

export const metadata = { title: "Vidéothèque" };
const d = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : null);

export default async function VideosPage({ searchParams }: PageProps<"/video">) {
  const ctx = await requirePermission("video.read");
  const sp = await searchParams;
  const kind = VIDEO_KINDS.find((k) => k === sp.type) as VideoKind | undefined;
  const editable = can(ctx, "video.write");
  const supabase = await createClient();
  const [videos, matches, sessions, opponents] = await Promise.all([
    listVideos(ctx, { kind }),
    editable && can(ctx, "matches.read")
      ? supabase.from("matches").select("id, kickoff_at, home_away, opponent_id, opponents(name)").eq("club_id", ctx.clubId).order("kickoff_at", { ascending: false }).limit(60).then((r) => r.data ?? [])
      : Promise.resolve([]),
    editable && can(ctx, "planning.read")
      ? supabase.from("training_sessions").select("id, number, session_date, theme").eq("club_id", ctx.clubId).order("session_date", { ascending: false }).limit(60).then((r) => r.data ?? [])
      : Promise.resolve([]),
    editable ? supabase.from("opponents").select("id, name").eq("club_id", ctx.clubId).order("name").then((r) => r.data ?? []) : Promise.resolve([]),
  ]);
  const tab = (on: boolean) => cn("rounded-full border px-3 py-1 text-sm font-medium", on ? "border-primary bg-primary/15 text-primary-text" : "hover:bg-muted");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader eyebrow="Analyse vidéo" title={kind ? `Vidéothèque · ${VIDEO_KIND_PLURAL[kind]}` : "Vidéothèque"}
        description="Vidéos YouTube non répertoriées, découpées en séquences (aucune copie du fichier). Réservé au staff : ne partage pas les liens YouTube en dehors du club." />
      <nav aria-label="Type de vidéo" className="flex flex-wrap gap-2">
        <Link href="/video" className={tab(!kind)}>Toutes</Link>
        {VIDEO_KINDS.map((k) => <Link key={k} href={`/video?type=${k}`} className={tab(kind === k)}>{VIDEO_KIND_PLURAL[k]}</Link>)}
        <Link href="/video/sequences" className="rounded-full border border-dashed px-3 py-1 text-sm font-medium hover:bg-muted">Toutes les séquences →</Link>
      </nav>
      {editable ? (
        <AddVideoForm defaultKind={kind ?? "match"}
          matches={matches.map((m) => {
            const o = (m.opponents as unknown as { name: string } | null)?.name ?? "Adversaire";
            return { value: m.id, label: `${m.home_away === "exterieur" ? `${o} – YFC` : `YFC – ${o}`} (${d(m.kickoff_at)})`, date: m.kickoff_at.slice(0, 10), opponentId: m.opponent_id ?? "" };
          })}
          sessions={sessions.map((s) => ({ value: s.id, label: `Séance n°${s.number}${s.theme ? ` — ${s.theme}` : ""} (${d(s.session_date)})`, date: s.session_date }))}
          opponents={opponents.map((o) => ({ value: o.id, label: o.name }))} />
      ) : null}
      {!videos.length ? (
        <EmptyState icon={Video} title="Aucune vidéo" description={editable ? "Mets la vidéo sur YouTube en « non répertoriée », copie son lien, puis « Ajouter une vidéo »." : "Aucune vidéo dans cette sélection."} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {videos.map((v) => (
            <Link key={v.id} href={`/video/${v.id}`} className="group min-w-0">
              <Card className="overflow-hidden transition-shadow group-hover:shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={thumbUrl(v.external_id)} alt="" className="aspect-video w-full bg-black object-cover" loading="lazy" />
                <div className="p-3">
                  <p className="font-semibold leading-tight">{v.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {VIDEO_KIND_LABELS[v.kind]}{d(v.recorded_on) ? ` · ${d(v.recorded_on)}` : ""}{v.duration_s ? ` · ${formatTime(v.duration_s)}` : ""} · {v.clips} séquence{v.clips > 1 ? "s" : ""}
                  </p>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
