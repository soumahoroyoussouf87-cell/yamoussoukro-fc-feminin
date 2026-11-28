import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { listPlayerOptions } from "@/lib/phase2/data";
import { loadLoadEntries } from "@/lib/sportscience/data";
import { ACWR_ZONE_LABELS, addDays, dailySeries, loadMetrics, weeklySeries, type AcwrZone, type LoadSource } from "@/lib/sportscience/engine";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { dayLabel, LoadBars, weekLabel } from "@/components/sportscience/load-charts";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Charge d'une joueuse" };

const fr = (n: number | null) => (n == null ? "—" : n.toLocaleString("fr-FR"));
const ZONE_VARIANT: Record<AcwrZone, "success" | "warning" | "danger"> = { sous_charge: "warning", cible: "success", vigilance: "warning", alerte: "danger" };
const SOURCE_LABELS: Record<LoadSource, string> = { entrainement: "Entraînement", match: "Match", complementaire: "Séance complémentaire", autre: "Autre activité" };

export default async function PlayerLoadPage({ params, searchParams }: PageProps<"/sport-science/charges/[playerId]">) {
  const ctx = await requirePermission("sportscience.read");
  const { playerId } = await params;
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const ref = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today ? sp.date : today;
  const players = await listPlayerOptions(ctx);
  const player = players.find((p) => p.id === playerId);
  if (!player) notFound();
  const entries = await loadLoadEntries(ctx, addDays(ref, -12 * 7 - 7), ref, player.id);
  const m = loadMetrics(entries, ref);
  const daily = dailySeries(entries, addDays(ref, -27), ref);
  const weekly = weeklySeries(entries, ref, 12);
  const recent = entries.filter((e) => e.date >= addDays(ref, -27)).reverse();

  return (
    <div>
      <PageHeader eyebrow="Charges d'entraînement" title={`${player.shirt ? `${player.shirt}. ` : ""}${player.name}`}
        description={`Situation au ${formatDate(ref)}. Charge interne sRPE = minutes × RPE.`}
        actions={<Button asChild variant="outline"><Link href={`/sport-science/charges?date=${ref}`}>Toute l&apos;équipe</Link></Button>} />
      <SportNav />
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs font-medium uppercase text-muted-foreground">Charge 7 j</p><p className="font-display text-3xl font-bold tabular-nums">{fr(m.acute)}</p><p className="text-xs text-muted-foreground">{m.sessions7} activité(s), {fr(m.minutes7)} min</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs font-medium uppercase text-muted-foreground">Chronique / semaine</p><p className="font-display text-3xl font-bold tabular-nums">{fr(m.chronic)}</p><p className="text-xs text-muted-foreground">{m.chronic == null ? `Historique : ${m.historyDays} j sur 21 nécessaires` : "Moyenne des 28 derniers jours"}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs font-medium uppercase text-muted-foreground">Ratio aigu/chronique</p><p className="font-display text-3xl font-bold tabular-nums">{m.acwr == null ? "—" : String(m.acwr).replace(".", ",")}</p>{m.zone ? <Badge variant={ZONE_VARIANT[m.zone]}>{ACWR_ZONE_LABELS[m.zone]}</Badge> : <p className="text-xs text-muted-foreground">Données insuffisantes</p>}</CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs font-medium uppercase text-muted-foreground">Monotonie · contrainte</p><p className="font-display text-3xl font-bold tabular-nums">{m.monotony == null ? "—" : String(m.monotony).replace(".", ",")}</p><p className="text-xs text-muted-foreground">Contrainte : {fr(m.strain)}</p></CardContent></Card>
      </div>
      <div className="mb-5 grid gap-4 xl:grid-cols-2">
        <Card><CardHeader><CardTitle>Charge quotidienne, 28 jours (UA)</CardTitle></CardHeader><CardContent>
          <LoadBars label="Charge quotidienne sur 28 jours" data={daily.map((d) => ({ key: d.date, label: dayLabel(d.date), value: d.load || null }))} />
        </CardContent></Card>
        <Card><CardHeader><CardTitle>Charge hebdomadaire, 12 semaines (UA)</CardTitle></CardHeader><CardContent>
          <LoadBars label="Charge hebdomadaire sur 12 semaines" data={weekly.map((w) => ({ key: w.week, label: weekLabel(w.week), value: w.sessions ? w.load : null, detail: `${w.sessions} activité(s)` }))} />
        </CardContent></Card>
      </div>
      <h2 className="mb-2 font-display text-lg font-bold uppercase">Activités des 28 derniers jours</h2>
      {recent.length === 0 ? <p className="text-sm text-muted-foreground">Aucune charge saisie sur la période.</p> : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <THead><TR><TH>Date</TH><TH>Type</TH><TH>Activité</TH><TH className="text-right">Minutes</TH><TH className="text-right">RPE</TH><TH className="text-right">sRPE</TH></TR></THead>
            <TBody>
              {recent.map((e, i) => (
                <TR key={`${e.date}-${i}`}>
                  <TD className="whitespace-nowrap">{formatDate(e.date)}</TD>
                  <TD>{SOURCE_LABELS[e.source]}</TD>
                  <TD className="text-muted-foreground">{e.label || "—"}</TD>
                  <TD className="text-right tabular-nums">{e.minutes}</TD>
                  <TD className="text-right tabular-nums">{e.rpe}</TD>
                  <TD className="text-right font-semibold tabular-nums">{fr(e.srpe)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}
