import Link from "next/link";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPhysicalProtocols } from "@/lib/sportscience/data";
import { QUALITY_LABELS } from "@/lib/sportscience/engine";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { SportNav } from "@/components/sportscience/sport-nav";
import { NewProtocolForm, PhysicalProtocolCard } from "@/components/sportscience/physical-tests";

export const metadata = { title: "Protocoles des tests physiques" };

export default async function PhysicalProtocolsPage() {
  const ctx = await requirePermission("sportscience.read");
  const supabase = await createClient();
  const [protocols, { data: used }] = await Promise.all([
    listPhysicalProtocols(ctx),
    supabase.from("physical_test_results").select("protocol_id").eq("club_id", ctx.clubId).limit(10000),
  ]);
  const count = new Map<string, number>();
  for (const u of used ?? []) count.set(u.protocol_id, (count.get(u.protocol_id) ?? 0) + 1);
  const editable = can(ctx, "sportscience.write");
  const groups = [...new Set(protocols.map((p) => p.quality))];
  return (
    <div>
      <PageHeader eyebrow="Tests physiques" title="Protocoles"
        description="Conditions types à adapter à votre réalité (matériel, surface, chronométrage). Toute modification des conditions, du nombre d'essais ou du barème crée une nouvelle version, pour ne comparer que des résultats obtenus dans les mêmes conditions."
        actions={<Button asChild variant="outline"><Link href="/sport-science/tests-physiques">Séances de tests</Link></Button>} />
      <SportNav />
      {editable ? <div className="mb-4"><NewProtocolForm /></div> : null}
      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g} aria-labelledby={`q-${g}`}>
            <h2 id={`q-${g}`} className="mb-2 font-display text-lg font-bold uppercase">{QUALITY_LABELS[g]}</h2>
            <ul className="grid gap-3 lg:grid-cols-2">
              {protocols.filter((p) => p.quality === g).map((p) => <PhysicalProtocolCard key={p.id} p={p} editable={editable} used={count.get(p.id) ?? 0} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
