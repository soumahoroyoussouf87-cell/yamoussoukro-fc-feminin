"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Film, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select } from "@/components/ui/form";
import type { PlaylistItem } from "@/lib/video/data";
import { buildMontage, planMontage, type MontageClip, type MontageOptions, type Progress } from "@/lib/video/montage";
import { formatTime } from "@/lib/video/youtube";
import { QUALIFICATION_META } from "./labels";

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "montage";
const mo = (n: number) => `${(n / 1_048_576).toFixed(n > 10_485_760 ? 0 : 1)} Mo`;

/** Export MP4 d'une playlist, fabriqué sur l'ordinateur à partir des fichiers d'origine. */
export function MontageExport({ title, description, items }: { title: string; description: string | null; items: PlaylistItem[] }) {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<Record<string, File>>({});
  const [o, setO] = useState<MontageOptions>({ height: 720, openingCard: true, clipCards: true, freezeAnnotations: true, staffText: false, cardSeconds: 4, freezeSeconds: 4 });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; size: number } | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const videos = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of items) m.set(it.clip.video!.id, it.clip.video!.title);
    return [...m.entries()];
  }, [items]);
  const clips: MontageClip[] = useMemo(() => items.map((it) => ({
    id: it.clip.id, videoId: it.clip.video!.id, title: it.clip.title, start_s: it.clip.start_s, end_s: it.clip.end_s,
    color: QUALIFICATION_META[it.clip.qualification].color, qualification: it.clip.qualification,
    players: it.clip.players.map((p) => p.name), note: it.note, fact: it.clip.fact, interpretation: it.clip.interpretation, annotations: it.annotations,
  })), [items]);
  const plan = planMontage(title, clips, o);
  const total = plan.reduce((s, p) => s + p.seconds, 0);
  const nAnn = clips.reduce((s, c) => s + c.annotations.filter((a) => a.at_s >= c.start_s && a.at_s <= c.end_s).length, 0);
  const ready = videos.every(([id]) => files[id]) && items.length > 0;

  const start = async () => {
    setError(null); setBusy(true);
    if (result) { URL.revokeObjectURL(result.url); setResult(null); }
    abort.current = new AbortController();
    try {
      const blob = await buildMontage({
        title, description, clips, files: new Map(Object.entries(files)), options: o, onProgress: setProgress, signal: abort.current.signal,
      });
      setResult({ url: URL.createObjectURL(blob), size: blob.size });
    } catch (e) {
      setError(e instanceof DOMException && e.name === "AbortError" ? "Montage annulé." :
        `Le montage n'a pas abouti : ${e instanceof Error ? e.message : "erreur inconnue"}. Vérifie que chaque fichier est bien la vidéo d'origine (MP4 conseillé).`);
    } finally {
      setBusy(false); setProgress(null);
    }
  };

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={!items.length} onClick={() => setOpen(true)}><Film />Exporter le montage en MP4</Button>
      </div>
    );
  }
  const check = (k: keyof MontageOptions, label: string, hint?: string) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={o[k] as boolean} disabled={busy} onChange={(e) => setO({ ...o, [k]: e.target.checked })} />
      <span>{label}{hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}</span>
    </label>
  );
  const pct = progress ? Math.round(((progress.step + progress.ratio) / Math.max(1, progress.total)) * 100) : 0;

  return (
    <section aria-label="Montage MP4" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold uppercase">Montage MP4</h2>
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}><X />Fermer</Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Choisis le fichier d&apos;origine de chaque vidéo, celui que tu as mis sur YouTube. Le montage se fabrique sur cet ordinateur : rien n&apos;est envoyé sur Internet.
        À faire sur un ordinateur (Chrome ou Edge) ; compte environ 1 à 3 minutes par minute de montage.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {videos.map(([id, vt], i) => (
          <Field key={id} label={`Fichier de « ${vt} »`} htmlFor={`mf-${i}`} hint={files[id] ? `${files[id].name} · ${mo(files[id].size)}` : "MP4 conseillé"}>
            <input id={`mf-${i}`} type="file" accept="video/*,.mp4,.mov,.mkv" disabled={busy} className="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-muted file:px-3 file:py-1.5"
              onChange={(e) => { const f = e.target.files?.[0]; setFiles((s) => { const n = { ...s }; if (f) n[id] = f; else delete n[id]; return n; }); }} />
          </Field>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {check("openingCard", "Carton d'ouverture", "Titre et message de la playlist, logo du club")}
        {check("clipCards", "Carton avant chaque séquence", "Titre, joueuses et message")}
        {check("freezeAnnotations", `Arrêts sur image avec les annotations (${nAnn})`, "Dessins et textes incrustés dans la vidéo")}
        {check("staffText", "Ajouter le fait et l'interprétation", "Pour le staff ; à laisser décoché pour une séance avec les joueuses")}
      </div>
      <Field label="Qualité" htmlFor="mf-quality" className="max-w-xs">
        <Select id="mf-quality" value={o.height} disabled={busy} onChange={(e) => setO({ ...o, height: Number(e.target.value) as 720 | 480 })}>
          <option value={720}>HD 720p (recommandé)</option>
          <option value={480}>480p (plus rapide, plus léger)</option>
        </Select>
      </Field>
      <p className="text-sm">Durée du montage : <strong>{formatTime(total)}</strong> · {plan.length} étape{plan.length > 1 ? "s" : ""}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={!ready || busy} onClick={start}><Film />{busy ? "Montage en cours…" : "Fabriquer le MP4"}</Button>
        {busy ? <Button type="button" variant="ghost" onClick={() => abort.current?.abort()}>Annuler</Button> : null}
        {!ready && !busy ? <span className="text-xs text-muted-foreground">Choisis d&apos;abord {videos.length > 1 ? "tous les fichiers" : "le fichier"}.</span> : null}
      </div>
      {busy ? (
        <div role="status" aria-live="polite" className="flex flex-col gap-1">
          <div className="h-2 w-full overflow-hidden rounded bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="text-xs text-muted-foreground">{progress ? `Étape ${Math.min(progress.step + 1, progress.total)} / ${progress.total} : ${progress.label} · ${pct} %` : "Chargement du moteur de montage (une trentaine de Mo, la première fois)…"}</p>
        </div>
      ) : null}
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
      {result ? (
        <div className="flex flex-col gap-2 border-t pt-3">
          <p role="status" className="text-sm text-success">Montage prêt ({mo(result.size)}).</p>
          <video src={result.url} controls className="aspect-video w-full rounded-lg bg-black" />
          <a href={result.url} download={`${slug(title)}.mp4`} className="inline-flex w-fit items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
            <Download className="size-4" />Télécharger le MP4
          </a>
          <p className="text-xs text-muted-foreground">Le fichier reste sur cet ordinateur. Partage-le seulement avec les personnes concernées.</p>
        </div>
      ) : null}
    </section>
  );
}
