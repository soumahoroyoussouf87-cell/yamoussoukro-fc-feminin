"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ListPlus, Play, SkipBack, SkipForward, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { addToPlaylist, createPlaylist, deletePlaylist, movePlaylistItem, removePlaylistItem, setPlaylistItemNote, updatePlaylist, type PlaylistFormState } from "@/lib/video/coding-actions";
import type { PlaylistItem, PlaylistRow } from "@/lib/video/data";
import { formatTime } from "@/lib/video/youtube";
import { cn } from "@/lib/utils";
import { CLIP_SCOPE_LABELS, PLAYLIST_PURPOSES, PLAYLIST_PURPOSE_LABELS, QUALIFICATION_META, type PlaylistPurpose } from "./labels";
import { YouTubePlayer } from "./youtube-player";

type Opt = { value: string; label: string };

/** Ajout d'une séquence à une playlist existante (ou création d'une nouvelle). */
export function AddToPlaylist({ clipId, playlists, compact = false }: { clipId: string; playlists: Opt[]; compact?: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <Select aria-label="Ajouter à une playlist" className={cn("h-8 w-auto text-xs", compact && "max-w-40")} value="" disabled={pending}
        onChange={(e) => {
          const id = e.target.value;
          if (id === "__new") { router.push(`/video/playlists?nouvelle=1&sequence=${clipId}`); return; }
          const label = playlists.find((p) => p.value === id)?.label;
          start(async () => { const r = await addToPlaylist(id, clipId); setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: `Ajoutée à « ${label} ».` }); });
        }}>
        <option value="" disabled>+ Playlist…</option>
        {playlists.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        <option value="__new">Nouvelle playlist…</option>
      </Select>
      {msg ? <span role="status" className={cn("text-xs", msg.ok ? "text-success" : "text-danger")}>{msg.text}</span> : null}
    </span>
  );
}

export function NewPlaylistForm({ players, defaultPurpose, clipId, startOpen }: { players: Opt[]; defaultPurpose: PlaylistPurpose; clipId?: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(!!startOpen);
  const [purpose, setPurpose] = useState<PlaylistPurpose>(defaultPurpose);
  const [state, action, pending] = useActionState<PlaylistFormState, FormData>(createPlaylist, undefined);
  if (!open) return <Button onClick={() => setOpen(true)}><ListPlus />Nouvelle playlist</Button>;
  return (
    <form action={action} aria-label="Nouvelle playlist" className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
      {clipId ? <input type="hidden" name="clip_id" value={clipId} /> : null}
      <Field label="Titre" htmlFor="pl-title" className="sm:col-span-2"><Input id="pl-title" name="title" required minLength={2} maxLength={120} placeholder="Ex. Causerie avant J5 · pressing" /></Field>
      <Field label="Usage" htmlFor="pl-purpose">
        <Select id="pl-purpose" name="purpose" value={purpose} onChange={(e) => setPurpose(e.target.value as PlaylistPurpose)}>
          {PLAYLIST_PURPOSES.map((p) => <option key={p} value={p}>{PLAYLIST_PURPOSE_LABELS[p]}</option>)}
        </Select>
      </Field>
      {purpose === "individuel" ? (
        <Field label="Joueuse" htmlFor="pl-player">
          <Select id="pl-player" name="player_id" defaultValue="">
            <option value="">—</option>
            {players.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </Field>
      ) : <div className="hidden lg:block" />}
      <Field label="Message ou objectif (facultatif)" htmlFor="pl-desc" className="sm:col-span-2 lg:col-span-4"><Textarea id="pl-desc" name="description" rows={2} maxLength={1000} /></Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={pending}>{pending ? "Création…" : "Créer la playlist"}</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Annuler</Button>
        {state?.error ? <p role="alert" className="text-sm text-danger">{state.error}</p> : null}
      </div>
    </form>
  );
}

// ----------------------------------------------------------------- Lecture d'une playlist
export function PlaylistView({ playlist, items, editable }: { playlist: PlaylistRow; items: PlaylistItem[]; editable: boolean }) {
  const [idx, setIdx] = useState(0);
  const [started, setStarted] = useState(false);
  const [chain, setChain] = useState(true);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const cur = items[Math.min(idx, items.length - 1)];
  const go = (i: number) => { setIdx(i); setStarted(true); };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        {cur ? (
          <>
            <YouTubePlayer key={`${cur.id}-${started ? 1 : 0}`} videoId={cur.clip.video!.external_id} title={cur.clip.title} onReady={setApiOk}
              range={{ start: cur.clip.start_s, end: cur.clip.end_s, autoplay: started }}
              onRangeEnd={() => { if (chain && idx < items.length - 1) setIdx(idx + 1); }} />
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" disabled={idx === 0} onClick={() => go(idx - 1)} aria-label="Séquence précédente"><SkipBack /></Button>
              <Button type="button" size="sm" onClick={() => go(idx)}><Play />{started ? "Rejouer" : "Lancer la playlist"}</Button>
              <Button type="button" size="sm" variant="outline" disabled={idx >= items.length - 1} onClick={() => go(idx + 1)} aria-label="Séquence suivante"><SkipForward /></Button>
              <span className="text-sm text-muted-foreground">{idx + 1} / {items.length}</span>
              {apiOk ? (
                <label className="ml-auto flex items-center gap-1.5 text-xs"><input type="checkbox" checked={chain} onChange={(e) => setChain(e.target.checked)} />Enchaîner automatiquement</label>
              ) : null}
            </div>
            <section className="rounded-xl border bg-card p-3" aria-label="Séquence en cours">
              <p className="flex items-center gap-2 font-semibold"><span className="size-3 rounded-full" style={{ background: QUALIFICATION_META[cur.clip.qualification].color }} />{cur.clip.title}</p>
              <p className="text-xs text-muted-foreground">{cur.clip.video!.title} · {formatTime(cur.clip.start_s)} → {formatTime(cur.clip.end_s)} · {CLIP_SCOPE_LABELS[cur.clip.scope]}{cur.clip.players.length ? ` · ${cur.clip.players.map((p) => p.name).join(", ")}` : ""}</p>
              {cur.note ? <p className="mt-1 text-sm"><strong>Message :</strong> {cur.note}</p> : null}
              {cur.clip.fact ? <p className="mt-1 text-xs"><strong>Fait :</strong> {cur.clip.fact}</p> : null}
              {cur.clip.interpretation ? <p className="text-xs"><strong>Lecture :</strong> {cur.clip.interpretation}</p> : null}
              <Link href={`/video/sequences/${cur.clip.id}`} className="mt-1 inline-block text-xs font-medium text-primary hover:underline">Ouvrir la séquence (annotations)</Link>
            </section>
          </>
        ) : (
          <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Playlist vide. Ajoute des séquences depuis une vidéo ou depuis la vidéothèque (« + Playlist… »).</p>
        )}
      </div>

      <section aria-label="Ordre de passage" className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
        <h2 className="font-display text-lg font-bold uppercase">Ordre de passage ({items.length})</h2>
        <ol className="flex flex-col divide-y">
          {items.map((it, i) => (
            <li key={it.id} className={cn("flex flex-wrap items-start gap-2 py-2", i === idx && "rounded-md bg-primary/10 px-1")}>
              <button type="button" onClick={() => go(i)} className="flex min-w-0 flex-1 basis-48 items-start gap-2 text-left" aria-label={`Lire ${it.clip.title}`}>
                <span className="w-5 shrink-0 text-sm font-semibold text-muted-foreground">{i + 1}.</span>
                <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: QUALIFICATION_META[it.clip.qualification].color }} />
                <span className="min-w-0">
                  <span className="block font-medium leading-tight">{it.clip.title}</span>
                  <span className="block text-xs text-muted-foreground">{it.clip.video!.title} · {formatTime(it.clip.start_s)} → {formatTime(it.clip.end_s)}</span>
                </span>
              </button>
              {editable ? <ItemTools it={it} first={i === 0} last={i === items.length - 1} /> : it.note ? <p className="basis-full pl-7 text-xs">{it.note}</p> : null}
            </li>
          ))}
        </ol>
        {editable ? <PlaylistSettings playlist={playlist} /> : null}
      </section>
    </div>
  );
}

