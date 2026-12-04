"use client";

import { useActionState } from "react";
import { CheckCircle2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/form";
import { saveReview, type ReviewFormState } from "@/lib/reports/review-actions";

type Initial = { summary: string | null; strengths: string | null; priorities: string | null; status: "brouillon" | "valide" } | null;

/** Commentaire du staff d'un bilan : synthèse, points forts, axes prioritaires ; brouillon ou validé. */
export function ReviewForm({ domain, period, initial }: { domain: string; period: string; initial: Initial }) {
  const [state, action, pending] = useActionState<ReviewFormState, FormData>(saveReview, undefined);
  return (
    <form action={action} className="space-y-3" aria-label="Commentaire du staff">
      <input type="hidden" name="domain" value={domain} />
      <input type="hidden" name="period" value={period} />
      <Field label="Synthèse" htmlFor="r-summary" hint="Ce qu'il faut retenir de la période.">
        <Textarea id="r-summary" name="summary" rows={4} maxLength={4000} defaultValue={initial?.summary ?? ""} />
      </Field>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Points forts" htmlFor="r-strengths">
          <Textarea id="r-strengths" name="strengths" rows={3} maxLength={2000} defaultValue={initial?.strengths ?? ""} />
        </Field>
        <Field label="Axes prioritaires" htmlFor="r-priorities">
          <Textarea id="r-priorities" name="priorities" rows={3} maxLength={2000} defaultValue={initial?.priorities ?? ""} />
        </Field>
      </div>
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      {state?.ok ? <p role="status" className="text-sm font-medium text-success">{state.ok}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="status" value="brouillon" variant="outline" disabled={pending}><Save />Enregistrer le brouillon</Button>
        <Button type="submit" name="status" value="valide" disabled={pending}><CheckCircle2 />Valider le bilan</Button>
      </div>
    </form>
  );
}
