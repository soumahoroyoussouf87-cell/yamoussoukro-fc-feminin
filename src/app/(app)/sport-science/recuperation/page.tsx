import Link from "next/link";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPlayerOptions } from "@/lib/phase2/data";
import { addDays } from "@/lib/sportscience/engine";
import { WELLNESS_FIELDS, WELLNESS_LABELS, wellnessFlag, type WellnessField } from "@/lib/medical/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { SportNav } from "@/components/sportscience/sport-nav";
import { WellnessGrid } from "@/components/medical/wellness-grid";
import { cn, formatDate } from "@/lib/utils";

export const metadata = { title: "Récupération" };

export default async function RecoveryPage({ searchParams }: PageProps<"/sport-science/recuperation">) {
  const ctx = await requirePermission("sportscience.read");
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) && sp.date <= today ? sp.date : today;
  const from = addDays(date, -6);
  const supabase = await createClient();
  const [players, { data }] = await Promise.all([
    listPlayerOptions(ctx),
    supabase.from("wellness_records").select(`player_id, recorded_on, ${WELLNESS_FIELDS.join(", ")}`)
      .eq("club_id", ctx.clubId).gte("recorded_on", from).lte("recorded_on", date),
  ]);
  type Rec = { player_id: string; recorded_on: string } & Record<WellnessField, number | null>;
  const recs = ((data ?? []) as unknown as Rec[]).map((r) => ({ ...r, sleep_hours: r.sleep_hours == null ? null : Number(r.sleep_hours) }));
  const initial = Object.fromEntries(recs.filter((r) => r.recorded_on === date).map((r) => [r.player_id, Object.fromEntries(WELLNESS_FIELDS.map((f) => [f, r[f]])) as Record<WellnessField, number | null>]));
  const editable = can(ctx, "sportscience.write") || can(ctx, "medical.write");
  const lite = players.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt }));

  const summary = players.map((p) => {
    const mine = recs.filter((r) => r.player_id === p.id);
    const mean = Object.fromEntries(WELLNESS_FIELDS.map((f) => {
      const v = mine.map((r) => r[f]).filter((x): x is number => x != null);
      return [f, v.length ? v.reduce((a, b) => a + b, 0) / v.length : null];
    })) as Record<WellnessField, number | null>;
    const flags = WELLNESS_FIELDS.filter((f) => wellnessFlag(f, mean[f])).length;
    return { p, n: mine.length, mean, flags };
  }).filter((s) => s.n > 0).sort((a, b) => b.flags - a.flags || a.p.sort - b.p.sort);

  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Récupération"
        description="Questionnaire quotidien facultatif : sommeil, fatigue, courbatures, stress et humeur, de 1 à 5. Les valeurs en orange sont des repères pour le staff, pas un diagnostic." />
      <SportNav />
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/sport-science/recuperation">
        <label className="text-sm font-medium" htmlFor="w-date">Jour</label>
        <input id="w-date" name="date" type="date" max={today} defaultValue={date} className="h-9 rounded-md border bg-background px-2 text-sm" />
        <button type="submit" className="h-9 rounded-md border px-3 text-sm font-medium hover:bg-accent">Afficher</button>
        {date !== today ? <Link href="/sport-science/recuperation" className="text-sm text-primary-text hover:underline">Aujourd&apos;hui</Link> : null}
      </form>
      <div className="space-y-5">
        <WellnessGrid key={date} date={date} players={lite} initial={initial} editable={editable} />
        <section aria-labelledby="s-title">
          <h2 id="s-title" className="mb-2 font-display text-lg font-bold uppercase">Moyennes sur 7 jours <span className="text-sm font-normal normal-case text-muted-foreground">· du {formatDate(from)} au {formatDate(date)}</span></h2>
          {summary.length === 0 ? <p className="text-sm text-muted-foreground">Aucune réponse sur cette période.</p> : (
            <div className="overflow-x-auto rounded-xl border">
              <Table>
                <THead><TR><TH>Joueuse</TH><TH className="text-center">Réponses</TH>{WELLNESS_FIELDS.map((f) => <TH key={f} className="text-right">{WELLNESS_LABELS[f]}</TH>)}</TR></THead>
                <TBody>
                  {summary.map(({ p, n, mean }) => (
                    <TR key={p.id}>
                      <TD className="whitespace-nowrap font-medium">{p.shirt ? `${p.shirt}. ` : ""}{p.name}</TD>
                      <TD className="text-center tabular-nums">{n}</TD>
                      {WELLNESS_FIELDS.map((f) => (
                        <TD key={f} className={cn("text-right tabular-nums", wellnessFlag(f, mean[f]) && "font-semibold text-warning")}>
                          {mean[f] == null ? "—" : mean[f]!.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}
                        </TD>
                      ))}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
