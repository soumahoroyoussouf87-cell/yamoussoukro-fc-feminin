import { can, requirePermission } from "@/lib/auth";
import { Card } from "@/components/ui/card";
import { listMatchOptions, listRoadmaps } from "@/lib/roadmap/data";
import { NewRoadmapForm, RoadmapGrid } from "@/components/roadmap/roadmap-list";

export const metadata = { title: "Feuille de route du match" };

/** Avant-match › Feuille de route : affiches du programme de la journée liées à cette rencontre. */
export default async function MatchRoadmapPage({ params }: PageProps<"/competition/rencontres/[id]/feuille-de-route">) {
  const ctx = await requirePermission("matches.read");
  const { id } = await params;
  const [rows, matches] = await Promise.all([listRoadmaps(ctx, { matchId: id }), listMatchOptions(ctx)]);
  const canWrite = can(ctx, "roadmaps.write");
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-bold uppercase">Feuille de route</h2>
          <p className="text-sm text-muted-foreground">Programme de la journée de match en affiche (joueuses, staff, délégation). Les informations de la rencontre sont reprises automatiquement.</p>
        </div>
        {canWrite ? <NewRoadmapForm matches={matches} defaultMatch={id} compact /> : null}
      </Card>
      <RoadmapGrid rows={rows} canWrite={canWrite} />
    </div>
  );
}
