import { playerRpc, requirePlayer } from "@/lib/player/data";
import { evolution, formatMeasure, QUALITY_LABELS, type Better, type Quality } from "@/lib/sportscience/engine";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Mes tests physiques" };
type Res = { protocol_id: string; protocol: string; quality: Quality; unit: string; better: Better; tested_on: string; session: string; best_value: number; index_value: number | null; protocol_version: number };

export default async function MyTests() {
  const { player } = await requirePlayer();
  if (!player) return null;
  const rows = await playerRpc<Res>("player_physical_results");
  const byProtocol = new Map<string, Res[]>();
  for (const r of rows) byProtocol.set(r.protocol_id, [...(byProtocol.get(r.protocol_id) ?? []), { ...r, best_value: Number(r.best_value) }]);
  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold uppercase">Mes tests physiques</h1>
      {byProtocol.size === 0 ? <p className="text-sm text-muted-foreground">Aucun résultat validé pour l&apos;instant.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {[...byProtocol.values()].map((list) => {
            const last = list[list.length - 1];
            const same = list.filter((r) => r.protocol_version === last.protocol_version);
            const evo = evolution(same.map((r) => ({ date: r.tested_on, value: r.best_value })), last.better);
            return (
              <section key={last.protocol_id} className="rounded-xl border bg-card p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{QUALITY_LABELS[last.quality]}</p>
                <h2 className="font-display text-lg font-bold uppercase">{last.protocol}</h2>
                <p className="mt-1 text-2xl font-bold tabular-nums">{formatMeasure(last.best_value, last.unit)}</p>
                <p className="text-xs text-muted-foreground">le {formatDate(last.tested_on)}{last.index_value != null ? ` · indice ${Number(last.index_value).toLocaleString("fr-FR")}/100` : ""}</p>
                {evo && evo.n > 1 ? (
                  <p className={`mt-2 text-sm font-medium ${evo.improved ? "text-success" : evo.improved === false ? "text-danger" : ""}`}>
                    {evo.improved ? "En progrès" : evo.improved === false ? "En baisse" : "Stable"} depuis le premier test ({evo.delta > 0 ? "+" : ""}{formatMeasure(evo.delta, last.unit)})
                  </p>
                ) : null}
                {list.length > 1 ? (
                  <ul className="mt-2 text-xs text-muted-foreground">
                    {list.slice(0, -1).reverse().map((r) => <li key={r.tested_on + r.session}>{formatDate(r.tested_on)} : {formatMeasure(r.best_value, r.unit)}</li>)}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
