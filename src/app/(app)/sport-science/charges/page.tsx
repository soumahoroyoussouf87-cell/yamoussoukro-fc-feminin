import Link from "next/link";
import { Dumbbell } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { listPlayerOptions } from "@/lib/phase2/data";
import { loadLoadEntries, loadWindow } from "@/lib/sportscience/data";
import { ACWR_ZONE_LABELS, LOAD_THRESHOLDS, MIN_HISTORY_DAYS, loadMetrics, teamWeeklyMean, type AcwrZone } from "@/lib/sportscience/engine";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { LoadBars, weekLabel } from "@/components/sportscience/load-charts";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Charges d'entraînement" };

const fr = (n: number | null) => (n == null ? "—" : n.toLocaleString("fr-FR"));
const ZONE_VARIANT: Record<AcwrZone, "success" | "warning" | "danger"> = { sous_charge: "warning", cible: "success", vigilance: "warning", alerte: "danger" };

export default async function LoadsPage({ searchParams }: PageProps<"/sport-science/charges">) {
  const ctx = await requirePermission("sportscience.read");
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const ref = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today ? sp.date : today;
  const { from, to } = loadWindow(ref, 8);
  const [players, entries] = await Promise.all([listPlayerOptions(ctx), loadLoadEntries(ctx, from, to)]);
  // Alertes d'abord, puis vigilance, sous-charge, zone cible, données insuffisantes, aucune charge.
  const rank = (m: ReturnType<typeof loadMetrics>) => (!m.lastDate ? 6 : m.zone ? { alerte: 0, vigilance: 1, sous_charge: 2, cible: 3 }[m.zone] : 4);
  const rows = players.map((p) => ({ p, m: loadMetrics(entries.filter((e) => e.playerId === p.id), ref) }))
    .sort((a, b) => rank(a.m) - rank(b.m) || (b.m.acwr ?? 0) - (a.m.acwr ?? 0) || a.p.sort - b.p.sort);
  const followed = rows.filter((r) => r.m.lastDate);
  const team = teamWeeklyMean(entries, ref, 8);
  const count = (z: AcwrZone) => followed.filter((r) => r.m.zone === z).length;
  const writer = can(ctx, "sportscience.write") || can(ctx, "planning.write");

  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Charges d'entraînement"
        description="Charge interne sRPE (minutes × RPE de 0 à 10) issue des présences aux séances, des matchs et des séances complémentaires. Aucune valeur n'est estimée : sans RPE saisi, pas de charge."
        actions={
          <form className="flex flex-wrap items-end gap-2" action="/sport-science/charges">
            <label className="text-xs font-medium text-muted-foreground">Au
              <input type="date" name="date" defaultValue={ref} max={today} className="ml-2 h-9 rounded-md border bg-background px-2 text-sm text-foreground" />
            </label>
            <Button type="submit" variant="outline" size="sm">Afficher</Button>
            {writer ? <Button asChild size="sm"><Link href="/sport-science/rpe">Saisir un RPE de match</Link></Button> : null}
          </form>
        } />
      <SportNav />

      {followed.length === 0 ? (
        <EmptyState icon={Dumbbell} title="Aucune charge saisie"
          description="Saisissez les minutes et le RPE des joueuses dans les présences d'une fiche de séance (étape « Présences »), ou le RPE d'un match dans « RPE matchs et séances complémentaires »." />
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { t: "Joueuses suivies", v: followed.length, d: `sur ${players.length} de l'effectif` },
              { t: "Pic de charge", v: count("alerte"), d: `ratio > ${String(LOAD_THRESHOLDS.acwrAlert).replace(".", ",")}` },
              { t: "Vigilance", v: count("vigilance"), d: `ratio entre ${String(LOAD_THRESHOLDS.acwrHigh).replace(".", ",")} et ${String(LOAD_THRESHOLDS.acwrAlert).replace(".", ",")}` },
              { t: "Sous-charge", v: count("sous_charge"), d: `ratio < ${String(LOAD_THRESHOLDS.acwrLow).replace(".", ",")}` },
            ].map((c) => (
              <Card key={c.t}><CardContent className="p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{c.t}</p>
                <p className="font-display text-3xl font-bold tabular-nums">{c.v}</p>
                <p className="text-xs text-muted-foreground">{c.d}</p>
              </CardContent></Card>
            ))}
          </div>

          <Card className="mb-5">
            <CardHeader><CardTitle>Charge hebdomadaire moyenne de l&apos;équipe (UA)</CardTitle></CardHeader>
            <CardContent>
              <LoadBars label="Charge hebdomadaire moyenne de l'équipe"
                data={team.map((w) => ({ key: w.week, label: weekLabel(w.week), value: w.mean, detail: `${w.players} joueuse(s) avec une charge saisie` }))} />
              <p className="mt-1 text-xs text-muted-foreground">Semaines du lundi au dimanche. Moyenne des joueuses ayant au moins une activité saisie dans la semaine ; la dernière barre (en rose) est la semaine en cours.</p>
            </CardContent>
          </Card>

          <div className="overflow-x-auto rounded-xl border">
            <Table>
              <THead>
                <TR>
                  <TH>Joueuse</TH><TH className="text-center">Activités (7 j)</TH><TH className="text-right">Minutes (7 j)</TH>
                  <TH className="text-right">Charge 7 j</TH><TH className="text-right">Chronique / sem.</TH><TH>Ratio aigu/chronique</TH>
                  <TH className="text-right">Monotonie</TH><TH className="text-right">Contrainte</TH><TH>Dernière activité</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map(({ p, m }) => (
                  <TR key={p.id} className={m.lastDate ? undefined : "text-muted-foreground"}>
                    <TD><Link className="font-medium hover:underline" href={`/sport-science/charges/${p.id}?date=${ref}`}>{p.shirt ? `${p.shirt}. ` : ""}{p.name}</Link></TD>
                    <TD className="text-center tabular-nums">{m.lastDate ? m.sessions7 : "—"}</TD>
                    <TD className="text-right tabular-nums">{m.lastDate ? fr(m.minutes7) : "—"}</TD>
                    <TD className="text-right font-semibold tabular-nums">{m.lastDate ? fr(m.acute) : "—"}</TD>
                    <TD className="text-right tabular-nums">{fr(m.chronic)}</TD>
                    <TD>
                      {m.acwr != null && m.zone ? (
                        <span className="inline-flex items-center gap-2 tabular-nums">{String(m.acwr).replace(".", ",")}<Badge variant={ZONE_VARIANT[m.zone]}>{ACWR_ZONE_LABELS[m.zone]}</Badge></span>
                      ) : m.lastDate ? <span className="text-xs text-muted-foreground">Données insuffisantes</span> : "—"}
                    </TD>
                    <TD className="text-right tabular-nums">
                      {m.monotony != null ? <span className={m.monotony > LOAD_THRESHOLDS.monotonyHigh ? "font-semibold text-warning" : undefined}>{String(m.monotony).replace(".", ",")}</span> : "—"}
                    </TD>
                    <TD className="text-right tabular-nums">{fr(m.strain)}</TD>
                    <TD className="whitespace-nowrap">{m.lastDate ? formatDate(m.lastDate) : "Aucune charge saisie"}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>
        </>
      )}

      <section aria-labelledby="howto" className="mt-6 rounded-xl border bg-card p-4 text-sm">
        <h2 id="howto" className="mb-2 font-semibold">Comment lire ces indicateurs</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li><strong className="text-foreground">Charge 7 j</strong> : somme des sRPE des 7 derniers jours, en unités arbitraires (UA).</li>
          <li><strong className="text-foreground">Chronique</strong> : charge hebdomadaire moyenne des 28 derniers jours. Elle n&apos;est calculée qu&apos;après {MIN_HISTORY_DAYS} jours d&apos;historique.</li>
          <li><strong className="text-foreground">Ratio aigu/chronique</strong> : charge 7 j ÷ chronique. Repères courants : {String(LOAD_THRESHOLDS.acwrLow).replace(".", ",")} à {String(LOAD_THRESHOLDS.acwrHigh).replace(".", ",")} zone cible ; au-delà de {String(LOAD_THRESHOLDS.acwrAlert).replace(".", ",")}, pic de charge à surveiller.</li>
          <li><strong className="text-foreground">Monotonie</strong> : moyenne ÷ écart-type des charges quotidiennes sur 7 jours (au-delà de {LOAD_THRESHOLDS.monotonyHigh}, semaine peu variée). <strong className="text-foreground">Contrainte</strong> = charge 7 j × monotonie.</li>
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Ces repères aident à la décision du staff ; ils ne constituent ni un diagnostic ni une prédiction de blessure.</p>
      </section>
    </div>
  );
}
