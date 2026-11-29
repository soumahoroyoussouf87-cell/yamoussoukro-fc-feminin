"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { setMySessionRpe, saveMyWellness } from "@/lib/player/actions";
import { WELLNESS_FIELDS, WELLNESS_HINTS, WELLNESS_LABELS, type WellnessField } from "@/lib/medical/labels";
import { cn } from "@/lib/utils";

const RPE_HINTS = ["Repos", "Très très facile", "Très facile", "Facile", "Modéré", "Un peu dur", "Dur", "Dur +", "Très dur", "Très très dur", "Maximal"];

/** RPE des séances récentes : un clic sur la note de 0 à 10. */
export function SessionRpe({ sessions }: { sessions: { session_id: string; date: string; theme: string; rpe: number | null }[] }) {
  const [values, setValues] = useState<Record<string, number | null>>(() => Object.fromEntries(sessions.map((s) => [s.session_id, s.rpe])));
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  if (!sessions.length) return <p className="text-sm text-muted-foreground">Aucune séance à noter ces trois derniers jours.</p>;
  return (
    <ul className="space-y-4">
      {sessions.map((s) => (
        <li key={s.session_id}>
          <p className="text-sm font-medium">{s.date.split("-").reverse().join("/")} · {s.theme}</p>
          <div role="radiogroup" aria-label={`Effort ressenti : ${s.theme}`} className="mt-1 flex flex-wrap gap-1">
            {RPE_HINTS.map((hint, v) => (
              <button key={v} type="button" role="radio" aria-checked={values[s.session_id] === v} title={hint} disabled={pending}
                className={cn("size-9 rounded-md border text-sm font-semibold tabular-nums", values[s.session_id] === v ? "border-fuchsia bg-fuchsia text-white" : "hover:bg-accent")}
                onClick={() => start(async () => {
                  const r = await setMySessionRpe(s.session_id, v);
                  if (r.error) setMsg((m) => ({ ...m, [s.session_id]: r.error! }));
                  else { setValues((x) => ({ ...x, [s.session_id]: v })); setMsg((m) => ({ ...m, [s.session_id]: `Enregistré : ${v} (${hint.toLowerCase()})` })); }
                })}>{v}</button>
            ))}
          </div>
          {msg[s.session_id] ? <p role="status" className="mt-1 text-xs text-muted-foreground">{msg[s.session_id]}</p> : null}
        </li>
      ))}
    </ul>
  );
}

type Row = Record<WellnessField, number | null>;

/** Questionnaire de récupération du jour (ou de la veille). Tout est facultatif. */
export function MyWellness({ today, yesterday, initial }: { today: string; yesterday: string; initial: Record<string, Row> }) {
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<Record<string, Row>>(initial);
  const [hours, setHours] = useState<string>(() => (initial[today]?.sleep_hours == null ? "" : String(initial[today].sleep_hours).replace(".", ",")));
  const [state, setState] = useState<{ ok?: boolean; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const row = rows[date] ?? { sleep_hours: null, sleep_quality: null, fatigue: null, soreness: null, stress: null, mood: null };
  const set = (f: WellnessField, v: number | null) => { setState(null); setRows((r) => ({ ...r, [date]: { ...row, [f]: v } })); };
  const switchTo = (d: string) => { setDate(d); setState(null); const h = rows[d]?.sleep_hours; setHours(h == null ? "" : String(h).replace(".", ",")); };

  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const h = hours.trim() === "" ? null : Number(hours.replace(",", "."));
      if (h != null && (Number.isNaN(h) || h < 0 || h > 16)) { setState({ error: "Sommeil : nombre d'heures entre 0 et 16." }); return; }
      start(async () => {
        const r = await saveMyWellness(date, { ...row, sleep_hours: h });
        setState(r.error ? { error: r.error } : { ok: true });
      });
    }}>
      <div className="flex gap-1" role="group" aria-label="Jour">
        {[[today, "Aujourd'hui"], [yesterday, "Hier"]].map(([d, l]) => (
          <button key={d} type="button" aria-pressed={date === d} onClick={() => switchTo(d)}
            className={cn("rounded-md border px-3 py-1 text-sm", date === d ? "border-fuchsia bg-fuchsia/15 font-semibold" : "hover:bg-accent")}>{l}</button>
        ))}
      </div>
      <label className="block text-sm">
        <span className="font-medium">{WELLNESS_LABELS.sleep_hours}</span>
        <input inputMode="decimal" aria-label="Heures de sommeil" value={hours} onChange={(e) => { setHours(e.target.value); setState(null); }}
          className="ml-2 h-9 w-20 rounded-md border bg-background px-2 text-center tabular-nums" />
      </label>
      {WELLNESS_FIELDS.filter((f) => f !== "sleep_hours").map((f) => (
        <fieldset key={f}>
          <legend className="text-sm font-medium">{WELLNESS_LABELS[f]} <span className="font-normal text-muted-foreground">({WELLNESS_HINTS[f]})</span></legend>
          <div className="mt-1 flex gap-1">
            {[1, 2, 3, 4, 5].map((v) => (
              <button key={v} type="button" aria-label={`${WELLNESS_LABELS[f]} ${v}`} aria-pressed={row[f] === v}
                onClick={() => set(f, row[f] === v ? null : v)}
                className={cn("size-9 rounded-md border text-sm font-semibold", row[f] === v ? "border-fuchsia bg-fuchsia text-white" : "hover:bg-accent")}>{v}</button>
            ))}
          </div>
        </fieldset>
      ))}
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      {state?.ok ? <p role="status" className="text-sm font-medium text-success">Merci, c&apos;est enregistré.</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
    </form>
  );
}
