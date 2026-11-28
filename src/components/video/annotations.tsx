"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Eye, PenLine, Play, Save, Trash2, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input } from "@/components/ui/form";
import { createAnnotation, deleteAnnotation } from "@/lib/video/coding-actions";
import type { Annotation, Clip } from "@/lib/video/data";
import { DRAW_COLORS, DRAW_TOOLS, DRAW_TOOL_LABELS, VB_H, VB_W, toPath, type DrawTool, type Shape } from "@/lib/video/drawing";
import { formatTime, parseTime } from "@/lib/video/youtube";
import { cn } from "@/lib/utils";
import { YouTubePlayer, type PlayerHandle } from "./youtube-player";

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Rendu d'une liste de formes (flèches, traits, cercles, crayon). */
export function ShapesSvg({ shapes, className }: { shapes: Shape[]; className?: string }) {
  return (
    <svg viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" className={className} aria-hidden>
      <defs>
        {DRAW_COLORS.map((c) => (
          <marker key={c.value} id={`ah-${c.value.slice(1)}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill={c.value} />
          </marker>
        ))}
      </defs>
      {shapes.map((s, i) => {
        if (s.t === "circle") {
          const [[cx, cy], [ex, ey]] = s.p;
          return <ellipse key={i} cx={cx * VB_W} cy={cy * VB_H} rx={Math.abs(ex - cx) * VB_W} ry={Math.abs(ey - cy) * VB_H} fill="none" stroke={s.c} strokeWidth={5} />;
        }
        return <path key={i} d={toPath(s.p)} fill="none" stroke={s.c} strokeWidth={s.t === "free" ? 4 : 5} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={s.t === "line" ? "14 10" : undefined} markerEnd={s.t === "arrow" ? `url(#ah-${s.c.slice(1)})` : undefined} />;
      })}
    </svg>
  );
}

export function AnnotationStudio({ clip, annotations, editable }: { clip: Clip; annotations: Annotation[]; editable: boolean }) {
  const player = useRef<PlayerHandle>(null);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [shown, setShown] = useState<Annotation | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [tool, setTool] = useState<DrawTool>("arrow");
  const [color, setColor] = useState<string>(DRAW_COLORS[0].value);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [live, setLive] = useState<Shape | null>(null);
  const [caption, setCaption] = useState("");
  const [at, setAt] = useState(formatTime(clip.start_s));
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const svg = useRef<SVGSVGElement>(null);
  const lastT = useRef<number | null>(null);

  // Pause automatique sur chaque annotation pendant la lecture (lecteur avancé seulement).
  useEffect(() => {
    if (!apiOk || drawing || !annotations.length) return;
    const t = setInterval(() => {
      const p = player.current;
      if (!p || !p.playing()) { lastT.current = null; return; }
      const now = p.currentTime();
      if (now == null) return;
      const prev = lastT.current;
      lastT.current = now;
      if (prev == null || now < prev) return;
      const hit = annotations.find((a) => a.at_s > prev && a.at_s <= now);
      if (hit) { p.pause(); setShown(hit); }
    }, 200);
    return () => clearInterval(t);
  }, [apiOk, drawing, annotations]);

  const point = (e: React.PointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const p = point(e);
    setLive(tool === "free" ? { t: "free", c: color, p: [p, p] } : { t: tool, c: color, p: [p, p] } as Shape);
  };
  const move = (e: React.PointerEvent) => {
    if (!live) return;
    const p = point(e);
    setLive(live.t === "free" ? { ...live, p: live.p.length < 300 ? [...live.p, p] : live.p } : { ...live, p: [live.p[0], p] });
  };
  const up = () => {
    if (!live) return;
    const [a, b] = [live.p[0], live.p[live.p.length - 1]];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01) setShapes((s) => [...s, live].slice(0, 60));
    setLive(null);
  };

  const startDrawing = () => {
    setError(null); setOk(null); setShown(null);
    const t = player.current?.currentTime();
    if (t != null && t >= clip.start_s && t <= clip.end_s) setAt(formatTime(t));
    player.current?.pause();
    setDrawing(true);
  };
  const cancel = () => { setDrawing(false); setShapes([]); setCaption(""); setLive(null); };
  const save = () => start(async () => {
    setError(null);
    const t = parseTime(at);
    if (t == null) { setError("Instant invalide (ex. 12:34)."); return; }
    const r = await createAnnotation(clip.id, { at_s: t, caption, drawing: shapes });
    if (r.error) { setError(r.error); return; }
    setOk(`Annotation enregistrée à ${formatTime(t)}.`);
    cancel();
  });

  const overlay = drawing ? [...shapes, ...(live ? [live] : [])] : shown?.drawing ?? [];
  const overlayCaption = drawing ? caption : shown?.caption;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="relative">
          <YouTubePlayer ref={player} videoId={clip.video!.external_id} title={clip.title} onReady={setApiOk} range={{ start: clip.start_s, end: clip.end_s }} />
          {overlay.length || overlayCaption ? <ShapesSvg shapes={overlay} className="pointer-events-none absolute inset-0 size-full" /> : null}
          {overlayCaption ? (
            <p className="pointer-events-none absolute inset-x-3 bottom-3 rounded-md bg-black/75 px-3 py-1.5 text-center text-sm font-semibold text-white">{overlayCaption}</p>
          ) : null}
          {drawing ? (
            <svg ref={svg} viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="none" aria-label="Zone de dessin"
              className="absolute inset-0 size-full cursor-crosshair touch-none rounded-xl ring-2 ring-primary"
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
          ) : null}
        </div>
        {apiOk === false ? <p className="text-xs text-warning">Le lecteur avancé de YouTube n&apos;a pas pu se charger : choisis l&apos;instant à la main ; la pause automatique sur les annotations est indisponible.</p> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" onClick={() => { setShown(null); player.current?.playRange(clip.start_s, clip.end_s); }}><Play />Lire la séquence</Button>
          {shown && apiOk ? <Button type="button" size="sm" variant="outline" onClick={() => { setShown(null); player.current?.resume(); }}>Continuer</Button> : null}
          {shown ? <Button type="button" size="sm" variant="ghost" onClick={() => setShown(null)}><X />Masquer le dessin</Button> : null}
          <span className="text-xs text-muted-foreground">{formatTime(clip.start_s)} → {formatTime(clip.end_s)}{apiOk && annotations.length ? " · la lecture s'arrête sur chaque annotation" : ""}</span>
        </div>
      </div>

      <section aria-label="Annotations" className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4">
        <h2 className="font-display text-lg font-bold uppercase">Annotations ({annotations.length})</h2>
        {annotations.length ? (
          <ul className="flex flex-col divide-y">
            {annotations.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-2">
                <span className="w-14 shrink-0 font-mono text-sm">{formatTime(a.at_s)}</span>
                <span className="min-w-0 flex-1 basis-32 text-sm">{a.caption ?? <em className="text-muted-foreground">Dessin ({a.drawing.length} forme{a.drawing.length > 1 ? "s" : ""})</em>}</span>
                <Button type="button" size="sm" variant="outline" aria-label={`Voir l'annotation de ${formatTime(a.at_s)}`}
                  onClick={() => { setDrawing(false); setShown(a); player.current?.seekPause(a.at_s); }}><Eye />Voir</Button>
                {editable ? <ConfirmButton label={<Trash2 />} confirmLabel="Supprimer" onConfirm={() => deleteAnnotation(a.id)} /> : null}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Aucune annotation. Mets la vidéo en pause sur l&apos;image utile, puis « Annoter cette image ».</p>}

        {editable ? (
          drawing ? (
            <div className="flex flex-col gap-3 border-t pt-3" aria-label="Nouvelle annotation">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Instant" htmlFor="an-at" hint={`Entre ${formatTime(clip.start_s)} et ${formatTime(clip.end_s)}`}><Input id="an-at" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
                <Field label="Texte (facultatif)" htmlFor="an-caption"><Input id="an-caption" value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} placeholder="Ex. Fermer l'axe" /></Field>
              </div>
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Outil</legend>
                <div className="flex flex-wrap gap-1">
                  {DRAW_TOOLS.map((t) => (
                    <button key={t} type="button" aria-pressed={tool === t} onClick={() => setTool(t)}
                      className={cn("rounded-full border px-3 py-1 text-xs", tool === t ? "border-primary bg-primary/15 font-semibold" : "hover:bg-muted")}>{DRAW_TOOL_LABELS[t]}</button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-1 text-sm font-medium">Couleur</legend>
                <div className="flex flex-wrap gap-1.5">
                  {DRAW_COLORS.map((c) => (
                    <button key={c.value} type="button" aria-pressed={color === c.value} aria-label={c.label} onClick={() => setColor(c.value)}
                      className={cn("size-7 rounded-full border-2", color === c.value ? "border-foreground" : "border-transparent")} style={{ background: c.value }} />
                  ))}
                </div>
              </fieldset>
              <p className="text-xs text-muted-foreground">Dessine directement sur l&apos;image : {shapes.length} forme{shapes.length > 1 ? "s" : ""}.</p>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" disabled={pending || (!shapes.length && !caption.trim())} onClick={save}><Save />Enregistrer l&apos;annotation</Button>
                <Button type="button" variant="outline" disabled={!shapes.length} onClick={() => setShapes((s) => s.slice(0, -1))}><Undo2 />Annuler le dernier trait</Button>
                <Button type="button" variant="ghost" onClick={cancel}>Fermer</Button>
              </div>
              {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
            </div>
          ) : (
            <div className="flex flex-col gap-2 border-t pt-3">
              <div><Button type="button" onClick={startDrawing}><PenLine />Annoter cette image</Button></div>
              {ok ? <p role="status" className="text-sm text-success">{ok}</p> : null}
            </div>
          )
        ) : null}
      </section>
    </div>
  );
}
