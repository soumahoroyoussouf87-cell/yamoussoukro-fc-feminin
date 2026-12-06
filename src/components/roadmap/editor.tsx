"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  ArrowDown, ArrowUp, Eye, EyeOff, Images, Italic, Lock, LockOpen, Square, Trash2, Type,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import {
  FONTS, designKey, newId,
  type El, type ElPatch, type FontKey, type ImageEl, type RoadmapInfo, type ShapeEl, type TextEl, type TimelineEl, type TimelineStyle,
} from "@/lib/roadmap/model";
import { Poster } from "./poster";
import { PhotoAdjustments, Slider } from "./form-panels";
import type { MediaKind } from "./media-picker";
import type { RoadmapDoc } from "./use-doc";

type Update = (fn: (d: RoadmapDoc) => RoadmapDoc, key?: string) => void;

/** Applique une modification d'élément dans le design (modèle et format courants). */
export function patchElement(doc: RoadmapDoc, id: string, patch: ElPatch): RoadmapDoc {
  const key = designKey(doc.design);
  const cur = doc.design.overrides[key] ?? {};
  const prev = cur[id] ?? {};
  const next: ElPatch = { ...prev, ...patch };
  if (patch.style) next.style = { ...(prev.style ?? {}), ...patch.style };
  return { ...doc, design: { ...doc.design, overrides: { ...doc.design.overrides, [key]: { ...cur, [id]: next } } } };
}

/** Modification directe d'un texte : un texte lié à une donnée met à jour la donnée (formulaire et affiche restent synchronisés). */
export function commitText(doc: RoadmapDoc, el: TextEl, text: string): RoadmapDoc {
  if (el.bind) {
    const v = el.bind === "season" ? text.replace(/^\s*saison\s*/i, "") : text;
    return { ...doc, info: { ...doc.info, [el.bind]: v } };
  }
  return patchElement(doc, el.id, { text });
}

type Rect = { x: number; y: number; w: number; h: number };
type Drag = { id: string; mode: "move" | "resize"; dir: string; sx: number; sy: number; start: Rect; ratio: number };

const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

function snapRect(r: Rect, others: Rect[], W: number, H: number, thr: number, mode: "move" | "resize", dir: string) {
  const xs = [0, W / 2, W], ys = [0, H / 2, H];
  for (const o of others) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
  const edgesX = mode === "move" ? [r.x, r.x + r.w / 2, r.x + r.w] : dir.includes("w") ? [r.x] : dir.includes("e") ? [r.x + r.w] : [];
  const edgesY = mode === "move" ? [r.y, r.y + r.h / 2, r.y + r.h] : dir.includes("n") ? [r.y] : dir.includes("s") ? [r.y + r.h] : [];
  let bx = { d: Infinity, g: NaN }, by = { d: Infinity, g: NaN };
  for (const e of edgesX) for (const t of xs) { const d = t - e; if (Math.abs(d) < thr && Math.abs(d) < Math.abs(bx.d)) bx = { d, g: t }; }
  for (const e of edgesY) for (const t of ys) { const d = t - e; if (Math.abs(d) < thr && Math.abs(d) < Math.abs(by.d)) by = { d, g: t }; }
  const out = { ...r };
  if (Number.isFinite(bx.d)) {
    if (mode === "move") out.x += bx.d; else if (dir.includes("w")) { out.x += bx.d; out.w -= bx.d; } else out.w += bx.d;
  }
  if (Number.isFinite(by.d)) {
    if (mode === "move") out.y += by.d; else if (dir.includes("n")) { out.y += by.d; out.h -= by.d; } else out.h += by.d;
  }
  return { rect: out, guides: { v: Number.isFinite(bx.d) ? [bx.g] : [], h: Number.isFinite(by.d) ? [by.g] : [] } };
}

