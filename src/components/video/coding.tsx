"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Keyboard, Plus, Trash2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Select } from "@/components/ui/form";
import { codeClip, createCodeButton, deleteCodeButton, seedCodeButtons, updateCodeButton } from "@/lib/video/coding-actions";
import type { CodeButton } from "@/lib/video/data";
import { parseTime } from "@/lib/video/youtube";
import { QUALIFICATIONS, QUALIFICATION_META, type Qualification } from "./labels";

type Opt = { value: string; label: string };

// ----------------------------------------------------------------- Panneau de codification (poste vidéo)
export function CodingPanel({ videoId, buttons, players, apiOk, currentTime }: {
  videoId: string; buttons: CodeButton[]; players: Opt[]; apiOk: boolean | null; currentTime: () => number | null;
}) {
  const [manual, setManual] = useState("");
  const [player, setPlayer] = useState("");
  const [log, setLog] = useState<{ ok: boolean; text: string }[]>([]);
  const [pending, start] = useTransition();
  const state = useRef({ apiOk, manual, player, currentTime });
  useEffect(() => { state.current = { apiOk, manual, player, currentTime }; });

  const code = (b: CodeButton) => {
    const st = state.current;
    const t = st.apiOk ? st.currentTime() : parseTime(st.manual);
    if (t == null) { setLog((l) => [{ ok: false, text: "Indique le temps de l'action (ex. 12:30)." }, ...l].slice(0, 5)); return; }
    start(async () => {
      const r = await codeClip(videoId, b.id, t, st.player || null);
      setLog((l) => [{ ok: !r.error, text: r.error ?? r.message ?? "" }, ...l].slice(0, 5));
    });
  };
  const codeRef = useRef(code);
  useEffect(() => { codeRef.current = code; });

  // Touches des boutons (hors champs de saisie, sans modificateur).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      const b = buttons.find((x) => x.hotkey && x.hotkey === e.key.toLowerCase());
      if (b) { e.preventDefault(); codeRef.current(b); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [buttons]);

  return (
    <section aria-label="Codification" className="rounded-xl border bg-card p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase">Codification</h2>
        <Link href="/video/codification" className="text-xs font-medium text-primary hover:underline">Gérer les boutons</Link>
      </div>
      {!buttons.length ? (
        <p className="text-sm text-muted-foreground">Aucun bouton. <Link href="/video/codification" className="font-medium text-primary hover:underline">Crée tes boutons de codification</Link> pour découper en un clic pendant la lecture.</p>
      ) : (
        <>
          <div className="mb-2 flex flex-wrap items-end gap-2">
            {apiOk ? null : (
              <Field label="Temps de l'action" htmlFor="code-time" className="w-36">
                <Input id="code-time" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="12:30" />
              </Field>
            )}
            <Field label="Joueuse (facultatif)" htmlFor="code-player" className="min-w-0 flex-1 basis-40">
              <Select id="code-player" value={player} onChange={(e) => setPlayer(e.target.value)}>
                <option value="">— Collectif —</option>
                {players.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {buttons.map((b) => (
              <button key={b.id} type="button" disabled={pending} onClick={() => code(b)}
                className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-60"
                style={{ borderLeft: `4px solid ${QUALIFICATION_META[b.qualification].color}` }}
                aria-label={`Coder ${b.label}${b.hotkey ? ` (touche ${b.hotkey.toUpperCase()})` : ""}`}>
                {b.label}
                {b.hotkey ? <kbd className="rounded border bg-muted px-1.5 text-[11px] font-semibold uppercase">{b.hotkey}</kbd> : null}
              </button>
            ))}
          </div>
          <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground"><Keyboard className="size-3.5" />
            {apiOk ? "Pendant la lecture, appuie sur la touche d'un bouton : la séquence est créée autour du temps du lecteur." : "Saisis le temps de l'action puis clique sur un bouton (ou sa touche)."}
          </p>
          {log.length ? (
            <ul className="mt-2 flex flex-col gap-0.5" role="status">
              {log.map((l, i) => <li key={`${i}-${l.text}`} className={l.ok ? "text-xs text-success" : "text-xs text-danger"}>{l.text}</li>)}
            </ul>
          ) : null}
        </>
      )}
    </section>
  );
}

// ----------------------------------------------------------------- Gestion des boutons
type Draft = { label: string; hotkey: string; qualification: Qualification; moment: string; sector_code: string; pre_s: string; post_s: string };
const EMPTY: Draft = { label: "", hotkey: "", qualification: "neutre", moment: "", sector_code: "", pre_s: "5", post_s: "10" };

export function CodeButtonsManager({ buttons, moments, sectors, editable }: { buttons: CodeButton[]; moments: Opt[]; sectors: Opt[]; editable: boolean }) {
  const [d, setD] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value });
  const momentLabel = Object.fromEntries(moments.map((m) => [m.value, m.label]));
  const sectorLabel = Object.fromEntries(sectors.map((m) => [m.value, m.label]));

  const add = () => start(async () => {
    setError(null); setOk(null);
    const r = await createCodeButton({ ...d, pre_s: Number(d.pre_s), post_s: Number(d.post_s) });
    if (r.error) { setError(r.error); return; }
    setOk(`Bouton « ${d.label.trim()} » ajouté.`); setD(EMPTY);
  });

  return (
    <div className="flex flex-col gap-4">
      {!buttons.length && editable ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-4">
          <p className="text-sm text-muted-foreground">Pas encore de bouton. Installe le jeu de départ (9 actions courantes, modifiables) ou crée les tiens ci-dessous.</p>
          <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await seedCodeButtons(); setError(r.error ?? null); })}><Wand2 />Installer le jeu de départ</Button>
        </div>
      ) : null}

      {buttons.length ? (
        <ul className="divide-y rounded-xl border bg-card" aria-label="Boutons de codification">
          {buttons.map((b) => <ButtonRow key={b.id} b={b} editable={editable} momentLabel={momentLabel} sectorLabel={sectorLabel} />)}
        </ul>
      ) : null}

      {editable ? (
        <section aria-label="Nouveau bouton" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
          <h2 className="font-display text-lg font-bold uppercase sm:col-span-2 lg:col-span-4">Nouveau bouton</h2>
          <Field label="Action" htmlFor="b-label"><Input id="b-label" value={d.label} maxLength={40} onChange={set("label")} placeholder="Ex. Centre réussi" /></Field>
          <Field label="Touche du clavier" htmlFor="b-key" hint="Une lettre ou un chiffre (sauf I et O)"><Input id="b-key" value={d.hotkey} maxLength={1} onChange={set("hotkey")} /></Field>
          <Field label="Qualification" htmlFor="b-qual">
            <Select id="b-qual" value={d.qualification} onChange={set("qualification")}>
              {QUALIFICATIONS.map((q) => <option key={q} value={q}>{QUALIFICATION_META[q].label}</option>)}
            </Select>
          </Field>
          <Field label="Moment du jeu" htmlFor="b-moment">
            <Select id="b-moment" value={d.moment} onChange={set("moment")}>
              <option value="">—</option>
              {moments.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="Secteur (facultatif)" htmlFor="b-sector" hint="Rend la séquence sectorielle">
            <Select id="b-sector" value={d.sector_code} onChange={set("sector_code")}>
              <option value="">—</option>
              {sectors.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </Select>
          </Field>
          <Field label="Secondes avant" htmlFor="b-pre"><Input id="b-pre" type="number" min={0} max={60} value={d.pre_s} onChange={set("pre_s")} /></Field>
          <Field label="Secondes après" htmlFor="b-post"><Input id="b-post" type="number" min={1} max={120} value={d.post_s} onChange={set("post_s")} /></Field>
          <div className="flex flex-wrap items-end gap-2">
            <Button type="button" disabled={pending || d.label.trim().length < 2} onClick={add}><Plus />Ajouter le bouton</Button>
          </div>
          {error ? <p role="alert" className="text-sm text-danger sm:col-span-2 lg:col-span-4">{error}</p> : null}
          {ok ? <p role="status" className="text-sm text-success sm:col-span-2 lg:col-span-4">{ok}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

function ButtonRow({ b, editable, momentLabel, sectorLabel }: { b: CodeButton; editable: boolean; momentLabel: Record<string, string>; sectorLabel: Record<string, string> }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Parameters<typeof updateCodeButton>[1]) => start(async () => { const r = await updateCodeButton(b.id, patch); setError(r.error ?? null); });
  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <span className="size-3 shrink-0 rounded-full" style={{ background: QUALIFICATION_META[b.qualification].color }} />
      <div className="min-w-0 flex-1 basis-48">
        <p className="font-medium">{b.label} {b.hotkey ? <kbd className="ml-1 rounded border bg-muted px-1.5 text-[11px] font-semibold uppercase">{b.hotkey}</kbd> : null}</p>
        <p className="text-xs text-muted-foreground">
          {QUALIFICATION_META[b.qualification].label}{b.moment ? ` · ${momentLabel[b.moment] ?? b.moment}` : ""}{b.sector_code ? ` · ${sectorLabel[b.sector_code] ?? b.sector_code}` : ""} · {b.pre_s} s avant, {b.post_s} s après
        </p>
        {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
      </div>
      {editable ? (
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Input aria-label={`Touche de ${b.label}`} className="h-8 w-12 text-center uppercase" maxLength={1} defaultValue={b.hotkey ?? ""} disabled={pending}
            onBlur={(e) => { const v = e.target.value.trim().toLowerCase(); if (v !== (b.hotkey ?? "")) save({ hotkey: v }); }} />
          <Select aria-label={`Qualification de ${b.label}`} className="h-8 w-auto text-xs" defaultValue={b.qualification} disabled={pending}
            onChange={(e) => save({ qualification: e.target.value as Qualification })}>
            {QUALIFICATIONS.map((q) => <option key={q} value={q}>{QUALIFICATION_META[q].label}</option>)}
          </Select>
          <ConfirmButton label={<Trash2 />} confirmLabel="Supprimer" onConfirm={() => deleteCodeButton(b.id)} />
        </div>
      ) : null}
    </li>
  );
}
