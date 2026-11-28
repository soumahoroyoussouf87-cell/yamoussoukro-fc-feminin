import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPlayerOptions, matchTitle } from "@/lib/phase2/data";
import { deleteGpsSession } from "@/lib/sportscience/actions";
import { FIELD_LABELS, METRIC_FIELDS, type MetricField } from "@/lib/sportscience/gps-csv";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { Notice } from "@/components/phase2/notice";
import { ActionButton } from "@/components/phase2/action-button";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Session GPS" };

const SOURCE_LABELS: Record<string, string> = { statsports: "STATSports", catapult: "Catapult", polar: "Polar", playertek: "PlayerTek", autre: "Autre" };
const SHORT: Record<MetricField, string> = {
  duration_min: "Durée (min)", total_distance_m: "Distance (m)", hsr_distance_m: "Haute int. (m)", sprint_distance_m: "Sprint (m)",
  max_speed_kmh: "V max (km/h)", sprints: "Sprints", accelerations: "Accél.", decelerations: "Décél.", hr_avg: "FC moy", hr_max: "FC max", player_load: "Charge méca.",
};
const fr = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toLocaleString("fr-FR", { maximumFractionDigits: d }));

export default async function GpsSessionPage({ params, searchParams }: PageProps<"/sport-science/gps/[id]">) {
  const ctx = await requirePermission("sportscience.read");
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("gps_sessions")
    .select("id, session_date, label, source, file_name, notes, created_at, training_sessions(number, theme), matches(id, kickoff_at, home_away, matchday, status, opponents(name))")
    .eq("club_id", ctx.clubId).eq("id", id).maybeSingle();
  if (!s) notFound();
  const [{ data: metrics }, players] = await Promise.all([
    supabase.from("gps_metrics").select(`id, player_id, drill, ${METRIC_FIELDS.join(", ")}`).eq("gps_session_id", s.id),
    listPlayerOptions(ctx),
  ]);
  const byId = new Map(players.map((p) => [p.id, p]));
  type Row = { id: string; player_id: string; drill: string } & Record<MetricField, number | null>;
  const all = ((metrics ?? []) as unknown as Row[]).map((m) => ({ ...m, ...Object.fromEntries(METRIC_FIELDS.map((f) => [f, m[f] == null ? null : Number(m[f])])) }) as Row);
  const sortKey = (r: Row) => byId.get(r.player_id)?.sort ?? 9999;
  const drills = [...new Set(all.map((r) => r.drill))].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b)));
  const canWrite = can(ctx, "sportscience.write");
  const training = s.training_sessions as unknown as { number: number; theme: string | null } | null;
  const match = s.matches as unknown;
  const linked = training ? `Séance n°${training.number}${training.theme ? ` · ${training.theme}` : ""}` : match ? matchTitle(match as never) : null;

  return (
    <div>
      <PageHeader eyebrow={`Données GPS · ${formatDate(s.session_date)}`} title={s.label}
        description={`${SOURCE_LABELS[s.source] ?? s.source}${s.file_name ? ` · ${s.file_name}` : ""}${linked ? ` · ${linked}` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/sport-science/gps">Toutes les importations</Link></Button>
            {canWrite ? <ActionButton variant="outline" action={deleteGpsSession.bind(null, s.id)} confirm="Confirmer la suppression">Supprimer</ActionButton> : null}
          </div>
        } />
      <SportNav />
      {sp.importe ? <div className="mb-4"><Notice>{`${sp.importe} ligne${Number(sp.importe) > 1 ? "s" : ""} importée${Number(sp.importe) > 1 ? "s" : ""}. Les valeurs sont celles du fichier, sans aucune correction.`}</Notice></div> : null}
      {s.notes ? <p className="mb-4 text-sm text-muted-foreground">{s.notes}</p> : null}
      {drills.map((drill) => {
        const rows = all.filter((r) => r.drill === drill).sort((a, b) => sortKey(a) - sortKey(b));
        const fields = METRIC_FIELDS.filter((f) => rows.some((r) => r[f] != null));
        const mean = (f: MetricField) => {
          const v = rows.map((r) => r[f]).filter((x): x is number => x != null);
          return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
        };
        return (
          <section key={drill || "_"} className="mb-6" aria-label={drill || "Session entière"}>
            <h2 className="mb-2 font-display text-lg font-bold uppercase">{drill || "Session entière"} <span className="text-sm font-normal normal-case text-muted-foreground">· {rows.length} joueuse{rows.length > 1 ? "s" : ""}</span></h2>
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <THead><TR><TH>Joueuse</TH>{fields.map((f) => <TH key={f} className="text-right" title={FIELD_LABELS[f]}>{SHORT[f]}</TH>)}</TR></THead>
                <TBody>
                  {rows.map((r) => {
                    const p = byId.get(r.player_id);
                    return (
                      <TR key={r.id}>
                        <TD className="whitespace-nowrap font-medium">{p ? `${p.shirt ? `${p.shirt}. ` : ""}${p.name}` : "Joueuse archivée"}</TD>
                        {fields.map((f) => <TD key={f} className="text-right tabular-nums">{fr(r[f])}</TD>)}
                      </TR>
                    );
                  })}
                  {rows.length > 1 ? (
                    <TR className="bg-muted/50">
                      <TD className="font-semibold">Moyenne du groupe</TD>
                      {fields.map((f) => <TD key={f} className="text-right font-semibold tabular-nums">{fr(mean(f))}</TD>)}
                    </TR>
                  ) : null}
                </TBody>
              </Table>
            </div>
          </section>
        );
      })}
      {all.length === 0 ? <p className="text-sm text-muted-foreground">Aucune mesure dans cette importation.</p> : null}
    </div>
  );
}
