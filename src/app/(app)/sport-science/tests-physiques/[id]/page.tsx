import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getApprovalHistory, listPlayerOptions } from "@/lib/phase2/data";
import { listPhysicalProtocols, loadPhysicalSession } from "@/lib/sportscience/data";
import { deletePhysicalSession } from "@/lib/sportscience/actions";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { SportNav } from "@/components/sportscience/sport-nav";
import { Notice } from "@/components/phase2/notice";
import { ApprovalHistory } from "@/components/phase2/approval-history";
import { ActionButton } from "@/components/phase2/action-button";
import { PhysicalSessionMeta, PhysicalSetup, PhysicalSheet, PhysicalWorkflow } from "@/components/sportscience/physical-tests";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Séance de tests physiques" };

export default async function PhysicalSessionPage({ params, searchParams }: PageProps<"/sport-science/tests-physiques/[id]">) {
  const ctx = await requirePermission("sportscience.read");
  const { id } = await params;
  const sp = await searchParams;
  const data = await loadPhysicalSession(id);
  if (!data) notFound();
  const { session: s, results } = data;
  const supabase = await createClient();
  const [players, protocols, history] = await Promise.all([
    listPlayerOptions(ctx), listPhysicalProtocols(ctx), getApprovalHistory("physical_test_sessions", s.id),
  ]);

  let suggested: Set<string> | null = null;
  let source = "Effectif complet";
  if (s.training_session_id) {
    const { data: att } = await supabase.from("training_attendance").select("player_id, status").eq("session_id", s.training_session_id);
    const ids = (att ?? []).filter((a) => a.status === "present" || a.status === "retard").map((a) => a.player_id);
    if (ids.length) { suggested = new Set(ids); source = "Joueuses présentes à la séance"; }
  }

  const canWrite = can(ctx, "sportscience.write");
  const selProtocols = protocols.filter((p) => s.protocol_ids.includes(p.id));
  const byId = new Map(players.map((p) => [p.id, p]));
  const selPlayers = s.player_ids.map((pid) => byId.get(pid)).filter((p): p is NonNullable<typeof p> => !!p).sort((a, b) => a.sort - b.sort);
  const initial = Object.fromEntries(results.map((r) => [`${r.protocol_id}|${r.player_id}`, {
    trials: (r.trial_values ?? []).map((v) => (v == null ? null : Number(v))), notes: r.notes,
  }]));
  const linked = s.training_sessions as unknown as { id: string; number: number; theme: string | null } | null;
  const lite = (p: (typeof protocols)[number]) => ({ id: p.id, name: p.name, quality: p.quality, unit: p.unit, better: p.better, trials: p.trials, ref_best: p.ref_best, ref_limit: p.ref_limit, setup: p.setup, version_no: p.version_no });
  const visible = canWrite ? protocols.filter((p) => p.active || s.protocol_ids.includes(p.id)) : selProtocols;

  return (
    <div>
      <PageHeader eyebrow={`Tests physiques · ${formatDate(s.tested_on)}`} title={s.title}
        description="Les essais sont enregistrés automatiquement. Ils entrent dans le suivi une fois la séance validée."
        actions={<Button asChild variant="outline"><Link href="/sport-science/tests-physiques">Toutes les séances</Link></Button>} />
      <SportNav />
      {sp.nouvelle ? <div className="mb-4"><Notice>Séance créée en brouillon. Cochez les joueuses testées puis saisissez les essais.</Notice></div> : null}

      <div className="mb-5 grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-3">
          <PhysicalWorkflow id={s.id} status={s.status} canWrite={canWrite} />
          <ApprovalHistory items={history} />
        </div>
        <div className="rounded-lg border bg-card p-3 text-sm">
          {linked ? <p className="mb-2">Séance : <Link className="font-semibold hover:underline" href={`/entrainement/seances/${linked.id}`}>n°{linked.number}{linked.theme ? ` · ${linked.theme}` : ""}</Link></p> : null}
          <PhysicalSessionMeta id={s.id} title={s.title} date={s.tested_on} location={s.location} conditions={s.conditions} notes={s.notes} editable={canWrite} />
        </div>
      </div>

      <div className="space-y-5">
        {canWrite ? (
          <PhysicalSetup id={s.id} protocols={visible.map(lite)} selectedProtocols={s.protocol_ids} source={source}
            players={players.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt, suggested: suggested ? suggested.has(p.id) : true }))}
            selectedPlayers={s.player_ids} />
        ) : null}
        {selProtocols.length ? (
          <PhysicalSheet key={`${s.protocol_ids.join()}|${s.player_ids.join()}`} sessionId={s.id} protocols={selProtocols.map(lite)} initial={initial} editable={canWrite}
            players={selPlayers.map((p) => ({ id: p.id, name: p.name, shirt: p.shirt }))} />
        ) : null}
      </div>

      {canWrite ? (
        <div className="mt-8 border-t pt-4">
          <ActionButton action={deletePhysicalSession.bind(null, s.id)} confirm="Supprimer définitivement">Supprimer cette séance de tests</ActionButton>
        </div>
      ) : null}
    </div>
  );
}
