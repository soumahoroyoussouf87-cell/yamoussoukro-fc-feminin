"use server";

/** Rapports bilan : enregistrement du commentaire du staff. Droits par domaine appliqués par la base. */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getScope } from "@/lib/phase2/data";
import { dbError } from "@/lib/phase2/forms";
import { BILAN_DOMAINS, bilanPeriods, canWriteDomain } from "./bilan-domains";

const text = (max: number) => z.string().trim().max(max, `${max} caractères maximum`).transform((v) => (v === "" ? null : v)).nullable();

const schema = z.object({
  domain: z.enum(BILAN_DOMAINS),
  period: z.string().max(60),
  summary: z.preprocess((v) => v ?? "", text(4000)),
  strengths: z.preprocess((v) => v ?? "", text(2000)),
  priorities: z.preprocess((v) => v ?? "", text(2000)),
  status: z.enum(["brouillon", "valide"]),
});

export type ReviewFormState = { error?: string; ok?: string } | undefined;

export async function saveReview(_: ReviewFormState, fd: FormData): Promise<ReviewFormState> {
  const ctx = await requireStaff();
  const s = schema.safeParse({
    domain: fd.get("domain"), period: fd.get("period"), summary: fd.get("summary"), strengths: fd.get("strengths"),
    priorities: fd.get("priorities"), status: fd.get("status") === "valide" ? "valide" : "brouillon",
  });
  if (!s.success) return { error: s.error.issues[0].message };
  if (!canWriteDomain(ctx.permissions, s.data.domain)) return { error: "Vos droits ne permettent pas de rédiger ce bilan." };
  const scope = await getScope(ctx);
  const period = bilanPeriods(scope.club.season, new Date().toISOString().slice(0, 10)).find((p) => p.key === s.data.period);
  if (!period) return { error: "Période inconnue." };
  const supabase = await createClient();
  const { error } = await supabase.from("report_reviews").upsert({
    club_id: ctx.clubId, domain: s.data.domain, period_key: period.key, period_label: period.label, period_from: period.from, period_to: period.to,
    summary: s.data.summary, strengths: s.data.strengths, priorities: s.data.priorities, status: s.data.status,
  }, { onConflict: "club_id,domain,period_key" });
  if (error) return { error: dbError(error, "Enregistrement refusé.") };
  revalidatePath("/rapports/bilans", "layout");
  return { ok: s.data.status === "valide" ? "Bilan validé." : "Brouillon enregistré." };
}
