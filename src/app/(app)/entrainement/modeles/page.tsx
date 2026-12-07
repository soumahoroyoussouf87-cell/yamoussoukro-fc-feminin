import Link from "next/link";
import { Eye, LayoutTemplate } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { TemplateDelete } from "@/components/training/template-delete";
import { DiagramImage } from "@/components/training/diagram-image";
import { firstDiagram, loadTemplateRefs, type TemplatePayload } from "@/lib/training/templates";

export const metadata = { title: "Modèles de séance" };


export default async function TemplatesPage() {
  const ctx = await requirePermission("planning.read");
  const write = can(ctx, "planning.write");
  const supabase = await createClient();
  const { data } = await supabase.from("session_templates").select("id, name, description, payload, created_at").eq("club_id", ctx.clubId).order("name");
  const refs = await loadTemplateRefs(ctx, (data ?? []).map((t) => t.payload as TemplatePayload));
  return (
    <>
      <PageHeader eyebrow="Entraînement" title="Modèles de séance" description="Un modèle reprend les informations, les phases, les exercices, les schémas et le matériel d'une séance. Crée-le depuis l'étape 8 d'une fiche." />
      {(data ?? []).length === 0 ? <Card className="p-4"><EmptyState icon={LayoutTemplate} title="Aucun modèle" description="Ouvre une fiche de séance, étape 8, puis « Enregistrer comme modèle »." /></Card> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {(data ?? []).map((t) => {
            const p = t.payload as TemplatePayload;
            const thumb = firstDiagram(p, refs);
            const exercises = (p.phases ?? []).reduce((a, ph) => a + (ph.items?.length ?? 0), 0);
            return (
              <Card key={t.id} className="flex flex-col gap-2 p-4">
                <Link href={`/entrainement/modeles/${t.id}`} className="block" aria-label={`Aperçu du modèle ${t.name}`}>
                  {thumb ? <DiagramImage diagram={thumb} title={`Schéma du modèle ${t.name}`} className="aspect-[16/10] [&>svg]:h-full" /> : (
                    <div className="flex aspect-[16/10] items-center justify-center rounded-md border border-dashed border-border text-muted-foreground"><LayoutTemplate className="size-8" aria-hidden /></div>
                  )}
                </Link>
                <p className="font-display text-lg font-bold uppercase"><Link href={`/entrainement/modeles/${t.id}`} className="hover:underline">{t.name}</Link></p>
                {t.description ? <p className="text-sm text-muted-foreground">{t.description}</p> : null}
                <p className="text-xs">{(p.phases ?? []).length} phase(s) · {exercises} exercice(s) · {(p.equipment ?? []).length} matériel(s){p.session?.theme ? ` · ${p.session.theme}` : ""}</p>
                {(p.phases ?? []).length ? <p className="text-xs text-muted-foreground">{(p.phases ?? []).map((ph) => ph.title).join(" → ")}</p> : null}
                <p className="text-[11px] text-muted-foreground">Créé le {formatDateTime(t.created_at)}</p>
                <div className="mt-auto flex flex-wrap gap-2 pt-2">
                  <Button asChild size="sm" variant={write ? "outline" : "default"}><Link href={`/entrainement/modeles/${t.id}`}><Eye aria-hidden />Aperçu</Link></Button>
                  {write ? (
                    <>
                      <Button asChild size="sm"><Link href={`/entrainement/seances/nouvelle?modele=${t.id}`}>Utiliser</Link></Button>
                      <TemplateDelete id={t.id} />
                    </>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
