"use client";

import { useState } from "react";
import { Input } from "@/components/ui/form";
import { SaveIndicator, useAutosave } from "@/components/training/autosave";
import { saveMeasurements } from "@/lib/sportscience/actions";
import { bmi, fmt1, fmtDelta } from "@/lib/sportscience/body";
import { cn } from "@/lib/utils";

type Row = { weight_kg: number | null; height_cm: number | null };
type Field = keyof Row;

/** Pesée du jour : une ligne par joueuse (taille, poids), IMC et évolution calculés, enregistrement automatique. */
export function WeighingGrid({ date, players, initial, previous, heights, editable }: {
  date: string;
  players: { id: string; name: string; shirt: number | null; position: string | null }[];
  /** Pesées déjà saisies ce jour. */
  initial: Record<string, Row>;
  /** Dernière pesée avant ce jour, pour l'évolution. */
  previous: Record<string, { weight_kg: number; measured_on: string }>;
  /** Taille connue (fiche joueuse), proposée par défaut. */
  heights: Record<string, number | null>;
  editable: boolean;
}) {
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(players.map((p) => [p.id, initial[p.id] ?? { weight_kg: null, height_cm: heights[p.id] ?? null }])));
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, string>>({});
  const save = useAutosave<Record<string, Row>>(async (patch) => {
    const r = await saveMeasurements(date, Object.entries(patch).map(([playerId, v]) => ({ playerId, ...v })));
    return r.error ? { ok: false, error: r.error } : { ok: true };
  }, { delay: 800 });

  const set = (id: string, f: Field, text: string) => {
    setRaw((r) => ({ ...r, [`${id}|${f}`]: text }));
    const t = text.trim().replace(",", ".");
    const n = t === "" ? null : Number(t);
    const ok = n == null || (f === "weight_kg" ? n >= 25 && n <= 150 : Number.isInteger(n) && n >= 120 && n <= 210);
    if (!ok || Number.isNaN(n)) {
      setBad((b) => ({ ...b, [id]: f === "weight_kg" ? "Poids : 25 à 150 kg" : "Taille : 120 à 210 cm (entier)" }));
      return;
    }
    const next = { ...rows[id], [f]: n == null ? null : f === "weight_kg" ? Math.round(n * 10) / 10 : n };
    setRows((r) => ({ ...r, [id]: next }));
    if (next.weight_kg != null && next.height_cm == null) { setBad((b) => ({ ...b, [id]: "Indiquez la taille" })); return; }
    setBad((b) => { const c = { ...b }; delete c[id]; return c; });
    // Une taille seule (sans poids) n'est pas une pesée : rien à enregistrer tant que le poids est vide,
    // sauf si une pesée existait ce jour (le poids vidé l'efface).
    if (next.weight_kg == null && !initial[id] && f === "height_cm") return;
    save.queue({ [id]: next });
  };
  const val = (id: string, f: Field) => raw[`${id}|${f}`] ?? (rows[id]?.[f] == null ? "" : String(rows[id][f]).replace(".", ","));
  const filled = players.filter((p) => rows[p.id]?.weight_kg != null).length;

  return (
    <section aria-labelledby="pw-title" className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <h2 id="pw-title" className="font-display text-lg font-bold uppercase">
          Pesée du jour <span className="text-sm font-normal normal-case text-muted-foreground">· {filled}/{players.length} joueuses</span>
        </h2>
        <SaveIndicator state={save.state} />
      </div>
      <div className="overflow-x-auto p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-2 font-medium">Joueuse</th>
              <th scope="col" className="px-1 text-center font-medium">Taille<span className="block font-normal">cm</span></th>
              <th scope="col" className="px-1 text-center font-medium">Poids<span className="block font-normal">kg</span></th>
              <th scope="col" className="px-1 text-right font-medium">IMC</th>
              <th scope="col" className="px-1 text-right font-medium">Évolution<span className="block font-normal">depuis la pesée précédente</span></th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => {
              const r = rows[p.id];
              const prev = previous[p.id];
              const delta = r?.weight_kg != null && prev ? Math.round((r.weight_kg - prev.weight_kg) * 10) / 10 : null;
              return (
                <tr key={p.id} className="border-b last:border-0">
                  <th scope="row" className="whitespace-nowrap py-1.5 pr-2 text-left font-medium">
                    {p.shirt ? `${p.shirt}. ` : ""}{p.name}
                    {p.position ? <span className="ml-1 text-xs font-normal text-muted-foreground">{p.position}</span> : null}
                    {bad[p.id] ? <span role="alert" className="block text-xs font-normal text-danger">{bad[p.id]}</span> : null}
                  </th>
                  <td className="px-1 text-center">
                    <Input inputMode="numeric" aria-label={`${p.name} : taille en cm`} disabled={!editable}
                      className="mx-auto h-9 w-20 text-center tabular-nums" value={val(p.id, "height_cm")} onChange={(e) => set(p.id, "height_cm", e.target.value)} />
                  </td>
                  <td className="px-1 text-center">
                    <Input inputMode="decimal" aria-label={`${p.name} : poids en kg`} disabled={!editable}
                      className="mx-auto h-9 w-20 text-center tabular-nums" value={val(p.id, "weight_kg")} onChange={(e) => set(p.id, "weight_kg", e.target.value)} />
                  </td>
                  <td className="px-1 text-right tabular-nums">{fmt1(bmi(r?.weight_kg, r?.height_cm))}</td>
                  <td className={cn("px-1 text-right tabular-nums", delta != null && delta !== 0 && "font-semibold")}>
                    {fmtDelta(delta)}
                    {prev ? <span className="block text-xs font-normal text-muted-foreground">{fmt1(prev.weight_kg)} kg le {new Date(prev.measured_on + "T12:00:00").toLocaleDateString("fr-FR")}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
