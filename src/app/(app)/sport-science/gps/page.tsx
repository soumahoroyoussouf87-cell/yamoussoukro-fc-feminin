import Link from "next/link";
import { Activity, Upload } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Données GPS" };

const SOURCE_LABELS: Record<string, string> = { statsports: "STATSports", catapult: "Catapult", polar: "Polar", playertek: "PlayerTek", autre: "Autre" };

export default async function GpsPage() {
  const ctx = await requirePermission("sportscience.read");
  const supabase = await createClient();
  const { data } = await supabase
    .from("gps_sessions")
    .select("id, session_date, label, source, file_name, gps_metrics(player_id)")
    .eq("club_id", ctx.clubId)
    .order("session_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  const rows = data ?? [];
  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Données GPS"
        description="Importez le fichier CSV exporté par le logiciel du capteur (STATSports, Catapult, Polar, PlayerTek…). Seules les valeurs présentes dans le fichier sont enregistrées."
        actions={can(ctx, "sportscience.write") ? <Button asChild><Link href="/sport-science/gps/import"><Upload />Importer un fichier</Link></Button> : null} />
      <SportNav />
      {rows.length === 0 ? (
        <EmptyState icon={Activity} title="Aucune donnée GPS importée" description="Exportez la session en CSV depuis le logiciel du capteur, puis importez-la ici. Rien n'est jamais calculé ni estimé." />
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <THead><TR><TH>Date</TH><TH>Session</TH><TH>Capteur</TH><TH>Fichier</TH><TH className="text-center">Joueuses</TH><TH className="text-center">Lignes</TH></TR></THead>
            <TBody>
              {rows.map((r) => {
                const m = (r.gps_metrics ?? []) as { player_id: string }[];
                return (
                  <TR key={r.id}>
                    <TD className="whitespace-nowrap">{formatDate(r.session_date)}</TD>
                    <TD><Link href={`/sport-science/gps/${r.id}`} className="font-semibold hover:underline">{r.label}</Link></TD>
                    <TD>{SOURCE_LABELS[r.source] ?? r.source}</TD>
                    <TD className="max-w-48 truncate text-muted-foreground">{r.file_name ?? "—"}</TD>
                    <TD className="text-center tabular-nums">{new Set(m.map((x) => x.player_id)).size}</TD>
                    <TD className="text-center tabular-nums">{m.length}</TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
