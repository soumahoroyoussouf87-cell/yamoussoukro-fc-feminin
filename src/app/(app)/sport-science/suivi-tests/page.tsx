import Link from "next/link";
import { LineChart } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { listPlayerOptions } from "@/lib/phase2/data";
import { listPhysicalProtocols, loadPhysicalResults, type PhysicalPoint } from "@/lib/sportscience/data";
import { evolution, formatMeasure, QUALITY_LABELS, type Better } from "@/lib/sportscience/engine";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { cn, formatDate } from "@/lib/utils";

export const metadata = { title: "Suivi des tests physiques" };

const fmt = (n: number | null | undefined, unit = "") => (n == null ? "—" : `${formatMeasure(n, unit)}${unit && unit !== "nombre" ? ` ${unit}` : ""}`);

/** Résultats de la version la plus récente du protocole (on ne compare jamais deux versions). */
function lastVersion(points: PhysicalPoint[]) {
  if (!points.length) return { points: [], version: null as number | null, older: 0 };
  const version = points.at(-1)!.version;
  const same = points.filter((p) => p.version === version);
  return { points: same, version, older: points.length - same.length };
}

function Delta({ points, better, unit }: { points: PhysicalPoint[]; better: Better; unit: string }) {
  const ev = evolution(points.map((p) => ({ date: p.date, value: p.best })), better);
  if (!ev) return <span className="text-muted-foreground">—</span>;
  const sign = ev.delta > 0 ? "+" : "";
  return (
    <span className={cn("tabular-nums", ev.improved === true && "text-success", ev.improved === false && "text-danger")}>
      {sign}{fmt(ev.delta, unit)}{ev.relative != null ? ` (${sign}${String(ev.relative).replace(".", ",")} %)` : ""}
      <span className="sr-only">{ev.improved === true ? " : progression" : ev.improved === false ? " : régression" : " : stable"}</span>
    </span>
  );
}