/** Zone de travail : l'affiche à l'échelle de l'écran, sélection, déplacement, redimensionnement et texte modifiable sur place. */
export function EditorCanvas({ scene, doc, width, height, selected, onSelect, update, seal, disabled, posterRef, maxHeight }: {
  scene: El[]; doc: RoadmapDoc; width: number; height: number; selected: string | null; onSelect: (id: string | null) => void;
  update: Update; seal: () => void; disabled: boolean; posterRef: React.Ref<HTMLDivElement>; maxHeight: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(600);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setAvail(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const s = Math.min(avail / width, maxHeight / height);
  const visible = scene.filter((e) => !e.hidden);

  useEffect(() => {
    if (!drag) return;
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - drag.sx) / s, dy = (ev.clientY - drag.sy) / s;
      let r: Rect = { ...drag.start };
      if (drag.mode === "move") { r.x += dx; r.y += dy; } else {
        if (drag.dir.includes("e")) r.w = Math.max(10, drag.start.w + dx);
        if (drag.dir.includes("s")) r.h = Math.max(10, drag.start.h + dy);
        if (drag.dir.includes("w")) { r.w = Math.max(10, drag.start.w - dx); r.x = drag.start.x + drag.start.w - r.w; }
        if (drag.dir.includes("n")) { r.h = Math.max(10, drag.start.h - dy); r.y = drag.start.y + drag.start.h - r.h; }
        if (ev.shiftKey && drag.dir.length === 2) {
          r.h = r.w / drag.ratio;
          if (drag.dir.includes("n")) r.y = drag.start.y + drag.start.h - r.h;
        }
      }
      const others = visible.filter((e) => e.id !== drag.id && !(e.w >= width * 0.98 && e.h >= height * 0.98));
      const snapped = ev.altKey ? { rect: r, guides: { v: [], h: [] } } : snapRect(r, others, width, height, 7 / s, drag.mode, drag.dir);
      r = snapped.rect;
      setGuides(snapped.guides);
      update((d) => patchElement(d, drag.id, { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }), `drag.${drag.id}`);
    };
    const up = () => { setDrag(null); setGuides({ v: [], h: [] }); seal(); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [drag, s, visible, width, height, update, seal]);

  const start = (e: React.PointerEvent, el: El, mode: "move" | "resize", dir = "") => {
    e.stopPropagation();
    e.preventDefault();
    onSelect(el.id);
    if (disabled || el.locked) return;
    setDrag({ id: el.id, mode, dir, sx: e.clientX, sy: e.clientY, start: { x: el.x, y: el.y, w: el.w, h: el.h }, ratio: el.w / Math.max(1, el.h) });
  };

  const sel = visible.find((e) => e.id === selected) ?? null;
  const editEl = editing ? (scene.find((e) => e.id === editing) as TextEl | undefined) : undefined;
  return (
    <div ref={box} className="w-full">
      <div className="relative mx-auto select-none" style={{ width: width * s, height: height * s, touchAction: "none" }}
        onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
        <div className="pointer-events-none absolute left-0 top-0 shadow-2xl" style={{ width, height, transform: `scale(${s})`, transformOrigin: "0 0" }}>
          <Poster scene={scene} info={doc.info} items={doc.items} width={width} height={height} posterRef={posterRef} />
        </div>
        <div className="absolute inset-0 overflow-hidden" onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}>
          {visible.map((el) => (
            <div key={el.id} data-hit={el.id} title={el.name}
              onPointerDown={(e) => start(e, el, "move")}
              onDoubleClick={() => { if (el.type === "text" && !disabled && !el.locked) setEditing(el.id); }}
              className={cn("absolute", el.locked ? "pointer-events-none" : disabled ? "cursor-pointer" : "cursor-move", el.id !== selected && !el.locked && "hover:outline hover:outline-1 hover:outline-sky-300")}
              style={{ left: el.x * s, top: el.y * s, width: el.w * s, height: el.h * s, zIndex: el.z }} />
          ))}
          {sel ? (
            <div className="pointer-events-none absolute outline outline-2 outline-[#EC008C]" style={{ left: sel.x * s, top: sel.y * s, width: sel.w * s, height: sel.h * s, zIndex: 10000 }}>
              {!disabled && !sel.locked ? HANDLES.map((h) => (
                <span key={h} onPointerDown={(e) => start(e, sel, "resize", h)}
                  className="pointer-events-auto absolute size-3 rounded-sm border-2 border-[#EC008C] bg-white"
                  style={{ left: h.includes("w") ? -6 : h.includes("e") ? "calc(100% - 6px)" : "calc(50% - 6px)", top: h.includes("n") ? -6 : h.includes("s") ? "calc(100% - 6px)" : "calc(50% - 6px)", cursor: `${h}-resize` }} />
              )) : null}
              {sel.locked ? <span className="absolute -top-6 left-0 rounded bg-[#EC008C] px-1.5 text-[10px] font-bold text-white">Verrouillé</span> : null}
            </div>
          ) : null}
          {guides.v.map((g) => <span key={`v${g}`} className="pointer-events-none absolute top-0 h-full w-px bg-sky-400" style={{ left: g * s, zIndex: 10001 }} />)}
          {guides.h.map((g) => <span key={`h${g}`} className="pointer-events-none absolute left-0 h-px w-full bg-sky-400" style={{ top: g * s, zIndex: 10001 }} />)}
          {editEl ? (
            <textarea
              autoFocus
              defaultValue={editEl.text}
              aria-label="Modifier le texte"
              className="absolute resize-none rounded border-2 border-[#EC008C] bg-white/95 p-1 text-[#071B49] shadow-xl outline-none"
              style={{ left: editEl.x * s, top: editEl.y * s, width: Math.max(160, editEl.w * s), height: Math.max(48, editEl.h * s), zIndex: 10002, fontSize: Math.max(13, Math.min(28, editEl.size * s)), fontFamily: FONTS[editEl.font].css, fontWeight: editEl.weight }}
              onBlur={(e) => { const v = e.target.value; update((d) => commitText(d, editEl, v)); setEditing(null); }}
              onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); } }}
            />
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">
        Cliquez pour sélectionner, glissez pour déplacer, poignées pour redimensionner (Maj : garder les proportions), double-clic pour modifier un texte. Flèches : déplacer au pixel près. Alt : sans aimantation.
      </p>
    </div>
  );
}

