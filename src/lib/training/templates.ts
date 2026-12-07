import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AccessContext } from "@/lib/auth";
import { parseDiagram, type Diagram } from "./diagram";

/** Contenu d'un modèle tel qu'enregistré par saveAsTemplate (actions.ts). */
export type TemplatePayload = {
  session?: {
    starts_at?: string | null; ends_at?: string | null; location?: string | null; theme?: string | null; sub_theme?: string | null;
    main_objective?: string | null; secondary_objectives?: string | null; specific_objectives?: string[] | null; audience?: string | null;
    intensity?: string | null; planned_rpe?: number | null; game_system?: string | null; notes?: string | null;
  };
  phases?: {
    title: string; block: string | null; duration_min: number | null; notes: string | null;
    items?: { exercise_id?: string | null; block?: string | null; duration_min?: number | null; series?: number | null; recovery_sec?: number | null; pause_after_min?: number | null; repetitions?: string | null; recovery?: string | null; notes?: string | null; diagram_id?: string | null }[];
  }[];
  equipment?: { item: string; quantity: number }[];
};

export type PreviewExercise = {
  id: string; title: string; category: string | null; objective: string | null; organisation: string | null; instructions: string | null;
  coaching_points: string | null; success_criteria: string | null; players_count: string | null; dimensions: string | null; equipment: string | null; diagram_id: string | null;
};

const EX_COLS = "id, title, category, objective, organisation, instructions, coaching_points, success_criteria, players_count, dimensions, equipment, diagram_id";

/** Schéma retenu pour un élément de séance : celui de la séance, sinon celui de l'exercice. */
export const itemDiagramId = (item: { diagram_id?: string | null }, ex?: { diagram_id: string | null }) => item.diagram_id ?? ex?.diagram_id ?? null;

/** Exercices et schémas cités par un ou plusieurs modèles (lecture soumise à la RLS). */
export async function loadTemplateRefs(ctx: AccessContext, payloads: TemplatePayload[]) {
  const supabase = await createClient();
  const exIds = new Set<string>();
  for (const p of payloads) for (const ph of p.phases ?? []) for (const i of ph.items ?? []) if (i.exercise_id) exIds.add(i.exercise_id);
  const { data: exRows } = exIds.size
    ? await supabase.from("exercises").select(EX_COLS).eq("club_id", ctx.clubId).in("id", [...exIds])
    : { data: [] as PreviewExercise[] };
  const exercises = new Map((exRows ?? []).map((e) => [e.id, e as PreviewExercise]));

  const diagIds = new Set<string>();
  for (const p of payloads)
    for (const ph of p.phases ?? [])
      for (const i of ph.items ?? []) {
        const d = itemDiagramId(i, i.exercise_id ? exercises.get(i.exercise_id) : undefined);
        if (d) diagIds.add(d);
      }
  const { data: dRows } = diagIds.size
    ? await supabase.from("tactical_diagrams").select("id, title, data").eq("club_id", ctx.clubId).in("id", [...diagIds])
    : { data: [] as { id: string; title: string; data: unknown }[] };
  const diagrams = new Map<string, Diagram>();
  for (const d of dRows ?? []) {
    const parsed = parseDiagram(d.data);
    if (parsed) diagrams.set(d.id, parsed);
  }
  return { exercises, diagrams };
}

/** Premier schéma disponible d'un modèle (vignette de la carte). */
export function firstDiagram(p: TemplatePayload, refs: Awaited<ReturnType<typeof loadTemplateRefs>>): Diagram | null {
  for (const ph of p.phases ?? []) {
    for (const i of ph.items ?? []) {
      const id = itemDiagramId(i, i.exercise_id ? refs.exercises.get(i.exercise_id) : undefined);
      const d = id ? refs.diagrams.get(id) : undefined;
      if (d) return d;
    }
  }
  return null;
}
