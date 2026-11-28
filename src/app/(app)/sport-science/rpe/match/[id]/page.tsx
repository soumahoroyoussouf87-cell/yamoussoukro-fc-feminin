import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMatch, listPlayerOptions, matchTitle } from "@/lib/phase2/data";
import { matchMinutes } from "@/lib/sportscience/data";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/phase2/notice";
import { SportNav } from "@/components/sportscience/sport-nav";
import { MatchRpeGrid } from "@/components/sportscience/rpe-forms";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "RPE du match" };

export default async function MatchRpePage({ params }: PageProps<"/sport-science/rpe/match/[id]">) {
  const ctx = await requirePermission("sportscience.read");
  const { id } = await params;
  const m = await getMatch(id);
  if (!m || m.club_id !== ctx.clubId) notFound();
  const supabase = await createClient();
  const [players, played, { data: existing }] = await Promise.all([
    listPlayerOptions(ctx),
    matchMinutes(id, m.duration_min),
    supabase.from("rpe_records").select("player_id, minutes, rpe").eq("match_id", id),
  ]);
  const initial = Object.fromEntries((existing ?? []).map((r) => [r.player_id, { minutes: r.minutes, rpe: r.rpe }]));
  const involved = players.filter((p) => played.has(p.id) || initial[p.id]);
  const list = involved.length ? involved : players;
  const future = new Date(m.kickoff_at) > new Date();
  const editable = (can(ctx, "sportscience.write") || can(ctx, "planning.write")) && !future;

  return (
    <div>
      <PageHeader eyebrow={`RPE du match · ${formatDate(m.kickoff_at)}`} title={matchTitle(m)}
        description="Minutes jouées reprises de la composition officielle et des remplacements saisis ; vous pouvez les corriger. La charge du match entre dans le suivi de chaque joueuse."
        actions={<Button asChild variant="outline"><Link href="/sport-science/rpe">Tous les matchs</Link></Button>} />
      <SportNav />
      {future ? <div className="mb-4"><Notice tone="warning">Ce match n&apos;a pas encore eu lieu : la saisie ouvrira après le coup d&apos;envoi.</Notice></div> : null}
      {!involved.length ? <div className="mb-4"><Notice tone="info">Pas de composition officielle pour ce match : tout l&apos;effectif est affiché, saisissez les minutes de chaque joueuse ayant joué.</Notice></div> : null}
      <MatchRpeGrid matchId={id} editable={editable} initial={initial}
        players={list.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt, played: played.get(p.id) ?? null }))} />
    </div>
  );
}
