"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/form";
import { SaveIndicator, useAutosave } from "@/components/training/autosave";
import { createExtraActivity, saveMatchRpe, type ExtraState } from "@/lib/sportscience/actions";

type Row = { minutes: number | null; rpe: number | null };
const toInt = (v: string) => {
  const t = v.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isInteger(n) ? n : NaN;
};

/** Grille RPE d'un match : minutes reprises de la composition officielle, RPE 0-10, sRPE calculé. */
export function MatchRpeGrid({ matchId, players, initial, editable }: {
  matchId: string;
  players: { id: string; name: string; shirt: number | null; played: number | null }[];
  initial: Record<string, Row>;
  editable: boolean;
}) {
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(players.map((p) => [p.id, initial[p.id] ?? { minutes: p.played, rpe: null }])));
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, string>>({});
  const save = useAutosave<Record<string, Row>>(async (patch) => {
    const r = await saveMatchRpe(matchId, Object.entries(patch).map(([playerId, v]) => ({ playerId, ...v })));
    return r.error ? { ok: false, error: r.error } : { ok: true };
  }, { delay: 700 });

  const set = (id: string, field: keyof Row, text: string) => {
    setRaw((r) => ({ ...r, [`${id}|${field}`]: text }));
    const n = toInt(text);
    const max = field === "rpe" ? 10 : 300;
    if (Number.isNaN(n) || (n != null && (n < (field === "rpe" ? 0 : 1) || n > max))) {
      setBad((b) => ({ ...b, [id]: field === "rpe" ? "RPE : entier de 0 à 10" : "Minutes : entier de 1 à 300" }));
      return;
    }
    setBad((b) => { const c = { ...b }; delete c[id]; return c; });
    const next = { ...rows[id], [field]: n };
    setRows((r) => ({ ...r, [id]: next }));
    if (next.rpe == null || next.minutes != null) save.queue({ [id]: next });
  };
  const val = (id: string, field: keyof Row) => raw[`${id}|${field}`] ?? (rows[id]?.[field] == null ? "" : String(rows[id][field]));

  return (
    <section aria-labelledby="rpe-title" className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <h2 id="rpe-title" className="font-display text-lg font-bold uppercase">RPE des joueuses</h2>
        <SaveIndicator state={save.state} />
      </div>
      <div className="overflow-x-auto p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-2 font-medium">Joueuse</th>
              <th scope="col" className="px-1 font-medium">Minutes</th>
              <th scope="col" className="px-1 font-medium">RPE (0-10)</th>
              <th scope="col" className="px-1 text-right font-medium">sRPE</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => {
              const r = rows[p.id];
              const srpe = r?.minutes != null && r?.rpe != null ? r.minutes * r.rpe : null;
              return (
                <tr key={p.id} className="border-b last:border-0">
                  <th scope="row" className="whitespace-nowrap py-1.5 pr-2 text-left font-medium">
                    {p.shirt ? `${p.shirt}. ` : ""}{p.name}
                    {p.played != null ? <span className="block text-xs font-normal text-muted-foreground">{p.played} min jouées (composition officielle)</span> : null}
                    {bad[p.id] ? <span role="alert" className="block text-xs font-normal text-danger">{bad[p.id]}</span> : null}
                  </th>
                  <td className="px-1"><Input inputMode="numeric" aria-label={`${p.name} : minutes`} className="h-9 w-20 text-center tabular-nums" disabled={!editable} value={val(p.id, "minutes")} onChange={(e) => set(p.id, "minutes", e.target.value)} /></td>
                  <td className="px-1"><Input inputMode="numeric" aria-label={`${p.name} : RPE`} className="h-9 w-20 text-center tabular-nums" disabled={!editable} value={val(p.id, "rpe")} onChange={(e) => set(p.id, "rpe", e.target.value)} /></td>
                  <td className="px-1 text-right font-semibold tabular-nums">{srpe == null ? <span className="text-muted-foreground">—</span> : srpe.toLocaleString("fr-FR")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-muted-foreground">Demandez le RPE à chaque joueuse 15 à 30 minutes après le match (« Comment as-tu trouvé l&apos;effort ? », de 0 = repos à 10 = maximal). Effacer le RPE retire la ligne.</p>
      </div>
    </section>
  );
}

/** Séance complémentaire ou autre activité : même durée et même RPE pour les joueuses cochées. */
export function ExtraActivityForm({ today, players }: { today: string; players: { id: string; name: string; shirt: number | null }[] }) {
  const router = useRouter();
  const [key, setKey] = useState(0);
  const [state, action, pending] = useActionState<ExtraState, FormData>(async (prev, form) => {
    const r = await createExtraActivity(prev, form);
    if (r?.ok) { setKey((k) => k + 1); router.refresh(); }
    return r;
  }, undefined);
  const fe = state?.fieldErrors ?? {};
  return (
    <form key={key} action={action} className="space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-display text-lg font-bold uppercase">Séance complémentaire</h2>
      <p className="text-xs text-muted-foreground">Musculation, réathlétisation sportive, footing individuel… Une ligne est créée pour chaque joueuse cochée.</p>
      <div className="grid gap-3 sm:grid-cols-[160px_1fr_180px]">
        <Field label="Date" htmlFor="x-date" error={fe.activity_on}><Input id="x-date" name="activity_on" type="date" required defaultValue={today} max={today} /></Field>
        <Field label="Intitulé" htmlFor="x-label" error={fe.label}><Input id="x-label" name="label" required maxLength={160} placeholder="Renforcement musculaire…" /></Field>
        <Field label="Type" htmlFor="x-source" error={fe.source}>
          <Select id="x-source" name="source" defaultValue="complementaire">
            <option value="complementaire">Séance complémentaire</option>
            <option value="autre">Autre activité</option>
          </Select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Durée (minutes)" htmlFor="x-min" error={fe.minutes}><Input id="x-min" name="minutes" inputMode="numeric" required /></Field>
        <Field label="RPE (0-10)" htmlFor="x-rpe" error={fe.rpe}><Input id="x-rpe" name="rpe" inputMode="numeric" required /></Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Joueuses</legend>
        <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
          {players.map((p) => (
            <li key={p.id}><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="player_ids" value={p.id} className="size-4" />{p.shirt ? `${p.shirt}. ` : ""}{p.name}</label></li>
          ))}
        </ul>
        {fe.player_ids ? <p className="mt-1 text-xs font-medium text-danger">{fe.player_ids}</p> : null}
      </fieldset>
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      {state?.ok ? <p role="status" className="text-sm font-medium text-success">Charge enregistrée pour {state.ok} joueuse{state.ok > 1 ? "s" : ""}.</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer la séance"}</Button>
    </form>
  );
}