function ItemTools({ it, first, last }: { it: PlaylistItem; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (f: () => Promise<{ error?: string }>) => start(async () => { const r = await f(); setError(r.error ?? null); });
  return (
    <div className="flex basis-full flex-wrap items-center gap-1 pl-7">
      <Input aria-label={`Message pour ${it.clip.title}`} className="h-8 min-w-0 flex-1 basis-40 text-xs" maxLength={500} defaultValue={it.note ?? ""} placeholder="Message à faire passer…" disabled={pending}
        onBlur={(e) => { if (e.target.value.trim() !== (it.note ?? "")) run(() => setPlaylistItemNote(it.id, e.target.value)); }} />
      <Button type="button" size="sm" variant="outline" disabled={pending || first} onClick={() => run(() => movePlaylistItem(it.id, -1))} aria-label={`Monter ${it.clip.title}`}><ArrowUp /></Button>
      <Button type="button" size="sm" variant="outline" disabled={pending || last} onClick={() => run(() => movePlaylistItem(it.id, 1))} aria-label={`Descendre ${it.clip.title}`}><ArrowDown /></Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => run(() => removePlaylistItem(it.id))} aria-label={`Retirer ${it.clip.title}`}><Trash2 /></Button>
      {error ? <p role="alert" className="basis-full text-xs text-danger">{error}</p> : null}
    </div>
  );
}

function PlaylistSettings({ playlist }: { playlist: PlaylistRow }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="mt-2 flex flex-col gap-2 border-t pt-3">
      <Field label="Titre de la playlist" htmlFor="pl-edit-title">
        <Input id="pl-edit-title" defaultValue={playlist.title} maxLength={120} disabled={pending}
          onBlur={(e) => { const v = e.target.value; if (v.trim() !== playlist.title) start(async () => { const r = await updatePlaylist(playlist.id, { title: v }); setError(r.error ?? null); }); }} />
      </Field>
      {error ? <p role="alert" className="text-xs text-danger">{error}</p> : null}
      <div><ConfirmButton label={<><Trash2 />Supprimer la playlist</>} confirmLabel="Supprimer (les séquences restent)" onConfirm={() => deletePlaylist(playlist.id)} /></div>
    </div>
  );
}

