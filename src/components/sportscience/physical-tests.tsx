"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WorkflowBar } from "@/components/phase2/workflow-bar";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { SaveIndicator, useAutosave } from "@/components/training/autosave";
import {
  createPhysicalProtocol, createPhysicalSession, savePhysicalResults, setPhysicalSessionStatus, updatePhysicalProtocol, updatePhysicalSession,
  type PhysicalCreateState, type ProtocolCreateState,
} from "@/lib/sportscience/actions";
import { bestTrial, formatMeasure, physicalIndex, QUALITY_LABELS, UNIT_LABELS, type Better, type Quality } from "@/lib/sportscience/engine";
import { cn } from "@/lib/utils";

const fmt = (n: number | null | undefined) => (n == null ? "—" : String(n).replace(".", ","));
const toNum = (v: string) => {
  const t = v.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

export type PhysicalLite = {
  id: string; name: string; quality: Quality; unit: string; better: Better; trials: number;
  ref_best: number | null; ref_limit: number | null; setup: string; version_no: number;
};

const betterLabel = (b: Better) => (b === "bas" ? "le plus bas est le meilleur" : "le plus haut est le meilleur");

// ----------------------------------------------------------------- Création
export function NewPhysicalForm({ today, protocols, sessions }: { today: string; protocols: PhysicalLite[]; sessions: { id: string; date: string; label: string }[] }) {
  const [state, action, pending] = useActionState<PhysicalCreateState, FormData>(createPhysicalSession, undefined);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [sessionId, setSessionId] = useState("");
  const [date, setDate] = useState(today);
  const fe = state?.fieldErrors ?? {};
  const n = Object.values(picked).filter(Boolean).length;
  const groups = [...new Set(protocols.map((p) => p.quality))];
  return (
    <form action={action} className="max-w-3xl space-y-4 rounded-xl border bg-card p-5">
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Tests réalisés</legend>
        <p className="mb-2 text-xs text-muted-foreground">Cochez les tests prévus. Vous pourrez en ajouter ou en retirer ensuite.</p>
        <div className="space-y-3">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{QUALITY_LABELS[g]}</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {protocols.filter((p) => p.quality === g).map((p) => (
                  <li key={p.id}>
                    <label className={cn("flex cursor-pointer items-start gap-2 rounded-lg border p-2 text-sm focus-within:outline-2 focus-within:outline-ring", picked[p.id] && "border-fuchsia bg-fuchsia/10")}>
                      <input type="checkbox" name="protocol_ids" value={p.id} className="mt-0.5 size-4" checked={!!picked[p.id]} onChange={(e) => setPicked((x) => ({ ...x, [p.id]: e.target.checked }))} />
                      <span><strong>{p.name}</strong><span className="block text-xs text-muted-foreground">{p.trials} essai{p.trials > 1 ? "s" : ""} · en {UNIT_LABELS[p.unit] ?? p.unit}</span></span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        {fe.protocol_ids ? <p className="mt-1 text-xs font-medium text-danger">{fe.protocol_ids}</p> : null}
      </fieldset>
      <Field label="Séance d'entraînement (facultatif)" htmlFor="training_session_id" hint="Lier la séance propose les joueuses présentes.">
        <Select id="training_session_id" name="training_session_id" value={sessionId} onChange={(e) => { setSessionId(e.target.value); const s = sessions.find((x) => x.id === e.target.value); if (s) setDate(s.date); }}>
          <option value="">— Sans lien avec une fiche de séance —</option>
          {sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <Field label="Date" htmlFor="tested_on" error={fe.tested_on}>
          <Input id="tested_on" name="tested_on" type="date" required value={date} max={today} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Titre" htmlFor="title" error={fe.title}>
          <Input id="title" name="title" required maxLength={160} defaultValue={`Tests physiques ${n ? `(${n} test${n > 1 ? "s" : ""})` : ""}`.trim()} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Lieu (facultatif)" htmlFor="location" error={fe.location}>
          <Input id="location" name="location" maxLength={160} placeholder="Terrain principal…" />
        </Field>
        <Field label="Conditions de réalisation" htmlFor="conditions" error={fe.conditions} hint="Surface, météo, chaussures, heure, chronométrage…">
          <Textarea id="conditions" name="conditions" rows={2} maxLength={1000} />
        </Field>
      </div>
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Création…" : "Créer la séance de tests"}</Button>
        <Button asChild variant="ghost"><Link href="/sport-science/tests-physiques">Annuler</Link></Button>
      </div>
    </form>
  );
}

// ----------------------------------------------------------------- Séance
export function PhysicalWorkflow({ id, status, canWrite }: { id: string; status: string; canWrite: boolean }) {
  const router = useRouter();
  return (
    <WorkflowBar status={status} canWrite={canWrite} canValidate={canWrite}
      validateHint="Une séance validée est verrouillée et entre dans le suivi des tests physiques."
      onChange={async (to) => {
        const r = await setPhysicalSessionStatus(id, to);
        if (!r.error) router.refresh();
        return r;
      }} />
  );
}

export function PhysicalSessionMeta({ id, title, date, location, conditions, notes, editable }: {
  id: string; title: string; date: string; location: string | null; conditions: string | null; notes: string | null; editable: boolean;
}) {
  const save = useAutosave<{ title?: string; tested_on?: string; location?: string | null; conditions?: string | null; notes?: string | null }>(async (patch) => {
    const r = await updatePhysicalSession(id, patch);
    return r.error ? { ok: false, error: r.error } : { ok: true };
  });
  if (!editable) {
    return (
      <dl className="space-y-1 text-sm">
        {location ? <div><dt className="inline font-medium">Lieu : </dt><dd className="inline">{location}</dd></div> : null}
        <div><dt className="inline font-medium">Conditions : </dt><dd className="inline">{conditions ?? <span className="text-muted-foreground">non renseignées</span>}</dd></div>
        {notes ? <div><dt className="inline font-medium">Notes : </dt><dd className="inline">{notes}</dd></div> : null}
      </dl>
    );
  }
  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-muted-foreground">Titre
        <Input defaultValue={title} maxLength={160} onChange={(e) => e.target.value.trim().length >= 2 && save.queue({ title: e.target.value })} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs font-medium text-muted-foreground">Date
          <Input type="date" defaultValue={date} onChange={(e) => e.target.value && save.queue({ tested_on: e.target.value })} />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">Lieu
          <Input defaultValue={location ?? ""} maxLength={160} onChange={(e) => save.queue({ location: e.target.value })} />
        </label>
      </div>
      <label className="block text-xs font-medium text-muted-foreground">Conditions de réalisation
        <Textarea rows={2} defaultValue={conditions ?? ""} maxLength={1000} placeholder="Surface, météo, chaussures, heure…" onChange={(e) => save.queue({ conditions: e.target.value })} />
      </label>
      <label className="block text-xs font-medium text-muted-foreground">Notes
        <Textarea rows={2} defaultValue={notes ?? ""} maxLength={2000} onChange={(e) => save.queue({ notes: e.target.value })} />
      </label>
      <SaveIndicator state={save.state} />
    </div>
  );
}

type PlayerLite = { id: string; name: string; shirt: number | null; suggested: boolean };

export function PhysicalSetup({ id, protocols, selectedProtocols, players, selectedPlayers, source }: {
  id: string; protocols: PhysicalLite[]; selectedProtocols: string[]; players: PlayerLite[]; selectedPlayers: string[]; source: string;
}) {
  const router = useRouter();
  const [prot, setProt] = useState(() => new Set(selectedProtocols));
  const [pl, setPl] = useState(() => new Set(selectedPlayers));
  const [showAll, setShowAll] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const list = showAll ? players : players.filter((p) => p.suggested || pl.has(p.id));
  const dirty = [...prot].sort().join() !== [...selectedProtocols].sort().join() || [...pl].sort().join() !== [...selectedPlayers].sort().join();
  const toggle = (set: Set<string>, v: string, on: boolean) => { const n = new Set(set); if (on) n.add(v); else n.delete(v); return n; };

  return (
    <section className="rounded-xl border bg-card p-4" aria-labelledby="setup-title">
      <h2 id="setup-title" className="mb-3 font-display text-lg font-bold uppercase">Tests et joueuses</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Tests ({prot.size})</legend>
          <ul className="grid gap-1.5">
            {protocols.map((p) => (
              <li key={p.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4" checked={prot.has(p.id)} onChange={(e) => setProt((s) => toggle(s, p.id, e.target.checked))} />
                  {p.name} <span className="text-xs text-muted-foreground">· {QUALITY_LABELS[p.quality]}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Joueuses ({pl.size})</legend>
          <p className="mb-2 text-xs text-muted-foreground">{showAll ? "Effectif complet" : source}</p>
          <div className="mb-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPl(new Set([...pl, ...list.map((p) => p.id)]))}>Tout cocher</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setPl(new Set())}>Tout décocher</Button>
            {players.some((p) => !p.suggested) ? <Button type="button" size="sm" variant="ghost" onClick={() => setShowAll((s) => !s)}>{showAll ? "Seulement la sélection proposée" : "Afficher tout l'effectif"}</Button> : null}
          </div>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {list.map((p) => (
              <li key={p.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4" checked={pl.has(p.id)} onChange={(e) => setPl((s) => toggle(s, p.id, e.target.checked))} />
                  <span className="truncate">{p.shirt ? `${p.shirt}. ` : ""}{p.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" disabled={!dirty || pending || prot.size === 0} onClick={() => start(async () => {
          setMsg(null);
          const r = await updatePhysicalSession(id, { protocol_ids: [...prot], player_ids: [...pl] });
          if (r.error) setMsg(r.error);
          else router.refresh();
        })}>{pending ? "Enregistrement…" : "Mettre à jour la grille"}</Button>
        {prot.size === 0 ? <span className="text-xs text-warning">Gardez au moins un test.</span> : null}
        {msg ? <span role="alert" className="text-sm text-danger">{msg}</span> : null}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Retirer une joueuse ou un test masque sa ligne ; les résultats déjà saisis sont conservés.</p>
    </section>
  );
}

type Cell = { trials: (number | null)[]; notes: string | null };

/** Grille de saisie : un test à la fois, une ligne par joueuse, un champ par essai, enregistrement automatique. */
export function PhysicalSheet({ sessionId, protocols, players, initial, editable }: {
  sessionId: string; protocols: PhysicalLite[]; players: { id: string; name: string; shirt: number | null }[];
  initial: Record<string, Cell>; editable: boolean;
}) {
  const [active, setActive] = useState(protocols[0]?.id ?? "");
  const [cells, setCells] = useState<Record<string, Cell>>(initial);
  const [raw, setRaw] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<Record<string, string>>({});
  const save = useAutosave<Record<string, Cell>>(async (patch) => {
    const r = await savePhysicalResults(sessionId, Object.entries(patch).map(([k, c]) => {
      const [protocolId, playerId] = k.split("|");
      return { protocolId, playerId, trials: c.trials, notes: c.notes };
    }));
    return r.error ? { ok: false, error: r.error } : { ok: true };
  }, { delay: 700 });
  const p = protocols.find((x) => x.id === active) ?? protocols[0];
  const done = useMemo(() => Object.fromEntries(protocols.map((pr) => [pr.id, players.filter((pl) => {
    const c = cells[`${pr.id}|${pl.id}`];
    return c && c.trials.some((v) => v != null);
  }).length])), [cells, protocols, players]);
  if (!p) return null;

  const setTrial = (playerId: string, i: number, text: string) => {
    const k = `${p.id}|${playerId}`;
    const fk = `${k}|${i}`;
    setRaw((r) => ({ ...r, [fk]: text }));
    const n = toNum(text);
    if (Number.isNaN(n) || (n != null && n < 0)) { setBad((b) => ({ ...b, [k]: "Nombre invalide" })); return; }
    setBad((b) => { const c = { ...b }; delete c[k]; return c; });
    const prev = cells[k] ?? { trials: [], notes: null };
    const trials = Array.from({ length: p.trials }, (_, j) => (j === i ? n : prev.trials[j] ?? null));
    const next = { ...prev, trials };
    setCells((c) => ({ ...c, [k]: next }));
    save.queue({ [k]: next });
  };
  const setNote = (playerId: string, text: string) => {
    const k = `${p.id}|${playerId}`;
    setRaw((r) => ({ ...r, [`${k}|n`]: text }));
    const prev = cells[k] ?? { trials: [], notes: null };
    const next = { ...prev, notes: text.trim() === "" ? null : text };
    setCells((c) => ({ ...c, [k]: next }));
    save.queue({ [k]: next });
  };
  const val = (playerId: string, i: number) => {
    const fk = `${p.id}|${playerId}|${i}`;
    if (raw[fk] !== undefined) return raw[fk];
    const v = cells[`${p.id}|${playerId}`]?.trials[i];
    return v == null ? "" : String(v).replace(".", ",");
  };
  const unit = p.unit === "nombre" ? "" : ` (${p.unit})`;

  return (
    <section aria-labelledby="sheet-title" className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <h2 id="sheet-title" className="font-display text-lg font-bold uppercase">Saisie des résultats</h2>
        <SaveIndicator state={save.state} />
      </div>
      <div role="tablist" aria-label="Tests" className="flex gap-1 overflow-x-auto border-b px-2 py-2">
        {protocols.map((pr) => (
          <button key={pr.id} type="button" role="tab" aria-selected={pr.id === p.id} onClick={() => setActive(pr.id)}
            className={cn("whitespace-nowrap rounded-md px-3 py-1.5 text-sm", pr.id === p.id ? "bg-fuchsia/15 font-semibold text-foreground" : "text-muted-foreground hover:bg-muted")}>
            {pr.name} <span className="text-xs tabular-nums">{done[pr.id]}/{players.length}</span>
          </button>
        ))}
      </div>
      <div className="p-4">
        <p className="mb-1 text-sm"><strong>{p.name}</strong> · protocole v{p.version_no} · {QUALITY_LABELS[p.quality]} · en {UNIT_LABELS[p.unit] ?? p.unit}, {betterLabel(p.better)}</p>
        <p className="mb-3 text-xs text-muted-foreground">{p.setup}</p>
        {players.length === 0 ? <p className="text-sm text-muted-foreground">Ajoutez des joueuses dans le panneau « Tests et joueuses ».</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-2 font-medium">Joueuse</th>
                  {Array.from({ length: p.trials }, (_, i) => <th key={i} scope="col" className="px-1 font-medium">{p.trials > 1 ? `Essai ${i + 1}` : "Résultat"}{unit}</th>)}
                  <th scope="col" className="px-1 text-center font-medium">{p.trials > 1 ? "Meilleur" : "Retenu"}</th>
                  <th scope="col" className="px-1 text-center font-medium">Indice</th>
                  <th scope="col" className="px-1 font-medium">Observation</th>
                </tr>
              </thead>
              <tbody>
                {players.map((pl) => {
                  const k = `${p.id}|${pl.id}`;
                  const c = cells[k];
                  const best = bestTrial(c?.trials ?? [], p.better);
                  const idx = physicalIndex(best, p.ref_best, p.ref_limit);
                  const label = `${pl.name}, ${p.name}`;
                  return (
                    <tr key={pl.id} className="border-b last:border-0">
                      <th scope="row" className="whitespace-nowrap py-1.5 pr-2 text-left font-medium">{pl.shirt ? `${pl.shirt}. ` : ""}{pl.name}
                        {bad[k] ? <span role="alert" className="block text-xs font-normal text-danger">{bad[k]}</span> : null}
                      </th>
                      {Array.from({ length: p.trials }, (_, i) => (
                        <td key={i} className="px-1"><Input inputMode="decimal" aria-label={`${label} : ${p.trials > 1 ? `essai ${i + 1}` : "résultat"}`} className="h-9 w-20 text-center tabular-nums" disabled={!editable} value={val(pl.id, i)} onChange={(e) => setTrial(pl.id, i, e.target.value)} /></td>
                      ))}
                      <td className="px-1 text-center font-semibold tabular-nums">{formatMeasure(best, p.unit)}</td>
                      <td className="px-1 text-center tabular-nums">{idx == null ? <span className="text-muted-foreground">—</span> : fmt(idx)}</td>
                      <td className="px-1"><Input aria-label={`${label} : observation`} className="h-9 min-w-40" maxLength={500} disabled={!editable}
                        value={raw[`${k}|n`] ?? c?.notes ?? ""} onChange={(e) => setNote(pl.id, e.target.value)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Laissez vide un essai non réalisé. {p.ref_best == null ? "Indice : barème à définir dans « Protocoles » (facultatif) ; les résultats sont enregistrés et comparés sans barème." : `Indice : ${formatMeasure(p.ref_best, p.unit)} = 100, ${formatMeasure(p.ref_limit, p.unit)} = 0.`}
        </p>
      </div>
    </section>
  );
}

// ----------------------------------------------------------------- Protocoles
export function PhysicalProtocolCard({ p, editable, used }: {
  p: PhysicalLite & { objective: string | null; active: boolean; code: string }; editable: boolean; used: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const s = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
  const [form, setForm] = useState({ name: p.name, objective: p.objective ?? "", setup: p.setup, trials: String(p.trials), ref_best: s(p.ref_best), ref_limit: s(p.ref_limit) });
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const changesVersion = form.setup !== p.setup || Number(form.trials) !== p.trials || toNum(form.ref_best) !== p.ref_best || toNum(form.ref_limit) !== p.ref_limit;
  const u = p.unit === "nombre" ? "" : ` ${p.unit}`;

  return (
    <li className={cn("rounded-xl border bg-card p-4", !p.active && "opacity-70")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{p.name} <span className="text-xs font-normal text-muted-foreground">· v{p.version_no}{p.active ? "" : " · désactivé"}</span></h3>
          {p.objective ? <p className="text-xs text-muted-foreground">{p.objective}</p> : null}
        </div>
        <span className="rounded-md bg-muted px-2 py-0.5 text-xs">{QUALITY_LABELS[p.quality]}</span>
      </div>
      <p className="mt-2 text-sm">{p.setup}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {p.trials} essai{p.trials > 1 ? "s" : ""} · en {UNIT_LABELS[p.unit] ?? p.unit}, {betterLabel(p.better)}
        {` · Barème : ${p.ref_best == null ? "non défini" : `${formatMeasure(p.ref_best, p.unit)}${u} = 100, ${formatMeasure(p.ref_limit, p.unit)}${u} = 0`}`}
        {used ? ` · ${used} résultat${used > 1 ? "s" : ""} enregistré${used > 1 ? "s" : ""}` : ""}
      </p>
      {editable ? (
        <div className="mt-3">
          {!open ? <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>Modifier</Button> : (
            <div className="space-y-3 border-t pt-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nom" htmlFor={`n-${p.id}`}><Input id={`n-${p.id}`} value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                <Field label="Objectif" htmlFor={`o-${p.id}`}><Input id={`o-${p.id}`} value={form.objective} maxLength={500} onChange={(e) => setForm({ ...form, objective: e.target.value })} /></Field>
              </div>
              <Field label="Conditions de réalisation" htmlFor={`s-${p.id}`} hint="Distance, matériel, consignes, récupération, mode de chronométrage.">
                <Textarea id={`s-${p.id}`} rows={3} value={form.setup} maxLength={2000} onChange={(e) => setForm({ ...form, setup: e.target.value })} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Essais prévus" htmlFor={`a-${p.id}`}><Input id={`a-${p.id}`} inputMode="numeric" value={form.trials} onChange={(e) => setForm({ ...form, trials: e.target.value })} /></Field>
                <Field label="Valeur = 100 (facultatif)" htmlFor={`b-${p.id}`} hint={`En ${UNIT_LABELS[p.unit] ?? p.unit}`}><Input id={`b-${p.id}`} inputMode="decimal" value={form.ref_best} onChange={(e) => setForm({ ...form, ref_best: e.target.value })} /></Field>
                <Field label="Valeur = 0 (facultatif)" htmlFor={`l-${p.id}`} hint={`En ${UNIT_LABELS[p.unit] ?? p.unit}`}><Input id={`l-${p.id}`} inputMode="decimal" value={form.ref_limit} onChange={(e) => setForm({ ...form, ref_limit: e.target.value })} /></Field>
              </div>
              {changesVersion ? <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">Ces changements créent la version {p.version_no + 1} du protocole. Les résultats déjà validés gardent la version {p.version_no} et ne sont comparés qu&apos;entre eux.</p> : null}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" disabled={pending} onClick={() => start(async () => {
                  setMsg(null);
                  const trials = toNum(form.trials);
                  const best = toNum(form.ref_best);
                  const limit = toNum(form.ref_limit);
                  if (trials == null || Number.isNaN(trials) || Number.isNaN(best) || Number.isNaN(limit)) { setMsg("Valeurs numériques invalides."); return; }
                  const r = await updatePhysicalProtocol(p.id, { name: form.name, objective: form.objective, setup: form.setup, trials, ref_best: best, ref_limit: limit });
                  if (r.error) setMsg(r.error);
                  else { setOpen(false); router.refresh(); }
                })}>{pending ? "Enregistrement…" : "Enregistrer"}</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
                <span className="flex-1" />
                <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => {
                  const r = await updatePhysicalProtocol(p.id, { active: !p.active });
                  if (r.error) setMsg(r.error); else router.refresh();
                })}>{p.active ? "Désactiver" : "Réactiver"}</Button>
              </div>
              {msg ? <p role="alert" className="text-sm text-danger">{msg}</p> : null}
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function NewProtocolForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ProtocolCreateState, FormData>(async (prev, form) => {
    const r = await createPhysicalProtocol(prev, form);
    if (r?.ok) { setOpen(false); router.refresh(); }
    return r;
  }, undefined);
  const fe = state?.fieldErrors ?? {};
  if (!open) return <Button type="button" variant="outline" onClick={() => setOpen(true)}>Ajouter un protocole</Button>;
  return (
    <form action={action} className="mb-5 space-y-3 rounded-xl border bg-card p-4">
      <h2 className="font-display text-lg font-bold uppercase">Nouveau protocole</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nom" htmlFor="np-name" error={fe.name}><Input id="np-name" name="name" required maxLength={120} placeholder="Sprint 20 m…" /></Field>
        <Field label="Qualité athlétique" htmlFor="np-quality" error={fe.quality}>
          <Select id="np-quality" name="quality" defaultValue="vitesse">
            {Object.entries(QUALITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Unité" htmlFor="np-unit" error={fe.unit}>
          <Select id="np-unit" name="unit" defaultValue="s">
            {Object.entries(UNIT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Meilleur résultat" htmlFor="np-better" error={fe.better}>
          <Select id="np-better" name="better" defaultValue="bas">
            <option value="bas">Le plus bas (temps)</option>
            <option value="haut">Le plus haut (distance, hauteur)</option>
          </Select>
        </Field>
        <Field label="Essais" htmlFor="np-trials" error={fe.trials}><Input id="np-trials" name="trials" inputMode="numeric" defaultValue="3" /></Field>
      </div>
      <Field label="Conditions de réalisation" htmlFor="np-setup" error={fe.setup}><Textarea id="np-setup" name="setup" rows={3} maxLength={2000} required /></Field>
      <Field label="Objectif (facultatif)" htmlFor="np-objective" error={fe.objective}><Input id="np-objective" name="objective" maxLength={500} /></Field>
      <p className="text-xs text-muted-foreground">L&apos;unité et le sens ne pourront plus être modifiés : ils garantissent la comparaison des résultats dans le temps.</p>
      {state?.error ? <p role="alert" className="text-sm font-medium text-danger">{state.error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Création…" : "Créer le protocole"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
      </div>
    </form>
  );
}