// ----------------------------------------------------------------- Panneau Propriétés
export function PropertiesPanel({ el, doc, update, disabled, onPickMedia, width, height, onDelete }: {
  el: El | null; doc: RoadmapDoc; update: Update; disabled: boolean; width: number; height: number;
  onPickMedia: (bind: keyof RoadmapInfo, kind: MediaKind) => void; onDelete: (id: string) => void;
}) {
  if (!el) return <p className="p-4 text-sm text-muted-foreground">Sélectionnez un élément sur l&apos;affiche ou dans les calques pour le modifier.</p>;
  const p = (patch: ElPatch, key?: string) => update((d) => patchElement(d, el.id, patch), key ? `${el.id}.${key}` : undefined);
  const num = (k: "x" | "y" | "w" | "h") => (
    <label className="flex items-center gap-1 text-xs"><span className="w-4 font-semibold uppercase text-muted-foreground">{k === "w" ? "L" : k === "h" ? "H" : k}</span>
      <Input type="number" value={Math.round(el[k])} disabled={disabled || el.locked} onChange={(e) => p({ [k]: Number(e.target.value) || 0 }, k)} className="h-8 px-2 text-xs" />
    </label>
  );
  const align = (mode: string) => {
    const pos: Partial<Record<"x" | "y", number>> = {};
    if (mode === "left") pos.x = 0; if (mode === "hcenter") pos.x = Math.round((width - el.w) / 2); if (mode === "right") pos.x = width - el.w;
    if (mode === "top") pos.y = 0; if (mode === "vcenter") pos.y = Math.round((height - el.h) / 2); if (mode === "bottom") pos.y = height - el.h;
    p(pos);
  };
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-sm font-bold">{el.name}</p>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" className="size-8" title={el.locked ? "Déverrouiller" : "Verrouiller"} aria-label={el.locked ? "Déverrouiller" : "Verrouiller"} disabled={disabled} onClick={() => p({ locked: !el.locked })}>{el.locked ? <Lock /> : <LockOpen />}</Button>
          <Button size="icon" variant="ghost" className="size-8" title={el.hidden ? "Afficher" : "Masquer"} aria-label={el.hidden ? "Afficher" : "Masquer"} disabled={disabled} onClick={() => p({ hidden: !el.hidden })}>{el.hidden ? <EyeOff /> : <Eye />}</Button>
          {el.custom ? <Button size="icon" variant="ghost" className="size-8 text-danger" aria-label="Supprimer l'élément" disabled={disabled} onClick={() => onDelete(el.id)}><Trash2 /></Button> : null}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1.5">{num("x")}{num("y")}{num("w")}{num("h")}</div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="Alignement sur l'affiche">
        {[["left", AlignStartVertical, "Aligner à gauche"], ["hcenter", AlignCenterVertical, "Centrer horizontalement"], ["right", AlignEndVertical, "Aligner à droite"],
          ["top", AlignStartHorizontal, "Aligner en haut"], ["vcenter", AlignCenterHorizontal, "Centrer verticalement"], ["bottom", AlignEndHorizontal, "Aligner en bas"]].map(([k, I, t]) => {
          const Icon = I as typeof AlignStartVertical;
          return <Button key={k as string} size="icon" variant="outline" className="size-8" title={t as string} aria-label={t as string} disabled={disabled || el.locked} onClick={() => align(k as string)}><Icon /></Button>;
        })}
      </div>
      <Slider label="Opacité" value={Math.round((el.opacity ?? 1) * 100)} min={0} max={100} unit="%" disabled={disabled} onChange={(v) => p({ opacity: v / 100 }, "opacity")} />
      {el.type === "text" ? <TextProps el={el} doc={doc} update={update} p={p} disabled={disabled} /> : null}
      {el.type === "shape" ? <ShapeProps el={el} p={p} disabled={disabled} /> : null}
      {el.type === "image" ? <ImageProps el={el} doc={doc} update={update} p={p} disabled={disabled} onPickMedia={onPickMedia} /> : null}
      {el.type === "timeline" ? <TimelineProps el={el} p={p} disabled={disabled} /> : null}
    </div>
  );
}

