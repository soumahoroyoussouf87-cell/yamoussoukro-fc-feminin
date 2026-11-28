"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Clock, Play, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { createClip, createVideo, deleteClip, deleteVideo, updateClip, type VideoFormState } from "@/lib/video/actions";
import type { Clip, CodeButton, VideoRow } from "@/lib/video/data";
import { formatTime, parseTime, parseYouTube } from "@/lib/video/youtube";
import { cn } from "@/lib/utils";
import { CLIP_SCOPES, CLIP_SCOPE_LABELS, QUALIFICATIONS, QUALIFICATION_META, VIDEO_KINDS, VIDEO_KIND_LABELS, type ClipScope, type Qualification, type VideoKind } from "./labels";
import { YouTubePlayer, type PlayerHandle } from "./youtube-player";
import { CodingPanel } from "./coding";
import { AddToPlaylist } from "./playlists";

type Opt = { value: string; label: string };

// ----------------------------------------------------------------- Ajout d'une vidéo
export function AddVideoForm({ matches, sessions, opponents, defaultKind }: {
  matches: (Opt & { date: string; opponentId: string })[]; sessions: (Opt & { date: string })[]; opponents: Opt[]; defaultKind: VideoKind;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<VideoKind>(defaultKind);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [opp, setOpp] = useState("");
  const [state, action, pending] = useActionState<VideoFormState, FormData>(createVideo, undefined);
  const yt = url ? parseYouTube(url) : null;
  if (!open) return <Button onClick={() => setOpen(true)}><Plus />Ajouter une vidéo</Button>;
  return (
    <form action={action} className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Ajouter une vidéo">
      <Field label="Lien YouTube (non répertorié)" htmlFor="v-url" className="sm:col-span-2" hint={url && !yt ? undefined : "Sur YouTube : Partager › Copier le lien."}
        error={url && !yt ? "Lien YouTube non reconnu." : undefined}>
        <Input id="v-url" name="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtu.be/…" />
      </Field>
      <Field label="Type" htmlFor="v-kind">
        <Select id="v-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as VideoKind)}>
          {VIDEO_KINDS.map((k) => <option key={k} value={k}>{VIDEO_KIND_LABELS[k]}</option>)}
        </Select>
      </Field>
      {kind === "match" ? (
        <Field label="Match" htmlFor="v-match">
          <Select id="v-match" name="match_id" defaultValue="" onChange={(e) => { const m = matches.find((x) => x.value === e.target.value); if (m) { setDate(m.date); setOpp(m.opponentId); if (!title) setTitle(`Match ${m.label}`); } }}>
            <option value="">— Aucun —</option>
            {matches.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
        </Field>
      ) : kind === "entrainement" ? (
        <Field label="Séance" htmlFor="v-session">
          <Select id="v-session" name="training_session_id" defaultValue="" onChange={(e) => { const s = sessions.find((x) => x.value === e.target.value); if (s) { setDate(s.date); if (!title) setTitle(s.label); } }}>
            <option value="">— Aucune —</option>
            {sessions.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Field>
      ) : <div className="hidden lg:block" />}
      <Field label="Titre" htmlFor="v-title" className="sm:col-span-2"><Input id="v-title" name="title" required minLength={2} maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      {kind === "match" || kind === "adversaire" ? (
        <Field label="Adversaire" htmlFor="v-opp">
          <Select id="v-opp" name="opponent_id" value={opp} onChange={(e) => setOpp(e.target.value)}>
            <option value="">— Aucun —</option>
            {opponents.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
      ) : null}
      <Field label="Date" htmlFor="v-date"><Input id="v-date" name="recorded_on" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Durée (facultatif)" htmlFor="v-duration" hint="Ex. 1:35:00"><Input id="v-duration" name="duration" placeholder="h:mm:ss" /></Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={pending || !yt}>{pending ? "Ajout…" : "Ajouter à la vidéothèque"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
        {state?.error ? <p role="alert" className="text-sm text-danger">{state.error}</p> : null}
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">Rappel : une vidéo non répertoriée est visible par toute personne qui possède son lien. Ne partage pas le lien YouTube en dehors du staff.</p>
    </form>
  );
}

// ----------------------------------------------------------------- Poste de découpage
export function VideoWorkspace({ video, clips, players, sectors, moments, editable, buttons = [], playlists = [] }: {
  video: VideoRow; clips: Clip[]; players: Opt[]; sectors: Opt[]; moments: Opt[]; editable: boolean; buttons?: CodeButton[]; playlists?: Opt[];
}) {
  const player = useRef<PlayerHandle>(null);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState<ClipScope>("collectif");
  const [sector, setSector] = useState("");
  const [moment, setMoment] = useState("");
  const [qual, setQual] = useState<Qualification>("neutre");
  const [picked, setPicked] = useState<string[]>([]);
  const [fact, setFact] = useState("");
  const [interp, setInterp] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start_] = useTransition();
  const [filter, setFilter] = useState<Qualification | "">("");

  const grab = (set: (v: string) => void) => {
    const t = player.current?.currentTime();
    if (t != null) set(formatTime(t));
  };
  // Raccourcis : I = début, O = fin (hors saisie).
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "i" || e.key === "I") grab(setStart);
      if (e.key === "o" || e.key === "O") grab(setEnd);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editable]);

  const s = parseTime(start), en = parseTime(end);
  const dur = video.duration_s ?? Math.max(0, ...clips.map((c) => c.end_s));
  const shown = useMemo(() => (filter ? clips.filter((c) => c.qualification === filter) : clips), [clips, filter]);

  const submit = () => start_(async () => {
    setErr(null); setOk(null);
    if (s == null || en == null) { setErr("Début et fin requis (ex. 12:30)."); return; }
    const r = await createClip(video.id, {
      title, start_s: s, end_s: en, scope, sector_code: sector || null, moment: moment || null, qualification: qual, fact, interpretation: interp,
      players: scope === "collectif" ? [] : picked,
    });
    if (r.error) { setErr(r.error); return; }
    setOk(`Séquence « ${title} » créée.`);
    setStart(end); setEnd(""); setTitle(""); setFact(""); setInterp(""); setPicked([]);
  });

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <YouTubePlayer ref={player} videoId={video.external_id} title={video.title} onReady={setApiOk} />
        {apiOk === false ? <p className="text-xs text-warning">Le lecteur avancé de YouTube n&apos;a pas pu se charger : saisis les temps à la main (ex. 12:30).</p> : null}
        {dur > 0 ? (
          <div aria-label="Frise des séquences" className="relative h-6 w-full overflow-hidden rounded bg-muted">
            {clips.map((c) => (
              <button key={c.id} type="button" title={`${c.title} (${formatTime(c.start_s)})`} aria-label={`Aller à ${c.title}`}
                onClick={() => player.current?.playRange(c.start_s, c.end_s)}
                className="absolute inset-y-0 opacity-80 hover:opacity-100"
                style={{ left: `${(c.start_s / dur) * 100}%`, width: `${Math.max(0.6, ((c.end_s - c.start_s) / dur) * 100)}%`, background: QUALIFICATION_META[c.qualification].color }} />
            ))}
          </div>
        ) : null}

        {editable ? <CodingPanel videoId={video.id} buttons={buttons} players={players} apiOk={apiOk} currentTime={() => player.current?.currentTime() ?? null} /> : null}

        <section aria-label="Séquences" className="rounded-xl border bg-card p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold uppercase">Séquences ({clips.length})</h2>
            <Select aria-label="Filtrer par qualification" className="h-8 w-auto" value={filter} onChange={(e) => setFilter(e.target.value as Qualification | "")}>
              <option value="">Toutes les qualifications</option>
              {QUALIFICATIONS.map((q) => <option key={q} value={q}>{QUALIFICATION_META[q].label}</option>)}
            </Select>
          </div>
          {!shown.length ? <p className="text-sm text-muted-foreground">{clips.length ? "Aucune séquence avec cette qualification." : "Aucune séquence. Marque un début et une fin pour découper."}</p> : (
            <ul className="divide-y">
              {shown.map((c) => <ClipRow key={c.id} c={c} editable={editable} playlists={playlists} onPlay={() => player.current?.playRange(c.start_s, c.end_s)} />)}
            </ul>
          )}
        </section>
      </div>

      {editable ? (
        <section aria-label="Nouvelle séquence" className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
          <h2 className="font-display text-lg font-bold uppercase">Nouvelle séquence</h2>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Début" htmlFor="c-start">
              <div className="flex gap-1">
                <Input id="c-start" value={start} onChange={(e) => setStart(e.target.value)} placeholder="12:30" className="min-w-0" />
                <Button type="button" size="sm" variant="outline" disabled={!apiOk} onClick={() => grab(setStart)} title="Prendre le temps du lecteur (touche I)" aria-label="Début = temps du lecteur"><Clock /></Button>
              </div>
            </Field>
            <Field label="Fin" htmlFor="c-end">
              <div className="flex gap-1">
                <Input id="c-end" value={end} onChange={(e) => setEnd(e.target.value)} placeholder="12:55" className="min-w-0" />
                <Button type="button" size="sm" variant="outline" disabled={!apiOk} onClick={() => grab(setEnd)} title="Prendre le temps du lecteur (touche O)" aria-label="Fin = temps du lecteur"><Clock /></Button>
              </div>
            </Field>
          </div>
          {s != null && en != null ? (
            <p className={cn("text-xs", en > s ? "text-muted-foreground" : "text-danger")}>
              {en > s ? <>Durée {formatTime(en - s)} · <button type="button" className="font-medium text-primary underline" onClick={() => player.current?.playRange(s, en)}>prévisualiser</button></> : "La fin doit suivre le début."}
            </p>
          ) : null}
          {apiOk ? <p className="text-[11px] text-muted-foreground">Raccourcis : I = début, O = fin, au temps du lecteur.</p> : null}
          <Field label="Titre" htmlFor="c-title"><Input id="c-title" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Pressing haut après perte" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Vidéothèque" htmlFor="c-scope">
              <Select id="c-scope" value={scope} onChange={(e) => setScope(e.target.value as ClipScope)}>
                {CLIP_SCOPES.map((x) => <option key={x} value={x}>{CLIP_SCOPE_LABELS[x]}</option>)}
              </Select>
            </Field>
            <Field label="Moment du jeu" htmlFor="c-moment">
              <Select id="c-moment" value={moment} onChange={(e) => setMoment(e.target.value)}>
                <option value="">—</option>
                {moments.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
            </Field>
          </div>
          {scope === "sectoriel" ? (
            <Field label="Secteur" htmlFor="c-sector">
              <Select id="c-sector" value={sector} onChange={(e) => setSector(e.target.value)}>
                <option value="">— Choisir —</option>
                {sectors.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </Select>
            </Field>
          ) : null}
          {scope !== "collectif" ? (
            <fieldset>
              <legend className="mb-1 text-sm font-medium">Joueuses concernées</legend>
              <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                {players.map((p) => {
                  const on = picked.includes(p.value);
                  return (
                    <button key={p.value} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== p.value) : [...picked, p.value])}
                      className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-primary bg-primary/15 font-semibold text-primary-text" : "hover:bg-muted")}>{p.label}</button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Qualification</legend>
            <div className="flex flex-wrap gap-1">
              {QUALIFICATIONS.map((q) => (
                <button key={q} type="button" aria-pressed={qual === q} onClick={() => setQual(q)}
                  className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", qual === q ? "border-foreground font-semibold" : "opacity-80 hover:opacity-100")}>
                  <span className="size-2.5 rounded-full" style={{ background: QUALIFICATION_META[q].color }} />{QUALIFICATION_META[q].label}
                </button>
              ))}
            </div>
          </fieldset>
          <Field label="Fait observé" htmlFor="c-fact"><Textarea id="c-fact" rows={2} maxLength={1000} value={fact} onChange={(e) => setFact(e.target.value)} placeholder="Ce que l'on voit, sans jugement." /></Field>
          <Field label="Interprétation du staff" htmlFor="c-interp"><Textarea id="c-interp" rows={2} maxLength={1000} value={interp} onChange={(e) => setInterp(e.target.value)} /></Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" disabled={pending || title.trim().length < 2 || s == null || en == null} onClick={submit}><Plus />Créer la séquence</Button>
            {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
            {ok ? <p role="status" className="text-sm text-success">{ok}</p> : null}
          </div>
          <div className="mt-2 border-t pt-3">
            <ConfirmButton label={<><Trash2 />Retirer la vidéo de la vidéothèque</>} confirmLabel="Retirer avec ses séquences" onConfirm={() => deleteVideo(video.id)} />
            <p className="mt-1 text-[11px] text-muted-foreground">La vidéo reste sur YouTube ; seules la fiche et les séquences sont supprimées ici.</p>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ClipRow({ c, editable, playlists, onPlay }: { c: Clip; editable: boolean; playlists: Opt[]; onPlay: () => void }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <li className="flex flex-wrap items-start gap-2 py-2">
      <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: QUALIFICATION_META[c.qualification].color }} title={QUALIFICATION_META[c.qualification].label} />
      <div className="min-w-0 flex-1 basis-56">
        <Link href={`/video/sequences/${c.id}`} className="font-medium leading-tight hover:underline">{c.title}</Link>
        <p className="text-xs text-muted-foreground">
          {formatTime(c.start_s)} → {formatTime(c.end_s)} · {CLIP_SCOPE_LABELS[c.scope]}{c.players.length ? ` · ${c.players.map((p) => p.name).join(", ")}` : ""}
        </p>
        {c.fact ? <p className="text-xs"><strong>Fait :</strong> {c.fact}</p> : null}
        {c.interpretation ? <p className="text-xs"><strong>Lecture :</strong> {c.interpretation}</p> : null}
        {err ? <p role="alert" className="text-xs text-danger">{err}</p> : null}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
        <Button type="button" size="sm" variant="outline" onClick={onPlay} aria-label={`Lire ${c.title}`}><Play />Lire</Button>
        {editable ? (
          <>
            <Select aria-label={`Qualification de ${c.title}`} className="h-8 w-auto text-xs" defaultValue={c.qualification} disabled={pending}
              onChange={(e) => { const q = e.target.value as Qualification; start(async () => { const r = await updateClip(c.id, { qualification: q }); setErr(r.error ?? null); }); }}>
              {QUALIFICATIONS.map((q) => <option key={q} value={q}>{QUALIFICATION_META[q].label}</option>)}
            </Select>
            <ConfirmButton label={<Trash2 />} confirmLabel="Supprimer" onConfirm={() => deleteClip(c.id)} />
            <AddToPlaylist clipId={c.id} playlists={playlists} compact />
          </>
        ) : null}
      </div>
    </li>
  );
}