export default async function PhysicalFollowUpPage({ searchParams }: PageProps<"/sport-science/suivi-tests">) {
  const ctx = await requirePermission("sportscience.read");
  const sp = await searchParams;
  const [protocols, players, results] = await Promise.all([listPhysicalProtocols(ctx), listPlayerOptions(ctx), loadPhysicalResults(ctx)]);
  const playerId = typeof sp.joueuse === "string" ? sp.joueuse : null;
  const withData = protocols.filter((p) => results.some((r) => r.protocolId === p.id));
  const testId = typeof sp.test === "string" ? sp.test : withData[0]?.id ?? null;
  const protocol = protocols.find((p) => p.id === testId) ?? null;
  const player = playerId ? players.find((p) => p.id === playerId) ?? null : null;

  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Suivi des tests physiques"
        description="Évolution entre le premier et le dernier résultat validé, à protocole identique (même version). En vert : progression ; en rouge : régression, selon le sens du test." />
      <SportNav />
      {results.length === 0 ? (
        <EmptyState icon={LineChart} title="Aucun résultat validé" description="Le suivi apparaît dès qu'une séance de tests physiques est validée." />
      ) : player ? (
        <section aria-labelledby="pl-title">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="pl-title" className="font-display text-xl font-bold uppercase">{player.shirt ? `${player.shirt}. ` : ""}{player.name}</h2>
            <Link href={`/sport-science/suivi-tests${testId ? `?test=${testId}` : ""}`} className="text-sm font-medium hover:underline">Retour au suivi par test</Link>
          </div>
          <div className="overflow-x-auto rounded-xl border">
            <Table>
              <THead><TR><TH>Test</TH><TH>Qualité</TH><TH className="text-center">Mesures</TH><TH>Premier</TH><TH>Dernier</TH><TH>Évolution</TH></TR></THead>
              <TBody>
                {protocols.map((p) => {
                  const lv = lastVersion(results.filter((r) => r.protocolId === p.id && r.playerId === player.id));
                  if (!lv.points.length) return null;
                  return (
                    <TR key={p.id}>
                      <TD className="font-medium">{p.name} <span className="text-xs text-muted-foreground">v{lv.version}</span></TD>
                      <TD className="text-muted-foreground">{QUALITY_LABELS[p.quality]}</TD>
                      <TD className="text-center tabular-nums">{lv.points.length}</TD>
                      <TD className="tabular-nums">{fmt(lv.points[0].best, p.unit)} <span className="text-xs text-muted-foreground">{formatDate(lv.points[0].date)}</span></TD>
                      <TD className="tabular-nums">{fmt(lv.points.at(-1)!.best, p.unit)} <span className="text-xs text-muted-foreground">{formatDate(lv.points.at(-1)!.date)}</span></TD>
                      <TD><Delta points={lv.points} better={p.better} unit={p.unit} /></TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </div>
        </section>
      ) : (
        <>
          <nav aria-label="Tests" className="mb-4 flex flex-wrap gap-1.5">
            {withData.map((p) => (
              <Link key={p.id} href={`/sport-science/suivi-tests?test=${p.id}`} aria-current={p.id === testId ? "page" : undefined}
                className={cn("rounded-full border px-3 py-1 text-sm", p.id === testId ? "border-fuchsia bg-fuchsia/10 font-semibold" : "text-muted-foreground hover:bg-muted")}>
                {p.name}
              </Link>
            ))}
          </nav>
          {protocol ? (() => {
            const rows = players.map((pl) => ({ pl, lv: lastVersion(results.filter((r) => r.protocolId === protocol.id && r.playerId === pl.id)) }))
              .filter((r) => r.lv.points.length);
            const ranked = [...rows].sort((a, b) => {
              const x = a.lv.points.at(-1)!.best!;
              const y = b.lv.points.at(-1)!.best!;
              return protocol.better === "bas" ? x - y : y - x;
            });
            return (
              <section aria-labelledby="t-title">
                <h2 id="t-title" className="mb-1 font-display text-xl font-bold uppercase">{protocol.name}</h2>
                <p className="mb-3 text-sm text-muted-foreground">{QUALITY_LABELS[protocol.quality]} · classement sur le dernier résultat ({protocol.better === "bas" ? "le plus bas est le meilleur" : "le plus haut est le meilleur"}).</p>
                <div className="overflow-x-auto rounded-xl border">
                  <Table>
                    <THead><TR><TH>#</TH><TH>Joueuse</TH><TH>Dernier résultat</TH><TH>Date</TH><TH>Indice</TH><TH>Évolution</TH><TH className="text-center">Mesures</TH></TR></THead>
                    <TBody>
                      {ranked.map(({ pl, lv }, i) => {
                        const last = lv.points.at(-1)!;
                        return (
                          <TR key={pl.id}>
                            <TD className="tabular-nums text-muted-foreground">{i + 1}</TD>
                            <TD><Link className="font-medium hover:underline" href={`/sport-science/suivi-tests?joueuse=${pl.id}&test=${protocol.id}`}>{pl.shirt ? `${pl.shirt}. ` : ""}{pl.name}</Link></TD>
                            <TD className="font-semibold tabular-nums">{fmt(last.best, protocol.unit)}</TD>
                            <TD className="whitespace-nowrap text-muted-foreground">{formatDate(last.date)}</TD>
                            <TD className="tabular-nums">{fmt(last.index)}</TD>
                            <TD><Delta points={lv.points} better={protocol.better} unit={protocol.unit} /></TD>
                            <TD className="text-center tabular-nums">{lv.points.length}{lv.older ? <span className="block text-xs text-muted-foreground">+{lv.older} ancienne version</span> : null}</TD>
                          </TR>
                        );
                      })}
                    </TBody>
                  </Table>
                </div>
              </section>
            );
          })() : null}
        </>
      )}
    </div>
  );
}
