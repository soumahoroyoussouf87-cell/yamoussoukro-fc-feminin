import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { listPlayerOptions } from "@/lib/phase2/data";
import { loadInjuries } from "@/lib/medical/data";
import { deleteInjury, deleteInjuryStep } from "@/lib/medical/actions";
import { CONTEXT_LABELS, daysOut, MECHANISM_LABELS, PHASE_AVAILABILITY, PHASE_LABELS, SIDE_LABELS, ZONE_LABELS } from "@/lib/medical/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/phase2/notice";
import { ActionButton } from "@/components/phase2/action-button";
import { InjuryForm, StepForm } from "@/components/medical/medical-forms";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Blessure" };

export default async function InjuryPage({ params, searchParams }: PageProps<"/medical/[id]">) {
  const ctx = await requirePermission("medical.read");
  const { id } = await params;
  const sp = await searchParams;
  const [injuries, players] = await Promise.all([loadInjuries(ctx), listPlayerOptions(ctx)]);
  const i = injuries.find((x) => x.id === id);
  if (!i) notFound();
  const p = players.find((x) => x.id === i.player_id);
  const today = new Date().toISOString().slice(0, 10);
  const writer = can(ctx, "medical.write");
  const name = p ? `${p.shirt ? `${p.shirt}. ` : ""}${p.name}` : "Joueuse archivée";
  const others = injuries.filter((x) => x.player_id === i.player_id && x.id !== i.id);

  return (
    <div>
      <PageHeader eyebrow={`Suivi médical · ${formatDate(i.occurred_on)}`} title={name}
        description={`${ZONE_LABELS[i.body_zone]}${i.side !== "sans_objet" ? ` (${SIDE_LABELS[i.side].toLowerCase()})` : ""} · ${CONTEXT_LABELS[i.context]} · ${MECHANISM_LABELS[i.mechanism]}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline"><Link href="/medical">Toutes les blessures</Link></Button>
            {writer ? <ActionButton variant="outline" action={deleteInjury.bind(null, i.id)} confirm="Confirmer la suppression">Supprimer</ActionButton> : null}
          </div>
        } />
      {sp.nouvelle ? <div className="mb-4"><Notice>Blessure déclarée. Le staff voit maintenant « indisponible » pour cette joueuse, sans aucun détail médical.</Notice></div> : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">Étape actuelle</p><p className="font-semibold">{PHASE_LABELS[i.phase]}</p></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">Disponibilité vue par le staff</p>
          <Badge variant={i.returned_on ? "success" : i.phase === "reprise_partielle" ? "warning" : "danger"}>{PHASE_AVAILABILITY[i.phase]}</Badge></div>
        <div className="rounded-xl border bg-card p-4"><p className="text-xs text-muted-foreground">{i.returned_on ? "Retour complet" : "Retour prévu"}</p>
          <p className="font-semibold">{i.returned_on ? formatDate(i.returned_on) : i.expected_return_on ? formatDate(i.expected_return_on) : "Non précisé"} <span className="text-sm font-normal text-muted-foreground">· {daysOut(i, today)} jour(s)</span></p></div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-5">
          <section aria-labelledby="steps-title" className="rounded-xl border bg-card p-4">
            <h2 id="steps-title" className="mb-3 font-display text-lg font-bold uppercase">Retour au jeu</h2>
            <ol className="space-y-3 border-l-2 border-primary/40 pl-4">
              {i.steps.map((s, k) => (
                <li key={s.id} className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">{PHASE_LABELS[s.phase]} <span className="text-sm font-normal text-muted-foreground">· {formatDate(s.step_on)}</span></p>
                    {s.note ? <p className="text-sm text-muted-foreground">{s.note}</p> : null}
                  </div>
                  {writer && k > 0 ? <ActionButton variant="ghost" action={deleteInjuryStep.bind(null, i.id, s.id)} confirm="Confirmer">Retirer</ActionButton> : null}
                </li>
              ))}
            </ol>
            {i.care_notes ? <p className="mt-4 rounded-lg bg-muted/50 p-3 text-sm"><span className="font-medium">Observations de soins : </span>{i.care_notes}</p> : null}
          </section>
          {others.length ? (
            <section aria-labelledby="hist-title">
              <h2 id="hist-title" className="mb-2 font-display text-lg font-bold uppercase">Autres blessures de la joueuse</h2>
              <ul className="divide-y rounded-xl border bg-card">
                {others.map((o) => (
                  <li key={o.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
                    <Link href={`/medical/${o.id}`} className="font-medium hover:underline">{formatDate(o.occurred_on)} · {ZONE_LABELS[o.body_zone]}</Link>
                    <span className="text-muted-foreground">{PHASE_LABELS[o.phase]} · {daysOut(o, today)} jour(s)</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
        {writer ? (
          <div className="space-y-5">
            {!i.returned_on ? <StepForm injuryId={i.id} today={today} minDate={i.occurred_on} current={i.phase} /> : null}
            <InjuryForm today={today} players={players.map((x) => ({ id: x.id, name: x.name, shirt: x.shirt }))} injury={i} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
