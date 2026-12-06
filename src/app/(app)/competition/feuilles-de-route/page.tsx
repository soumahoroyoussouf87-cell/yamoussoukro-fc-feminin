import { can, requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { listMatchOptions, listRoadmaps } from "@/lib/roadmap/data";
import { NewRoadmapForm, RoadmapGrid } from "@/components/roadmap/roadmap-list";
import { todayIso } from "@/lib/phase2/labels";

export const metadata = { title: "Feuilles de route" };

const ERRORS: Record<string, string> = {
  creation: "La feuille de route n'a pas pu être créée. Vérifiez vos droits.",
  duplication: "La copie n'a pas pu être créée.",
  introuvable: "Feuille de route introuvable.",
};

export default async function RoadmapsPage({ searchParams }: PageProps<"/competition/feuilles-de-route">) {
  const ctx = await requirePermission("matches.read");
  const sp = await searchParams;
  const statut = sp.statut === "valide" || sp.statut === "brouillon" ? sp.statut : null;
  const [rows, matches] = await Promise.all([listRoadmaps(ctx), listMatchOptions(ctx)]);
  const canWrite = can(ctx, "roadmaps.write");
  const today = todayIso();
  const next = matches.find((m) => m.date >= today);
  const shown = statut ? rows.filter((r) => r.status === statut) : rows;
  const err = typeof sp.erreur === "string" ? ERRORS[sp.erreur] : null;
  return (
    <>
      <PageHeader eyebrow="Avant-match" title="Feuilles de route" description="Studio graphique : préparez le programme de la journée de match et générez une affiche professionnelle pour les joueuses, le staff et la délégation." />
      {err ? <p role="alert" className="mb-4 rounded-lg bg-red-100 px-3 py-2 text-sm text-red-800">{err}</p> : null}
      {canWrite ? <Card className="mb-6 p-4"><NewRoadmapForm matches={matches} defaultMatch={next?.id} /></Card> : null}
      <nav className="mb-4 flex gap-2 text-sm" aria-label="Filtrer par statut">
        {[[null, `Toutes (${rows.length})`], ["brouillon", `Brouillons (${rows.filter((r) => r.status === "brouillon").length})`], ["valide", `Validées (${rows.filter((r) => r.status === "valide").length})`]].map(([k, label]) => (
          <a key={label} href={k ? `?statut=${k}` : "?"} aria-current={statut === k ? "page" : undefined} className={`rounded-full border px-3 py-1 ${statut === k ? "border-transparent bg-fuchsia text-white" : "hover:border-fuchsia"}`}>{label}</a>
        ))}
      </nav>
      <RoadmapGrid rows={shown} canWrite={canWrite} />
    </>
  );
}