type P = (patch: ElPatch, key?: string) => void;

function Color({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled: boolean }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value : "#ffffff";
  return (
    <label className="flex items-center gap-2 text-xs">
      <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="h-8 w-8 cursor-pointer rounded border bg-transparent" />
      <span>{label}</span>
    </label>
  );
}

function TextProps({ el, doc, update, p, disabled }: { el: TextEl; doc: RoadmapDoc; update: Update; p: P; disabled: boolean }) {
  return (
    <>
      <label className="flex flex-col gap-1 text-xs font-semibold">Texte{el.bind ? <span className="font-normal text-muted-foreground">(lié aux informations du match)</span> : null}
        <Textarea value={el.text} disabled={disabled} rows={2} onChange={(e) => { const v = e.target.value; update((d) => commitText(d, el, v), `${el.id}.text`); }} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Select value={el.font} disabled={disabled} onChange={(e) => p({ font: e.target.value as FontKey })} className="h-8 text-xs" aria-label="Police">
          {(Object.keys(FONTS) as FontKey[]).map((k) => <option key={k} value={k}>{FONTS[k].label}</option>)}
        </Select>
        <Select value={String(el.weight)} disabled={disabled} onChange={(e) => p({ weight: Number(e.target.value) })} className="h-8 text-xs" aria-label="Graisse">
          {[400, 500, 600, 700, 800].map((w) => <option key={w} value={w}>{w === 400 ? "Normal" : w === 800 ? "Extra gras" : w >= 700 ? "Gras" : "Semi-gras"} ({w})</option>)}
        </Select>
      </div>
      <Slider label="Taille maximale des caractères" value={el.size} min={8} max={400} unit=" px" disabled={disabled} onChange={(v) => p({ size: v }, "size")} />
      <div className="flex flex-wrap items-center gap-2">
        <Color label="Couleur" value={el.color} onChange={(v) => p({ color: v }, "color")} disabled={disabled} />
        <Color label="Fond" value={el.bg ?? "#ffffff"} onChange={(v) => p({ bg: v }, "bg")} disabled={disabled} />
        {el.bg ? <button type="button" className="text-xs underline" disabled={disabled} onClick={() => p({ bg: undefined })}>sans fond</button> : null}
      </div>
      <div className="flex flex-wrap gap-1">
        {(["left", "center", "right"] as const).map((a) => <Button key={a} size="sm" variant={el.align === a ? "secondary" : "outline"} disabled={disabled} onClick={() => p({ align: a })}>{a === "left" ? "Gauche" : a === "center" ? "Centre" : "Droite"}</Button>)}
        <Button size="sm" variant={el.italic ? "secondary" : "outline"} disabled={disabled} onClick={() => p({ italic: !el.italic })} aria-label="Italique"><Italic /></Button>
        <Button size="sm" variant={el.upper ? "secondary" : "outline"} disabled={disabled} onClick={() => p({ upper: !el.upper })}>AA</Button>
      </div>
      <Slider label="Espacement des lettres" value={el.spacing ?? 0} min={0} max={20} unit=" px" disabled={disabled} onChange={(v) => p({ spacing: v }, "spacing")} />
      {doc ? null : null}
    </>
  );
}

