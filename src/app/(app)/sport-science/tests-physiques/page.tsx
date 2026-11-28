import Link from "next/link";
import { Plus, Timer } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WORKFLOW_LABELS, workflowVariant } from "@/lib/phase2/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Tests physiques" };

export default async function PhysicalTestsPage() {
  const ctx = await requirePermission("sportscience.read");
  const supabase = await createClient();
  const { data } = await supabase
    .from("physical_test_sessions")
    .select("id, title, tested_on, location, status, protocol_ids, player_ids, physical_test_results(count)")
    .eq("club_id", ctx.clubId)
    .order("tested_on", { ascending: false })
    .limit(200);
  const rows = data ?? [];
  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Tests physiques"
        description="Endurance, vitesse, accélération, décélération, explosivité, agilité, coordination, puissance, répétition des efforts et récupération. Seules les séances validées entrent dans le suivi."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/sport-science/tests-physiques/protocoles">Protocoles</Link></Button>
            {can(ctx, "sportscience.write") ? <Button asChild><Link href="/sport-science/tests-physiques/nouvelle"><Plus />Nouvelle séance de tests</Link></Button> : null}
          </div>
        } />
      <SportNav />
      {rows.length === 0 ? (
        <EmptyState icon={Timer} title="Aucune séance de tests physiques" description="Créez une séance, choisissez les tests et les joueuses, puis saisissez les essais. Aucune mesure n'est jamais estimée." />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <THead><TR><TH>Date</TH><TH>Séance</TH><TH>Lieu</TH><TH className="text-center">Tests</TH><TH className="text-center">Joueuses</TH><TH className="text-center">Résultats</TH><TH>Statut</TH></TR></THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD className="whitespace-nowrap">{formatDate(r.tested_on)}</TD>
                  <TD><Link href={`/sport-science/tests-physiques/${r.id}`} className="font-semibold hover:underline">{r.title}</Link></TD>
                  <TD className="text-muted-foreground">{r.location ?? "—"}</TD>
                  <TD className="text-center tabular-nums">{r.protocol_ids.length}</TD>
                  <TD className="text-center tabular-nums">{r.player_ids.length}</TD>
                  <TD className="text-center tabular-nums">{(r.physical_test_results as unknown as { count: number }[])[0]?.count ?? 0}</TD>
                  <TD><Badge variant={workflowVariant(r.status)}>{WORKFLOW_LABELS[r.status]}</Badge></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
