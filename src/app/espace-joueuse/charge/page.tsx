import { playerRpc, requirePlayer, todayAbidjan } from "@/lib/player/data";
import { addDays, weeklySeries, type LoadEntry, type LoadSource } from "@/lib/sportscience/engine";
import { LoadBars, weekLabel } from "@/components/sportscience/load-charts";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Ma charge" };
const SOURCE: Record<LoadSource, string> = { entrainement: "Entraînement", match: "Match", complementaire: "Séance complémentaire", autre: "Autre" };

export default async function MyLoad() {
  const { player } = await requirePlayer();
  if (!player) return null;
  const today = todayAbidjan();
  const rows = await playerRpc<{ date: string; source: LoadSource; label: string; minutes: number; rpe: number; srpe: number }>("player_load", { p_from: addDays(today, -84) });
  const entries: LoadEntry[] = rows.map((r) => ({ playerId: player.id, date: r.date, srpe: r.srpe, minutes: r.minutes, rpe: r.rpe, source: r.source, label: r.label }));
  const weeks = weeklySeries(entries, today, 12);
  const week = entries.filter((e) => e.date > addDays(today, -7)).reduce((a, e) => a + e.srpe, 0);
  const recent = [...rows].reverse().slice(0, 20);
  return (
    <div className="space-y-5">
      <h1 className="font-display text-2xl font-bold uppercase">Ma charge</h1>
      <p className="text-sm text-muted-foreground">Charge = minutes × effort ressenti (RPE). 7 derniers jours : <strong className="text-foreground">{week.toLocaleString("fr-FR")} UA</strong>.</p>
      <section className="rounded-xl border bg-card p-4" aria-labelledby="g-title">
        <h2 id="g-title" className="mb-2 font-display text-lg font-bold uppercase">12 dernières semaines</h2>
        <LoadBars label="Charge hebdomadaire" data={weeks.map((w) => ({ key: w.week, label: weekLabel(w.week), value: w.sessions ? w.load : null, detail: `${w.sessions} activité(s)` }))} />
      </section>
      <section aria-labelledby="a-title">
        <h2 id="a-title" className="mb-2 font-display text-lg font-bold uppercase">Dernières activités</h2>
        {recent.length === 0 ? <p className="text-sm text-muted-foreground">Aucune charge enregistrée pour l&apos;instant.</p> : (
          <ul className="divide-y rounded-xl border bg-card">
            {recent.map((r, i) => (
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                <span><span className="font-medium">{formatDate(r.date)}</span> · {SOURCE[r.source]}{r.label && r.source !== "match" ? ` · ${r.label}` : ""}</span>
                <span className="tabular-nums text-muted-foreground">{r.minutes} min × RPE {r.rpe} = <strong className="text-foreground">{r.srpe}</strong></span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