function ShapeProps({ el, p, disabled }: { el: ShapeEl; p: P; disabled: boolean }) {
  const grad = /^linear-gradient\((\d+)deg,\s*(#[0-9a-f]{6})[^,]*,\s*(#[0-9a-f]{6})/i.exec(el.fill);
  const [mode, setMode] = useState<"solid" | "gradient">(grad ? "gradient" : "solid");
  const c1 = grad?.[2] ?? (/^#[0-9a-f]{6}$/i.test(el.fill) ? el.fill : "#071B49");
  const c2 = grad?.[3] ?? "#0057B8";
  const angle = Number(grad?.[1] ?? 135);
  return (
    <>
      <div className="flex gap-1">
        <Button size="sm" variant={mode === "solid" ? "secondary" : "outline"} disabled={disabled} onClick={() => { setMode("solid"); p({ fill: c1 }); }}>Couleur unie</Button>
        <Button size="sm" variant={mode === "gradient" ? "secondary" : "outline"} disabled={disabled} onClick={() => { setMode("gradient"); p({ fill: `linear-gradient(${angle}deg, ${c1} 0%, ${c2} 100%)` }); }}>Dégradé</Button>
      </div>
      {mode === "solid" ? <Color label="Couleur" value={c1} onChange={(v) => p({ fill: v }, "fill")} disabled={disabled} /> : (
        <>
          <div className="flex gap-3"><Color label="Début" value={c1} onChange={(v) => p({ fill: `linear-gradient(${angle}deg, ${v} 0%, ${c2} 100%)` }, "fill")} disabled={disabled} />
            <Color label="Fin" value={c2} onChange={(v) => p({ fill: `linear-gradient(${angle}deg, ${c1} 0%, ${v} 100%)` }, "fill")} disabled={disabled} /></div>
          <Slider label="Angle" value={angle} min={0} max={360} unit="°" disabled={disabled} onChange={(v) => p({ fill: `linear-gradient(${v}deg, ${c1} 0%, ${c2} 100%)` }, "fill")} />
        </>
      )}
      <Slider label="Arrondi des angles" value={el.radius ?? 0} min={0} max={200} unit=" px" disabled={disabled} onChange={(v) => p({ radius: v }, "radius")} />
    </>
  );
}

function ImageProps({ el, doc, update, p, disabled, onPickMedia }: { el: ImageEl; doc: RoadmapDoc; update: Update; p: P; disabled: boolean; onPickMedia: (bind: keyof RoadmapInfo, kind: MediaKind) => void }) {
  return (
    <>
      {el.bind ? (
        <div className="flex flex-wrap gap-1">
          <Button size="sm" disabled={disabled} onClick={() => onPickMedia(el.bind!, el.bind === "photo" ? "photo" : el.bind === "background" ? "arriere_plan" : "logo")}><Images />{el.src ? "Remplacer l'image" : "Choisir une image"}</Button>
          {el.src ? <Button size="sm" variant="outline" disabled={disabled} onClick={() => update((d) => ({ ...d, info: { ...d.info, [el.bind!]: null } }))}><Trash2 />Retirer</Button> : null}
        </div>
      ) : null}
      {el.bind === "photo" ? (
        <PhotoAdjustments value={doc.design.photo} disabled={disabled || !el.src}
          onChange={(k, v) => update((d) => ({ ...d, design: { ...d.design, photo: { ...d.design.photo, [k]: v } } }), `photo.${k}`)}
          onReset={() => update((d) => ({ ...d, design: { ...d.design, photo: { zoom: 1, fx: 0.5, fy: 0.35, brightness: 100, contrast: 100, opacity: 100 } } }))} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={el.round ? "secondary" : "outline"} disabled={disabled} onClick={() => p({ round: !el.round })}>Rond</Button>
          <Color label="Fond" value={el.bg ?? "#ffffff"} onChange={(v) => p({ bg: v }, "bg")} disabled={disabled} />
          {el.bg ? <button type="button" className="text-xs underline" disabled={disabled} onClick={() => p({ bg: undefined, border: undefined })}>sans fond</button> : null}
        </div>
      )}
    </>
  );
}

function TimelineProps({ el, p, disabled }: { el: TimelineEl; p: P; disabled: boolean }) {
  const st = (k: keyof TimelineStyle) => (v: string) => p({ style: { [k]: v } }, `style.${k}`);
  return (
    <>
      <div className="flex gap-1">
        <Button size="sm" variant={el.columns === 1 ? "secondary" : "outline"} disabled={disabled} onClick={() => p({ columns: 1 })}>1 colonne</Button>
        <Button size="sm" variant={el.columns === 2 ? "secondary" : "outline"} disabled={disabled} onClick={() => p({ columns: 2 })}>2 colonnes</Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Color label="Fond des horaires" value={el.style.timeBg} onChange={st("timeBg")} disabled={disabled} />
        <Color label="Horaires" value={el.style.timeColor} onChange={st("timeColor")} disabled={disabled} />
        <Color label="Intitulés" value={el.style.labelColor} onChange={st("labelColor")} disabled={disabled} />
        <Color label="Ligne" value={el.style.lineColor} onChange={st("lineColor")} disabled={disabled} />
        <Color label="Pastilles" value={el.style.iconBg} onChange={st("iconBg")} disabled={disabled} />
        <Color label="Pictogrammes" value={el.style.iconColor} onChange={st("iconColor")} disabled={disabled} />
        <Color label="Coup d'envoi" value={el.style.kickBg} onChange={st("kickBg")} disabled={disabled} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select value={el.style.timeFont} disabled={disabled} onChange={(e) => p({ style: { timeFont: e.target.value as FontKey } })} className="h-8 text-xs" aria-label="Police des horaires">
          {(Object.keys(FONTS) as FontKey[]).map((k) => <option key={k} value={k}>Horaires : {FONTS[k].label}</option>)}
        </Select>
        <Select value={el.style.labelFont} disabled={disabled} onChange={(e) => p({ style: { labelFont: e.target.value as FontKey } })} className="h-8 text-xs" aria-label="Police des intitulés">
          {(Object.keys(FONTS) as FontKey[]).map((k) => <option key={k} value={k}>Intitulés : {FONTS[k].label}</option>)}
        </Select>
      </div>
      <p className="text-xs text-muted-foreground">Le contenu du programme se modifie dans l&apos;étape « Programme ». La taille des lignes s&apos;adapte automatiquement à la hauteur du bloc.</p>
    </>
  );
}

// ----------------------------------------------------------------- Calques
export function LayersPanel({ scene, selected, onSelect, update, disabled }: { scene: El[]; selected: string | null; onSelect: (id: string) => void; update: Update; disabled: boolean }) {
  const ordered = [...scene].sort((a, b) => b.z - a.z);
  const swap = (i: number, j: number) => {
    const a = ordered[i], b = ordered[j];
    if (!a || !b) return;
    update((d) => patchElement(patchElement(d, a.id, { z: b.z }), b.id, { z: a.z }));
  };
  return (
    <ul className="flex flex-col divide-y text-sm" aria-label="Calques">
      {ordered.map((el, i) => (
        <li key={el.id} className={cn("flex items-center gap-1 px-2 py-1", el.id === selected && "bg-fuchsia/10")}>
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left" onClick={() => onSelect(el.id)}>
            {el.type === "text" ? <Type className="size-3.5 shrink-0" /> : el.type === "image" ? <Images className="size-3.5 shrink-0" /> : <Square className="size-3.5 shrink-0" />}
            <span className={cn("truncate", el.hidden && "text-muted-foreground line-through")}>{el.name}</span>
          </button>
          <Button size="icon" variant="ghost" className="size-7" aria-label={`Monter ${el.name}`} disabled={disabled || i === 0} onClick={() => swap(i, i - 1)}><ArrowUp /></Button>
          <Button size="icon" variant="ghost" className="size-7" aria-label={`Descendre ${el.name}`} disabled={disabled || i === ordered.length - 1} onClick={() => swap(i, i + 1)}><ArrowDown /></Button>
          <Button size="icon" variant="ghost" className="size-7" aria-label={el.hidden ? `Afficher ${el.name}` : `Masquer ${el.name}`} disabled={disabled} onClick={() => update((d) => patchElement(d, el.id, { hidden: !el.hidden }))}>{el.hidden ? <EyeOff /> : <Eye />}</Button>
          <Button size="icon" variant="ghost" className="size-7" aria-label={el.locked ? `Déverrouiller ${el.name}` : `Verrouiller ${el.name}`} disabled={disabled} onClick={() => update((d) => patchElement(d, el.id, { locked: !el.locked }))}>{el.locked ? <Lock /> : <LockOpen />}</Button>
        </li>
      ))}
    </ul>
  );
}

/** Ajoute un texte ou une forme libre au centre de l'affiche. */
export function addCustom(doc: RoadmapDoc, kind: "text" | "shape", width: number, height: number, maxZ: number): { doc: RoadmapDoc; id: string } {
  const key = designKey(doc.design);
  const u = Math.min(width, height) / 1080;
  const id = newId();
  const el: El = kind === "text"
    ? { type: "text", id, name: "Texte ajouté", text: "Nouveau texte", font: doc.design.displayFont, size: Math.round(72 * u), weight: 800, color: "#FFFFFF", align: "center", upper: true, x: Math.round(width * 0.25), y: Math.round(height * 0.45), w: Math.round(width * 0.5), h: Math.round(100 * u), z: maxZ + 1, custom: true }
    : { type: "shape", id, name: "Forme ajoutée", fill: doc.design.palette.accent, x: Math.round(width * 0.4), y: Math.round(height * 0.45), w: Math.round(width * 0.2), h: Math.round(80 * u), z: maxZ + 1, radius: 8, custom: true };
  return { id, doc: { ...doc, design: { ...doc.design, custom: { ...doc.design.custom, [key]: [...(doc.design.custom[key] ?? []), el] } } } };
}

export function removeCustom(doc: RoadmapDoc, id: string): RoadmapDoc {
  const key = designKey(doc.design);
  const ov = { ...(doc.design.overrides[key] ?? {}) };
  delete ov[id];
  return { ...doc, design: { ...doc.design, custom: { ...doc.design.custom, [key]: (doc.design.custom[key] ?? []).filter((e) => e.id !== id) }, overrides: { ...doc.design.overrides, [key]: ov } } };
}

export const useStableCallback = <T extends (...a: never[]) => unknown>(fn: T) => {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  return useCallback((...a: Parameters<T>) => ref.current(...a), []) as T;
};
