import Link from "next/link";
import { Stethoscope } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { listPlayerOptions } from "@/lib/phase2/data";
import { loadInjuries } from "@/lib/medical/data";
import { daysOut, PHASE_AVAILABILITY, PHASE_LABELS, SIDE_LABELS, ZONE_LABELS } from "@/lib/medical/labels";
import { PageHeader } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { InjuryForm } from "@/components/medical/medical-forms";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Suivi médical" };

export default async function MedicalPage() {
  const ctx = await requirePermission("medical.read");
  const today = new Date().toISOString().slice(0, 10);
  const [injuries, players] = await Promise.all([loadInjuries(ctx), listPlayerOptions(ctx)]);
  const byId = new Map(players.map((p) => [p.id, p]));
  const open = injuries.filter((i) => !i.returned_on);
  const closed = injuries.filter((i) => i.returned_on);
  const rows = (list: typeof injuries) => list.map((i) => {
    const p = byId.get(i.player_id);
    return (
      <TR key={i.id}>
        <TD className="whitespace-nowrap"><Link href={`/medical/${i.id}`} className="font-semibold hover:underline">{p ? `${p.shirt ? `${p.shirt}. ` : ""}${p.name}` : "Joueuse archivée"}</Link></TD>
        <TD className="whitespace-nowrap">{formatDate(i.occurred_on)}</TD>
        <TD>{ZONE_LABELS[i.body_zone]}{i.side !== "sans_objet" ? ` · ${SIDE_LABELS[i.side].toLowerCase()}` : ""}</TD>
        <TD>{PHASE_LABELS[i.phase]}</TD>
        <TD><Badge variant={i.returned_on ? "success" : i.phase === "reprise_partielle" ? "warning" : "danger"}>{PHASE_AVAILABILITY[i.phase]}</Badge></TD>
        <TD className="whitespace-nowrap">{i.returned_on ? formatDate(i.returned_on) : i.expected_return_on ? `prévu le ${formatDate(i.expected_return_on)}` : "—"}</TD>
        <TD className="text-right tabular-nums">{daysOut(i, today)}</TD>
      </TR>
    );
  });
  const head = <THead><TR><TH>Joueuse</TH><TH>Date</TH><TH>Zone</TH><TH>Étape</TH><TH>Disponibilité</TH><TH>Retour</TH><TH className="text-right">Jours</TH></TR></THead>;

  return (
    <div>
      <PageHeader eyebrow="Sport science" title="Suivi médical"
        description="Réservé au staff médical (et à l'administrateur). Aucun diagnostic n'est enregistré : zone, contexte et étapes du retour au jeu. Le reste du staff voit seulement la disponibilité (indisponible, restreinte, disponible)." />
      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <div className="space-y-5">
          <section aria-labelledby="open-title">
            <h2 id="open-title" className="mb-2 font-display text-lg font-bold uppercase">En cours <span className="text-sm font-normal normal-case text-muted-foreground">· {open.length}</span></h2>
            {open.length === 0 ? (
              <EmptyState icon={Stethoscope} title="Aucune blessure en cours" description="Les blessures déclarées apparaissent ici jusqu'à la reprise complète." />
            ) : <div className="overflow-x-auto rounded-xl border"><Table>{head}<TBody>{rows(open)}</TBody></Table></div>}
          </section>
          {closed.length ? (
            <section aria-labelledby="closed-title">
              <h2 id="closed-title" className="mb-2 font-display text-lg font-bold uppercase">Historique <span className="text-sm font-normal normal-case text-muted-foreground">· {closed.length}</span></h2>
              <div className="overflow-x-auto rounded-xl border"><Table>{head}<TBody>{rows(closed)}</TBody></Table></div>
            </section>
          ) : null}
        </div>
        {can(ctx, "medical.write") ? <InjuryForm today={today} players={players.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt }))} /> : null}
      </div>
    </div>
  );
}
