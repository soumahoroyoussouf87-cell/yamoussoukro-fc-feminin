"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { addInjuryStep, saveInjury, type InjuryState } from "@/lib/medical/actions";
import { CONTEXT_LABELS, MECHANISM_LABELS, PHASE_AVAILABILITY, PHASE_LABELS, SIDE_LABELS, ZONE_LABELS, type Injury, type Phase } from "@/lib/medical/labels";

const opts = (o: Record<string, string>) => Object.entries(o).map(([v, l]) => <option key={v} value={v}>{l}</option>);

/** Déclaration ou modification d'une blessure : aucun diagnostic, seulement des faits observés. */
export function InjuryForm({ today, players, injury }: {
  today: string;
  players: { id: string; name: string; shirt: number | null }[];
  injury?: Injury;
}) {
  const [state, action, pending] = useActionState<InjuryState, FormData>(saveInjury, undefined);
  return (
    <form action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-display text-lg font-bold uppercase">{injury ? "Modifier la blessure" : "Déclarer une blessure"}</h2>
      <p className="text-xs text-muted-foreground">Pas de diagnostic ici : seulement la zone, le contexte et le suivi. Le reste du staff voit uniquement « indisponible » ou « restreinte ».</p>
      {injury ? <input type="hidden" name="id" value={injury.id} /> : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_170px]">
        <Field label="Joueuse" htmlFor="i-player">
          <Select id="i-player" name="player_id" required defaultValue={injury?.player_id ?? ""} disabled={!!injury}>
            <option value="" disabled>Choisir…</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.shirt ? `${p.shirt}. ` : ""}{p.name}</option>)}
          </Select>
          {injury ? <input type="hidden" name="player_id" value={injury.player_id} /> : null}
        </Field>
        <Field label="Date" htmlFor="i-date"><Input id="i-date" name="occurred_on" type="date" required max={today} defaultValue={injury?.occurred_on ?? today} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Zone" htmlFor="i-zone"><Select id="i-zone" name="body_zone" required defaultValue={injury?.body_zone ?? ""}><option value="" disabled>Choisir…</option>{opts(ZONE_LABELS)}</Select></Field>
        <Field label="Côté" htmlFor="i-side"><Select id="i-side" name="side" defaultValue={injury?.side ?? "sans_objet"}>{opts(SIDE_LABELS)}</Select></Field>
        <Field label="Contexte" htmlFor="i-context"><Select id="i-context" name="context" defaultValue={injury?.context ?? "entrainement"}>{opts(CONTEXT_LABELS)}</Select></Field>
        <Field label="Mécanisme" htmlFor="i-mech"><Select id="i-mech" name="mechanism" defaultValue={injury?.mechanism ?? "inconnu"}>{opts(MECHANISM_LABELS)}</Select></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
        <Field label="Retour prévu (facultatif)" htmlFor="i-return"><Input id="i-return" name="expected_return_on" type="date" defaultValue={injury?.expected_return_on ?? ""} /></Field>
        <Field label="Observations de soins (facultatif, sans diagnostic)" htmlFor="i-notes"><Textarea id="i-notes" name="care_notes" rows={2} maxLength={1000} defaultValue={injury?.care_notes ?? ""} /></Field>
      </div>
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : injury ? "Enregistrer les modifications" : "Déclarer la blessure"}</Button>
    </form>
  );
}

/** Nouvelle étape du retour au jeu (met à jour la disponibilité vue par le staff). */
export function StepForm({ injuryId, today, minDate, current }: { injuryId: string; today: string; minDate: string; current: Phase }) {
  const [key, setKey] = useState(0);
  const [phase, setPhase] = useState<Phase>(current === "reprise_complete" ? "reprise_complete" : nextPhase(current));
  const [state, action, pending] = useActionState<InjuryState, FormData>(async (prev, form) => {
    const r = await addInjuryStep(injuryId, prev, form);
    if (!r?.error) setKey((k) => k + 1);
    return r;
  }, undefined);
  return (
    <form key={key} action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-display text-lg font-bold uppercase">Nouvelle étape</h2>
      <div className="grid gap-3 sm:grid-cols-[170px_1fr]">
        <Field label="Date" htmlFor="s-date"><Input id="s-date" name="step_on" type="date" required min={minDate} max={today} defaultValue={today} /></Field>
        <Field label="Étape" htmlFor="s-phase">
          <Select id="s-phase" name="phase" value={phase} onChange={(e) => setPhase(e.target.value as Phase)}>{opts(PHASE_LABELS)}</Select>
        </Field>
      </div>
      <p className="text-xs text-muted-foreground">Disponibilité affichée au staff : <strong>{PHASE_AVAILABILITY[phase]}</strong>.</p>
      <Field label="Note (facultatif, sans diagnostic)" htmlFor="s-note"><Input id="s-note" name="note" maxLength={500} /></Field>
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Ajouter l'étape"}</Button>
    </form>
  );
}

function nextPhase(p: Phase): Phase {
  const order = Object.keys(PHASE_LABELS) as Phase[];
  return order[Math.min(order.indexOf(p) + 1, order.length - 1)];
}
