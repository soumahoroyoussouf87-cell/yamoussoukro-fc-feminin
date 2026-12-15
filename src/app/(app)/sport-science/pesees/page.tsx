import Link from "next/link";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPlayerOptions } from "@/lib/phase2/data";
import { BMI_NOTE, fmt1, fmtDelta, type Measurement } from "@/lib/sportscience/body";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { WeighingGrid } from "@/components/sportscience/weighing-grid";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Pesées" };

export default async function WeighingPage({ searchParams }: PageProps<"/sport-science/pesees">) {
  const ctx = await requirePermission("sportscience.read");
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today ? sp.date : today;
  const supabase = await createClient();
  const [players, { data }, { data: heightsData }] = await Promise.all([
    listPlayerOptions(ctx),
    supabase.from("body_measurements").select("player_id, measured_on, weight_kg, height_cm, bmi")
      .eq("club_id", ctx.clubId).order("measured_on"),
    supabase.from("players").select("id, height_cm").eq("club_id", ctx.clubId).is("archived_at", null),
  ]);
  const all = ((data ?? []) as Measurement[]).map((m) => ({ ...m, weight_kg: Number(m.weight_kg), bmi: m.bmi == null ? null : Number(m.bmi) }));
  const heights = Object.fromEntries((heightsData ?? []).map((h) => [h.id, h.height_cm]));
  const initial = Object.fromEntries(all.filter((m) => m.measured_on === date).map((m) => [m.player_id, { weight_kg: m.weight_kg, height_cm: m.height_cm }]));
  const previous: Record<string, { weight_kg: number; measured_on: string }> = {};
  for (const m of all) if (m.measured_on < date) previous[m.player_id] = { weight_kg: m.weight_kg, measured_on: m.measured_on };
  const editable = can(ctx, "sportscience.write") || can(ctx, "medical.write");
  const lite = players.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt, position: p.positionLabel }));
  const dates = [...new Set(all.map((m) => m.measured_on))];

  const summary = players.map((p) => {
    const mine = all.filter((m) => m.player_id === p.id);
    const first = mine[0];
    const last = mine[mine.length - 1];
    return { p, n: mine.length, first, last, delta: first && last ? Math.round((last.weight_kg - first.weight_kg) * 10) / 10 : null };
  }).filter((s) => s.n > 0);

  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Pesées"
        description="Poids et taille des joueuses à chaque pesée. L'IMC et l'évolution se calculent automatiquement ; la taille de la fiche joueuse suit la pesée la plus récente." />
      <SportNav />
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/sport-science/pesees">
        <label className="text-sm font-medium" htmlFor="pw-date">Date de la pesée</label>
        <input id="pw-date" name="date" type="date" max={today} defaultValue={date} className="h-9 rounded-md border bg-background px-2 text-sm" />
        <button type="submit" className="h-9 rounded-md border px-3 text-sm font-medium hover:bg-accent">Afficher</button>
        {date !== today ? <Link href="/sport-science/pesees" className="text-sm text-primary-text hover:underline">Aujourd&apos;hui</Link> : null}
        {dates.length ? (
          <span className="ml-2 flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            Pesées enregistrées :
            {dates.slice(-8).map((d) => (
              <Link key={d} href={`/sport-science/pesees?date=${d}`} className={d === date ? "font-semibold text-foreground" : "text-primary-text hover:underline"}>{formatDate(d)}</Link>
            ))}
          </span>
        ) : null}
      </form>
      <div className="space-y-5">
        <WeighingGrid key={date} date={date} players={lite} initial={initial} previous={previous} heights={heights} editable={editable} />
        <section aria-labelledby="ps-title">
          <h2 id="ps-title" className="mb-2 font-display text-lg font-bold uppercase">Évolution depuis la première pesée</h2>
          {summary.length === 0 ? <p className="text-sm text-muted-foreground">Aucune pesée enregistrée.</p> : (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <THead>
                  <TR>
                    <TH>Joueuse</TH><TH className="text-right">Taille</TH>
                    <TH className="text-right">Poids initial</TH><TH className="text-right">Poids actuel</TH>
                    <TH className="text-right">Évolution</TH><TH className="text-right">IMC initial</TH><TH className="text-right">IMC actuel</TH>
                    <TH className="text-center">Pesées</TH>
                  </TR>
                </THead>
                <TBody>
                  {summary.map(({ p, n, first, last, delta }) => (
                    <TR key={p.id}>
                      <TD className="whitespace-nowrap font-medium"><Link href={`/effectif/${p.id}#pesees`} className="hover:underline">{p.shirt ? `${p.shirt}. ` : ""}{p.name}</Link></TD>
                      <TD className="text-right tabular-nums">{last.height_cm} cm</TD>
                      <TD className="text-right tabular-nums">{fmt1(first.weight_kg)} kg<span className="block text-xs text-muted-foreground">{formatDate(first.measured_on)}</span></TD>
                      <TD className="text-right tabular-nums">{fmt1(last.weight_kg)} kg<span className="block text-xs text-muted-foreground">{formatDate(last.measured_on)}</span></TD>
                      <TD className="text-right font-semibold tabular-nums">{n > 1 ? `${fmtDelta(delta)} kg` : "—"}</TD>
                      <TD className="text-right tabular-nums">{fmt1(first.bmi)}</TD>
                      <TD className="text-right font-semibold tabular-nums">{fmt1(last.bmi)}</TD>
                      <TD className="text-center tabular-nums">{n}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{BMI_NOTE}</p>
        </section>
      </div>
    </div>
  );
}
