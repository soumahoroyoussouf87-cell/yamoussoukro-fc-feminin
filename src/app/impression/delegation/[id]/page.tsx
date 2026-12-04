import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMatch, matchTitle } from "@/lib/phase2/data";
import { dayLong, dayOf, HOME_AWAY_LABELS, timeOf, WORKFLOW_LABELS } from "@/lib/phase2/labels";
import { formatDateTime } from "@/lib/utils";
import { PrintToolbar } from "@/components/phase2/print-toolbar";
import { DocHeader } from "@/components/phase2/doc-header";
import { isKit } from "@/lib/phase2/kits";
import { DelegationSheet, type DelegationRow } from "@/components/phase2/delegation-sheet";

export const metadata = { title: "Délégation officielle" };

const fcfa = (n: number | null) => (n == null ? "—" : `${new Intl.NumberFormat("fr-FR").format(n)} FCFA`);

export default async function PrintDelegation({ params }: PageProps<"/impression/delegation/[id]">) {
  await requirePermission("matches.read");
  const { id } = await params;
  const m = await getMatch(id);
  if (!m) notFound();
  const supabase = await createClient();
  const { data: d } = await supabase
    .from("delegations")
    .select("*, head:staff_members!delegations_head_staff_id_fkey(first_name, last_name), delegation_members(id, member_group, external_name, function_label, room, players(first_name, last_name), staff_members(first_name, last_name, roles(label)))")
    .eq("match_id", id)
    .maybeSingle();
  if (!d) return <><PrintToolbar filename="delegation" /><div id="document" className="print-sheet"><DocHeader title="Délégation officielle" /><p>Aucune délégation enregistrée pour ce match.</p></div></>;
  const members = d.delegation_members ?? [];
  const name = (x: (typeof members)[number]) => (x.players ? `${x.players.last_name.toUpperCase()} ${x.players.first_name}` : x.staff_members ? `${x.staff_members.last_name.toUpperCase()} ${x.staff_members.first_name}` : x.external_name ?? "");
  const official = d.status === "valide" || d.status === "publie";
  const info: [string, string | null][] = [
    ["Chef de délégation", d.head ? `${d.head.first_name} ${d.head.last_name}` : null], ["Transport", d.transport], ["Chauffeur", d.driver],
    ["Départ", d.departure_at ? formatDateTime(d.departure_at) : null], ["Retour", d.return_at ? formatDateTime(d.return_at) : null],
    ["Hébergement", d.accommodation], ["Restauration", d.catering],
  ];
  const rows: DelegationRow[] = members.map((x) => ({
    id: x.id, group: x.member_group, name: name(x), room: x.room ?? "",
    fn: x.function_label ?? x.staff_members?.roles?.label ?? (x.member_group === "joueuse" ? "Joueuse" : ""),
  }));
  return (
    <>
      <PrintToolbar filename={`delegation-${dayOf(m.kickoff_at)}`} />
      <DelegationSheet
        subtitle={`${matchTitle(m)} · ${dayLong(dayOf(m.kickoff_at))} · ${timeOf(m.kickoff_at)}`}
        status={WORKFLOW_LABELS[d.status]}
        official={official}
        competitionLine={<><strong>Compétition :</strong> {m.competitions?.name ?? "—"}{m.matchday ? ` · ${m.matchday}` : ""} · <strong>Lieu :</strong> {HOME_AWAY_LABELS[m.home_away]}{m.venue ? ` — ${m.venue}` : ""}</>}
        info={info}
        rows={rows}
        schedule={d.schedule}
        tripProgram={d.trip_program}
        equipment={d.equipment}
        kit={isKit(d.kit) ? d.kit : null}
        budget={`Budget prévu : ${fcfa(d.budget_planned)} · Budget réel : ${fcfa(d.budget_actual)}`}
      />
    </>
  );
}
