"use client";

import { useState } from "react";
import { Input } from "@/components/ui/form";
import { SaveIndicator, useAutosave } from "@/components/training/autosave";
import { saveWellness } from "@/lib/medical/actions";
import { WELLNESS_FIELDS, WELLNESS_HINTS, WELLNESS_LABELS, wellnessFlag, type WellnessField } from "@/lib/medical/labels";
import { cn } from "@/lib/utils";

type Row = Record<WellnessField, number | null>;
const EMPTY: Row = { sleep_hours: null, sleep_quality: null, fatigue: null, soreness: null, stress: null, mood: null };

/** Questionnaire de récupération du jour : une ligne par joueuse, enregistrement automatique. Tout est facultatif. */
export function WellnessGrid({ date, players, initial, editable }: {
  date: string;
  players: { id: string; name: string; shirt: number | null }[];
  initial: Record<string, Row>;
  editable: boolean;
}) {
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(players.map((p) => [p.id, initial[p.id] ?? EMPTY])));
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, string>>({});
  const save = useAutosave<Record<string, Row>>(async (patch) => {
    const r = await saveWellness(date, Object.entries(patch).map(([playerId, v]) => ({ playerId, ...v })));
    return r.error ? { ok: false, error: r.error } : { ok: true };
  }, { delay: 700 });

  const set = (id: string, f: WellnessField, text: string) => {
    setRaw((r) => ({ ...r, [`${id}|${f}`]: text }));
    const t = text.trim().replace(",", ".");
    const n = t === "" ? null : Number(t);
    const ok = n == null || (f === "sleep_hours" ? n >= 0 && n <= 16 : Number.isInteger(n) && n >= 1 && n <= 5);
    if (!ok || Number.isNaN(n)) { setBad((b) => ({ ...b, [id]: f === "sleep_hours" ? "Sommeil : 0 à 16 h" : `${WELLNESS_LABELS[f]} : entier de 1 à 5` })); return; }
    setBad((b) => { const c = { ...b }; delete c[id]; return c; });
    const next = { ...rows[id], [f]: n };
    setRows((r) => ({ ...r, [id]: next }));
    save.queue({ [id]: next });
  };
  const val = (id: string, f: WellnessField) => raw[`${id}|${f}`] ?? (rows[id]?.[f] == null ? "" : String(rows[id][f]).replace(".", ","));

  return (
    <section aria-labelledby="w-title" className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <h2 id="w-title" className="font-display text-lg font-bold uppercase">Réponses du jour</h2>
        <SaveIndicator state={save.state} />
      </div>
      <div className="overflow-x-auto p-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-2 font-medium">Joueuse</th>
              {WELLNESS_FIELDS.map((f) => <th key={f} scope="col" className="px-1 text-center font-medium">{WELLNESS_LABELS[f]}<span className="block font-normal">{WELLNESS_HINTS[f]}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id} className="border-b last:border-0">
                <th scope="row" className="whitespace-nowrap py-1.5 pr-2 text-left font-medium">
                  {p.shirt ? `${p.shirt}. ` : ""}{p.name}
                  {bad[p.id] ? <span role="alert" className="block text-xs font-normal text-danger">{bad[p.id]}</span> : null}
                </th>
                {WELLNESS_FIELDS.map((f) => (
                  <td key={f} className="px-1 text-center">
                    <Input inputMode="decimal" aria-label={`${p.name} : ${WELLNESS_LABELS[f]}`} disabled={!editable}
                      className={cn("mx-auto h-9 w-16 text-center tabular-nums", wellnessFlag(f, rows[p.id]?.[f]) && "border-warning text-warning")}
                      value={val(p.id, f)} onChange={(e) => set(p.id, f, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
