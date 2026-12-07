import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Clock } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { BLOCK_LABELS, CATEGORY_LABELS, INTENSITY_LABELS } from "@/lib/phase2/labels";
import { itemDiagramId, loadTemplateRefs, type TemplatePayload } from "@/lib/training/templates";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { DiagramImage } from "@/components/training/diagram-image";

export const metadata = { title: "Aperçu du modèle" };

type Item = NonNullable<NonNullable<TemplatePayload["phases"]>[number]["items"]>[number];

const hhmm = (t?: string | null) => (t ? t.slice(0, 5).replace(":", "h") : null);
/** Durée de travail d'un élément : séries × durée + récupérations + pause. */
const itemMinutes = (i: Item) => {
  const n = Math.max(1, i.series ?? 1);
  return (i.duration_min ?? 0) * n + ((n - 1) * (i.recovery_sec ?? 0)) / 60 + (i.pause_after_min ?? 0);
};
const dose = (i: Item) => {
  const parts: string[] = [];
  if (i.duration_min) parts.push((i.series ?? 1) > 1 ? `${i.series} × ${i.duration_min} min` : `${i.duration_min} min`);
  if (i.repetitions) parts.push(i.repetitions);
  if (i.recovery_sec) parts.push(`récup. ${i.recovery_sec} s`);
  else if (i.recovery) parts.push(`récup. ${i.recovery}`);
  if (i.pause_after_min) parts.push(`pause ${i.pause_after_min} min`);
  return parts.join(" · ");
};

function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="whitespace-pre-line text-sm">{value}</p>
    </div>
  );
}

export default async function TemplatePreviewPage({ params }: PageProps<"/entrainement/modeles/[id]">) {
  const { id } = await params;
  const ctx = await requirePermission("planning.read");
  const write = can(ctx, "planning.write");
  const supabase = await createClient();
  const { data: t } = await supabase.from("session_templates").select("id, name, description, payload").eq("club_id", ctx.clubId).eq("id", id).maybeSingle();
  if (!t) notFound();
  const p = t.payload as TemplatePayload;
  const s = p.session ?? {};
  const refs = await loadTemplateRefs(ctx, [p]);
  const phases = p.phases ?? [];
  const total = Math.round(phases.reduce((a, ph) => a + (ph.items ?? []).reduce((b, i) => b + itemMinutes(i), 0), 0));
  const hours = [hhmm(s.starts_at), hhmm(s.ends_at)].filter(Boolean).join(" – ");
  // Numéro du premier exercice de chaque phase (numérotation continue).
  const firstNumber = phases.map((_, k) => phases.slice(0, k).reduce((a, ph) => a + (ph.items ?? []).length, 0) + 1);

  return (
    <>
      <PageHeader
        eyebrow="Modèle de séance · Aperçu"
        title={t.name}
        description={t.description ?? undefined}
        actions={
          <>
            <Button asChild variant="outline"><Link href="/entrainement/modeles"><ArrowLeft aria-hidden />Modèles</Link></Button>
            {write ? <Button asChild><Link href={`/entrainement/seances/nouvelle?modele=${t.id}`}>Utiliser ce modèle</Link></Button> : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap gap-2">
            {s.theme ? <Badge>{s.theme}</Badge> : null}
            {s.sub_theme ? <Badge variant="secondary">{s.sub_theme}</Badge> : null}
            {s.intensity ? <Badge variant="outline">Intensité {INTENSITY_LABELS[s.intensity]?.toLowerCase() ?? s.intensity}</Badge> : null}
            {s.planned_rpe != null ? <Badge variant="outline">RPE prévu {s.planned_rpe}</Badge> : null}
            {total ? <Badge variant="outline"><Clock className="size-3" aria-hidden />{total} min de travail</Badge> : null}
          </div>
          <Field label="Objectif principal" value={s.main_objective} />
          <Field label="Objectifs secondaires" value={s.secondary_objectives} />
          {s.specific_objectives?.length ? (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Objectifs spécifiques</p>
              <ul className="ml-4 list-disc text-sm">{s.specific_objectives.map((o) => <li key={o}>{o}</li>)}</ul>
            </div>
          ) : null}
        </Card>
        <Card className="flex flex-col gap-3 p-4">
          <Field label="Horaires" value={hours || null} />
          <Field label="Lieu" value={s.location} />
          <Field label="Public" value={s.audience} />
          <Field label="Système de jeu" value={s.game_system} />
          {(p.equipment ?? []).length ? (
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Matériel</p>
              <ul className="text-sm">{(p.equipment ?? []).map((e) => <li key={e.item}>{e.quantity} × {e.item}</li>)}</ul>
            </div>
          ) : null}
        </Card>
      </div>

      {phases.length ? (
        <Card className="mt-4 p-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Déroulement</p>
          <ol className="flex flex-wrap gap-2 text-sm">
            {phases.map((ph, k) => {
              const min = Math.round((ph.items ?? []).reduce((a, i) => a + itemMinutes(i), 0));
              return <li key={k} className="rounded-md border border-border px-2 py-1"><span className="font-semibold">{k + 1}. {ph.title}</span>{min ? <span className="text-muted-foreground"> · {min} min</span> : null}</li>;
            })}
          </ol>
        </Card>
      ) : null}

      <div className="mt-4 flex flex-col gap-4">
        {phases.map((ph, k) => (
          <section key={k} className="flex flex-col gap-3">
            <h2 className="font-display text-xl font-bold uppercase">
              {k + 1}. {ph.title}
              {ph.block && (BLOCK_LABELS[ph.block] ?? ph.block) !== ph.title ? <span className="ml-2 align-middle text-xs font-normal normal-case text-muted-foreground">{BLOCK_LABELS[ph.block] ?? ph.block}</span> : null}
            </h2>
            {ph.notes ? <p className="text-sm text-muted-foreground">{ph.notes}</p> : null}
            {(ph.items ?? []).map((i, j) => {
              const ex = i.exercise_id ? refs.exercises.get(i.exercise_id) : undefined;
              const dId = itemDiagramId(i, ex);
              const diagram = dId ? refs.diagrams.get(dId) : undefined;
              const n = firstNumber[k] + j;
              return (
                <Card key={j} className="grid gap-4 p-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="font-semibold"><span className="mr-2 text-primary-text">{n}</span>{ex?.title ?? "Exercice indisponible"}</p>
                      {dose(i) ? <Badge variant="outline">{dose(i)}</Badge> : null}
                    </div>
                    {ex?.category ? <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[ex.category] ?? ex.category}{ex.dimensions ? ` · ${ex.dimensions}` : ""}{ex.players_count ? ` · ${ex.players_count}` : ""}</p> : null}
                    {diagram ? <DiagramImage diagram={diagram} title={`Schéma : ${ex?.title ?? ""}`} /> : null}
                  </div>
                  <div className="flex flex-col gap-2">
                    <Field label="Objectif" value={ex?.objective} />
                    <Field label="Organisation" value={ex?.organisation} />
                    <Field label="Consignes" value={ex?.instructions} />
                    <Field label="Points de coaching" value={ex?.coaching_points} />
                    <Field label="Critères de réussite" value={ex?.success_criteria} />
                    <Field label="Matériel" value={ex?.equipment} />
                    <Field label="Précisions" value={i.notes} />
                  </div>
                </Card>
              );
            })}
          </section>
        ))}
      </div>

      {write ? (
        <div className="mt-6 flex justify-end">
          <Button asChild><Link href={`/entrainement/seances/nouvelle?modele=${t.id}`}>Utiliser ce modèle</Link></Button>
        </div>
      ) : null}
    </>
  );
}
