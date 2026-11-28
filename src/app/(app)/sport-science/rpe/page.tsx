import Link from "next/link";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { listPlayerOptions, matchTitle } from "@/lib/phase2/data";
import { deleteRpeRecord } from "@/lib/sportscience/actions";
import { PageHeader } from "@/components/ui/page-header";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "@/components/phase2/action-button";
import { SportNav } from "@/components/sportscience/sport-nav";
import { ExtraActivityForm } from "@/components/sportscience/rpe-forms";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "RPE des matchs et séances complémentaires" };

export default async function RpePage() {
  const ctx = await requirePermission("sportscience.read");
  const supabase = await createClient();
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const [{ data: matches }, { data: records }, players] = await Promise.all([
    supabase.from("matches").select("id, kickoff_at, home_away, matchday, status, goals_for, goals_against, opponents(name), rpe_records(count)")
      .eq("club_id", ctx.clubId).lte("kickoff_at", now).neq("status", "annule").order("kickoff_at", { ascending: false }).limit(30),
    supabase.from("rpe_records").select("id, activity_on, source, label, minutes, rpe, srpe, player_id")
      .eq("club_id", ctx.clubId).neq("source", "match").order("activity_on", { ascending: false }).order("created_at", { ascending: false }).limit(60),
    listPlayerOptions(ctx),
  ]);
  const names = new Map(players.map((p) => [p.id, `${p.shirt ? `${p.shirt}. ` : ""}${p.name}`]));
  const writer = can(ctx, "sportscience.write") || can(ctx, "planning.write");

  return (
    <div>
      <PageHeader eyebrow="Sport science" title="RPE des matchs et séances complémentaires"
        description="La charge des entraînements se saisit dans les présences de chaque fiche de séance. Ici : les matchs et les activités hors séance collective." />
      <SportNav />
      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <section aria-labelledby="m-title">
          <h2 id="m-title" className="mb-2 font-display text-lg font-bold uppercase">Matchs</h2>
          {(matches ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Aucun match passé.</p> : (
            <ul className="divide-y rounded-xl border bg-card">
              {(matches ?? []).map((m) => {
                const n = (m.rpe_records as unknown as { count: number }[])[0]?.count ?? 0;
                return (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                    <div>
                      <p className="font-medium">{matchTitle(m as never)}{m.goals_for != null ? ` · ${m.goals_for}-${m.goals_against}` : ""}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(m.kickoff_at)}{m.matchday ? ` · ${m.matchday}` : ""} · {n ? `${n} RPE saisi${n > 1 ? "s" : ""}` : "aucun RPE saisi"}</p>
                    </div>
                    <Link href={`/sport-science/rpe/match/${m.id}`} className="text-sm font-semibold text-primary-text hover:underline">{writer ? (n ? "Compléter" : "Saisir les RPE") : "Voir"}</Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <div className="space-y-5">
          {writer ? <ExtraActivityForm today={today} players={players.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt }))} /> : null}
          <section aria-labelledby="x-title">
            <h2 id="x-title" className="mb-2 font-display text-lg font-bold uppercase">Dernières séances complémentaires</h2>
            {(records ?? []).length === 0 ? <p className="text-sm text-muted-foreground">Aucune séance complémentaire saisie.</p> : (
              <div className="overflow-x-auto rounded-xl border">
                <Table>
                  <THead><TR><TH>Date</TH><TH>Joueuse</TH><TH>Activité</TH><TH className="text-right">Min</TH><TH className="text-right">RPE</TH><TH className="text-right">sRPE</TH>{writer ? <TH><span className="sr-only">Actions</span></TH> : null}</TR></THead>
                  <TBody>
                    {(records ?? []).map((r) => (
                      <TR key={r.id}>
                        <TD className="whitespace-nowrap">{formatDate(r.activity_on)}</TD>
                        <TD>{names.get(r.player_id) ?? "—"}</TD>
                        <TD className="text-muted-foreground">{r.label}</TD>
                        <TD className="text-right tabular-nums">{r.minutes}</TD>
                        <TD className="text-right tabular-nums">{r.rpe}</TD>
                        <TD className="text-right font-semibold tabular-nums">{r.srpe}</TD>
                        {writer ? <TD><ActionButton variant="ghost" action={deleteRpeRecord.bind(null, r.id)} confirm="Supprimer">Supprimer</ActionButton></TD> : null}
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
