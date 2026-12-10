"use client";
/* eslint-disable @next/next/no-img-element */

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, CalendarSync, Copy, GripVertical, ImagePlus, Images, Loader2, Plus, RotateCcw, SortAsc, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import {
  ACTIVITY_LIBRARY, DEFAULT_PALETTE, DEFAULT_PHOTO, FONTS, FORMATS, FORMAT_KEYS, ICON_KEYS, ICON_LABELS, TEMPLATES, TEMPLATE_KEYS,
  DAY_OFFSETS, addMinutes, dayOptionLabel, mediaUrl, newId,
  type FontKey, type FormatKey, type MediaRef, type Palette, type PhotoAdjust, type RoadmapInfo, type RoadmapItem, type TemplateKey,
} from "@/lib/roadmap/model";
import type { MatchOption } from "@/lib/roadmap/data";
import { RoadmapIcon } from "./icons";
import type { MediaKind } from "./media-picker";
import type { RoadmapDoc } from "./use-doc";

type Update = (fn: (d: RoadmapDoc) => RoadmapDoc, key?: string) => void;

export function SectionTitle({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-t-xl bg-gradient-to-r from-[#071B49] to-[#0057B8] px-4 py-2.5 text-white">
      <h2 className="font-display text-lg font-bold uppercase tracking-wide">{children}</h2>
      {action}
    </div>
  );
}

function F({ label, children, className, required }: { label: string; children: React.ReactNode; className?: string; required?: boolean }) {
  return (
    <label className={cn("flex flex-col gap-1", className)}>
      <span className="text-xs font-semibold">{label}{required ? <span className="text-primary-text"> *</span> : null}</span>
      {children}
    </label>
  );
}

// ----------------------------------------------------------------- 1. Informations du match
export function InfoForm({ doc, update, disabled, matches, matchId, onLinkMatch, onPickMedia, onUpload }: {
  doc: RoadmapDoc;
  update: Update;
  disabled: boolean;
  matches: MatchOption[];
  matchId: string | null;
  onLinkMatch: (matchId: string) => Promise<void>;
  onPickMedia: (bind: keyof RoadmapInfo, kind: MediaKind) => void;
  onUpload: (bind: keyof RoadmapInfo, kind: MediaKind, file: File) => Promise<void>;
}) {
  const info = doc.info;
  const set = (k: keyof RoadmapInfo) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const v = e.target.value;
    update((d) => ({ ...d, info: { ...d.info, [k]: v } }), `info.${k}`);
  };
  const [linking, setLinking] = useState(false);
  const [pick, setPick] = useState(matchId ?? "");
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <SectionTitle>Informations du match</SectionTitle>
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-2 rounded-lg bg-muted p-3 sm:flex-row sm:items-end">
          <F label="Rencontre du calendrier" className="flex-1">
            <Select value={pick} onChange={(e) => setPick(e.target.value)} disabled={disabled}>
              <option value="">— Aucune —</option>
              {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </Select>
          </F>
          <Button type="button" variant="secondary" disabled={disabled || !pick || linking} onClick={async () => { setLinking(true); await onLinkMatch(pick); setLinking(false); }}>
            {linking ? <Loader2 className="animate-spin" /> : <CalendarSync />}Reprendre les infos du calendrier
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-6">
          <F label="Compétition" required className="sm:col-span-4"><Input value={info.competition} onChange={set("competition")} disabled={disabled} maxLength={80} /></F>
          <F label="Saison" required className="sm:col-span-2"><Input value={info.season} onChange={set("season")} disabled={disabled} placeholder="2026-2027" maxLength={20} /></F>
          <F label="Journée" required className="sm:col-span-2"><Input value={info.matchday} onChange={set("matchday")} disabled={disabled} placeholder="J6 ou Journée 6" maxLength={30} /></F>
          <F label="Date du match" required className="sm:col-span-2"><Input type="date" value={info.date} onChange={set("date")} disabled={disabled} /></F>
          <F label="Heure du coup d'envoi" required className="sm:col-span-2"><Input type="time" value={info.kickoff} onChange={set("kickoff")} disabled={disabled} /></F>
          <F label="Stade" required className="sm:col-span-4"><Input value={info.stadium} onChange={set("stadium")} disabled={disabled} maxLength={80} /></F>
          <F label="Ville" className="sm:col-span-2"><Input value={info.city} onChange={set("city")} disabled={disabled} maxLength={60} /></F>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2">
          <TeamCard label="Équipe recevante" name={info.homeName} logo={info.homeLogo} disabled={disabled}
            onName={set("homeName")} onPick={() => onPickMedia("homeLogo", "logo")} onUpload={(f) => onUpload("homeLogo", "logo", f)} />
          <span className="self-center font-display text-3xl font-extrabold italic text-primary-text">VS</span>
          <TeamCard label="Équipe adverse" name={info.awayName} logo={info.awayLogo} disabled={disabled}
            onName={set("awayName")} onPick={() => onPickMedia("awayLogo", "logo")} onUpload={(f) => onUpload("awayLogo", "logo", f)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <F label="Titre de l'affiche"><Input value={info.title} onChange={set("title")} disabled={disabled} maxLength={40} /></F>
          <F label="Slogan du club"><Input value={info.slogan} onChange={set("slogan")} disabled={disabled} maxLength={80} /></F>
          <F label="Nom du club (pied de page)"><Input value={info.clubName} onChange={set("clubName")} disabled={disabled} maxLength={60} /></F>
          <F label="Mention"><Input value={info.clubTagline} onChange={set("clubTagline")} disabled={disabled} maxLength={60} /></F>
        </div>
        <MediaSlot label="Logo de la compétition" value={info.competitionLogo} kind="logo" disabled={disabled}
          hint="Sans logo, un pavé « championnat » est dessiné avec le nom de la compétition et la saison."
          onPick={() => onPickMedia("competitionLogo", "logo")} onUpload={(f) => onUpload("competitionLogo", "logo", f)}
          onClear={() => update((d) => ({ ...d, info: { ...d.info, competitionLogo: null } }))} />
      </div>
    </div>
  );
}

function TeamCard({ label, name, logo, disabled, onName, onPick, onUpload }: {
  label: string; name: string; logo: MediaRef; disabled: boolean;
  onName: (e: React.ChangeEvent<HTMLInputElement>) => void; onPick: () => void; onUpload: (f: File) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border bg-muted/40 p-3">
      <span className="text-xs font-semibold text-muted-foreground">{label}</span>
      <span className="flex size-16 items-center justify-center overflow-hidden rounded-full border-2 bg-white">
        {mediaUrl(logo) ? <img src={mediaUrl(logo)!} alt={`Logo ${name}`} className="size-[85%] object-contain" /> : <ImagePlus className="size-6 text-muted-foreground" />}
      </span>
      <Input value={name} onChange={onName} disabled={disabled} className="h-9 text-center font-semibold" aria-label={`Nom — ${label}`} maxLength={60} />
      <div className="flex flex-wrap justify-center gap-1">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setBusy(true); await onUpload(f); setBusy(false); } e.target.value = ""; }} />
        <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}Importer</Button>
        <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onPick}><Images />Logos</Button>
      </div>
    </div>
  );
}

export function MediaSlot({ label, value, kind, disabled, hint, onPick, onUpload, onClear, children }: {
  label: string; value: MediaRef; kind: MediaKind; disabled: boolean; hint?: string;
  onPick: () => void; onUpload: (f: File) => Promise<void>; onClear: () => void; children?: React.ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const url = mediaUrl(value);
  return (
    <div className="flex gap-3 rounded-lg border p-3">
      <span className={cn("flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-md border", kind === "logo" ? "bg-white" : "bg-muted")}>
        {url ? <img src={url} alt={label} className={kind === "logo" ? "size-[85%] object-contain" : "size-full object-cover"} /> : <ImagePlus className="size-6 text-muted-foreground" />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{label}</span>
          {children}
        </div>
        <div className="flex flex-wrap gap-1">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setBusy(true); await onUpload(f); setBusy(false); } e.target.value = ""; }} />
          <Button type="button" size="sm" disabled={disabled || busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}{url ? "Remplacer" : "Importer"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onPick}><Images />Médiathèque</Button>
          {url ? <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onClear}><Trash2 />Supprimer</Button> : null}
        </div>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- 2. Programme de la journée
export function ProgramEditor({ doc, update, disabled }: { doc: RoadmapDoc; update: Update; disabled: boolean }) {
  const items = doc.items;
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const setItems = (fn: (list: RoadmapItem[]) => RoadmapItem[], key?: string) => update((d) => ({ ...d, items: fn(d.items) }), key);
  const patch = (id: string, p: Partial<RoadmapItem>, key: string) => setItems((list) => list.map((i) => (i.id === id ? { ...i, ...p } : i)), `item.${id}.${key}`);
  const nextTime = () => (items.length ? addMinutes(items[items.length - 1].time, 30) : "08:00");
  const lastDay = items.length ? items[items.length - 1].dayOffset || 0 : 0;
  const add = (label = "", icon: RoadmapItem["icon"] = "horaire") => setItems((list) => [...list, { id: newId(), time: nextTime(), label, description: "", location: "", icon, color: null, dayOffset: lastDay }]);
  const offsets = Array.from(new Set<number>([...DAY_OFFSETS, ...items.map((i) => i.dayOffset || 0)])).sort((a, b) => a - b);
  const move = (from: number, to: number) => setItems((list) => {
    if (to < 0 || to >= list.length || from === to) return list;
    const next = [...list];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    return next;
  });
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <SectionTitle action={<Button size="sm" onClick={() => add()} disabled={disabled || items.length >= 40}><Plus />Ajouter une activité</Button>}>Programme de la journée</SectionTitle>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-xs text-muted-foreground">Programme sur deux jours (voyage la veille) : choisissez le jour de chaque activité. Les dates sont calculées à partir de la date du match et affichées sur l&apos;affiche, jour par jour.</p>
        {items.length === 0 ? <p className="text-sm text-muted-foreground">Aucune activité. Ajoutez-en une ou choisissez dans la bibliothèque ci-dessous.</p> : null}
        <ol className="flex flex-col gap-2">
          {items.map((it, i) => {
            const invalid = !it.label.trim() || !/^\d{2}:\d{2}$/.test(it.time);
            return (
              <li
                key={it.id}
                draggable={!disabled}
                onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }}
                onDragOver={(e) => { e.preventDefault(); setOver(i); }}
                onDragEnd={() => { setDrag(null); setOver(null); }}
                onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); setOver(null); }}
                className={cn("rounded-lg border bg-background p-2 transition-shadow", drag === i && "opacity-50", over === i && drag !== null && drag !== i && "ring-2 ring-fuchsia", invalid && "border-danger")}
                aria-label={`Activité ${i + 1}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="cursor-grab text-muted-foreground" title="Glisser pour réorganiser"><GripVertical className="size-5" /></span>
                  <span className="w-6 text-center text-xs font-bold text-muted-foreground">{i + 1}</span>
                  <Select value={String(it.dayOffset || 0)} onChange={(e) => patch(it.id, { dayOffset: Number(e.target.value) }, "day")} disabled={disabled} className={cn("h-9 w-auto text-xs font-semibold", (it.dayOffset || 0) !== 0 && "border-fuchsia text-primary-text")} aria-label="Jour">
                    {offsets.map((o) => <option key={o} value={o}>{dayOptionLabel(doc.info.date, o)}</option>)}
                  </Select>
                  <Input type="time" value={it.time} onChange={(e) => patch(it.id, { time: e.target.value }, "time")} disabled={disabled} className="h-9 w-[6.5rem] font-display text-base font-bold text-primary-text" aria-label="Heure" />
                  <Input value={it.label} onChange={(e) => patch(it.id, { label: e.target.value }, "label")} disabled={disabled} placeholder="Intitulé de l'activité" maxLength={80} className="h-9 min-w-40 flex-1 font-semibold" aria-label="Intitulé" />
                  <IconSelect value={it.icon} onChange={(icon) => patch(it.id, { icon }, "icon")} disabled={disabled} />
                  <label className="flex items-center gap-1 text-xs" title="Couleur de l'activité">
                    <input type="color" value={it.color ?? "#EC008C"} onChange={(e) => patch(it.id, { color: e.target.value }, "color")} disabled={disabled} className="h-9 w-9 cursor-pointer rounded border bg-transparent" aria-label="Couleur" />
                    {it.color ? <button type="button" className="text-muted-foreground underline" onClick={() => patch(it.id, { color: null }, "color")} disabled={disabled}>auto</button> : null}
                  </label>
                  <div className="ml-auto flex gap-0.5">
                    <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => move(i, i - 1)} disabled={disabled || i === 0} aria-label="Monter"><ArrowUp /></Button>
                    <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => move(i, i + 1)} disabled={disabled || i === items.length - 1} aria-label="Descendre"><ArrowDown /></Button>
                    <Button type="button" size="icon" variant="ghost" className="size-8" onClick={() => setItems((l) => [...l.slice(0, i + 1), { ...it, id: newId() }, ...l.slice(i + 1)])} disabled={disabled || items.length >= 40} aria-label="Dupliquer"><Copy /></Button>
                    <Button type="button" size="icon" variant="ghost" className="size-8 text-danger" onClick={() => setItems((l) => l.filter((x) => x.id !== it.id))} disabled={disabled} aria-label="Supprimer"><Trash2 /></Button>
                  </div>
                </div>
                <div className="mt-2 grid gap-2 pl-14 sm:grid-cols-2">
                  <Input value={it.description} onChange={(e) => patch(it.id, { description: e.target.value }, "description")} disabled={disabled} placeholder="Description (facultatif)" maxLength={200} className="h-8 text-xs" aria-label="Description" />
                  <Input value={it.location} onChange={(e) => patch(it.id, { location: e.target.value }, "location")} disabled={disabled} placeholder="Lieu (facultatif)" maxLength={80} className="h-8 text-xs" aria-label="Lieu" />
                </div>
                {invalid ? <p className="mt-1 pl-14 text-xs font-medium text-danger">Heure et intitulé obligatoires pour enregistrer.</p> : null}
              </li>
            );
          })}
        </ol>
        {items.length > 1 ? (
          <Button type="button" variant="outline" size="sm" className="self-start" disabled={disabled} onClick={() => setItems((l) => [...l].sort((a, b) => (a.dayOffset || 0) - (b.dayOffset || 0) || a.time.localeCompare(b.time)))}><SortAsc />Trier par jour et par heure</Button>
        ) : null}
        <div>
          <p className="mb-2 text-xs font-semibold text-muted-foreground">Bibliothèque d&apos;activités — cliquez pour ajouter</p>
          <div className="flex flex-wrap gap-1.5">
            {ACTIVITY_LIBRARY.map((a) => (
              <button key={a.label} type="button" disabled={disabled || items.length >= 40} onClick={() => add(a.label, a.icon)}
                className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium hover:border-fuchsia hover:text-primary-text disabled:opacity-50">
                <RoadmapIcon name={a.icon} size={14} />{a.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function IconSelect({ value, onChange, disabled }: { value: RoadmapItem["icon"]; onChange: (v: RoadmapItem["icon"]) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => setOpen((o) => !o)} disabled={disabled} aria-label={`Icône : ${ICON_LABELS[value]}`} aria-expanded={open}>
        <RoadmapIcon name={value} size={18} />
      </Button>
      {open ? (
        <div className="absolute right-0 z-30 mt-1 grid w-64 grid-cols-6 gap-1 rounded-lg border bg-card p-2 shadow-xl" role="listbox">
          {ICON_KEYS.map((k) => (
            <button key={k} type="button" title={ICON_LABELS[k]} aria-label={ICON_LABELS[k]} onClick={() => { onChange(k); setOpen(false); }}
              className={cn("flex size-9 items-center justify-center rounded-md hover:bg-accent", k === value && "bg-fuchsia text-white hover:bg-fuchsia")}>
              <RoadmapIcon name={k} size={18} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// ----------------------------------------------------------------- 3. Médias et design
export function MediaDesignPanel({ doc, update, disabled, onPickMedia, onUpload }: {
  doc: RoadmapDoc; update: Update; disabled: boolean;
  onPickMedia: (bind: keyof RoadmapInfo, kind: MediaKind) => void;
  onUpload: (bind: keyof RoadmapInfo, kind: MediaKind, file: File) => Promise<void>;
}) {
  const { info, design } = doc;
  const setPhoto = (k: keyof PhotoAdjust, v: number) => update((d) => ({ ...d, design: { ...d.design, photo: { ...d.design.photo, [k]: v } } }), `photo.${k}`);
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border bg-card shadow-sm">
        <SectionTitle>Photographies</SectionTitle>
        <div className="flex flex-col gap-3 p-4">
          <MediaSlot label={info.photoKind === "individuelle" ? "Photo individuelle" : "Photo collective de l'équipe"} value={info.photo} kind="photo" disabled={disabled}
            hint="La photo originale est utilisée telle quelle : aucun visage n'est retouché ni recréé."
            onPick={() => onPickMedia("photo", "photo")} onUpload={(f) => onUpload("photo", "photo", f)} onClear={() => update((d) => ({ ...d, info: { ...d.info, photo: null } }))}>
            <Select value={info.photoKind} disabled={disabled} className="h-8 w-auto text-xs" aria-label="Type de photo"
              onChange={(e) => update((d) => ({ ...d, info: { ...d.info, photoKind: e.target.value === "individuelle" ? "individuelle" : "collective" } }))}>
              <option value="collective">Photo collective</option>
              <option value="individuelle">Photo individuelle</option>
            </Select>
          </MediaSlot>
          <PhotoAdjustments value={design.photo} onChange={setPhoto} disabled={disabled || !info.photo} onReset={() => update((d) => ({ ...d, design: { ...d.design, photo: { ...DEFAULT_PHOTO } } }))} />
          <MediaSlot label="Image d'arrière-plan" value={info.background} kind="arriere_plan" disabled={disabled}
            onPick={() => onPickMedia("background", "arriere_plan")} onUpload={(f) => onUpload("background", "arriere_plan", f)} onClear={() => update((d) => ({ ...d, info: { ...d.info, background: null } }))} />
          {info.background ? (
            <Slider label="Opacité de l'arrière-plan" value={design.backgroundOpacity} min={5} max={100} unit="%" disabled={disabled}
              onChange={(v) => update((d) => ({ ...d, design: { ...d.design, backgroundOpacity: v } }), "bgop")} />
          ) : null}
        </div>
      </div>
      <DesignChoices doc={doc} update={update} disabled={disabled} />
    </div>
  );
}

export function PhotoAdjustments({ value, onChange, disabled, onReset }: { value: PhotoAdjust; onChange: (k: keyof PhotoAdjust, v: number) => void; disabled: boolean; onReset: () => void }) {
  return (
    <div className="grid gap-x-4 gap-y-2 rounded-lg bg-muted/50 p-3 sm:grid-cols-2">
      <Slider label="Zoom" value={Math.round(value.zoom * 100)} min={100} max={300} unit="%" disabled={disabled} onChange={(v) => onChange("zoom", v / 100)} />
      <Slider label="Cadrage horizontal" value={Math.round(value.fx * 100)} min={0} max={100} unit="%" disabled={disabled} onChange={(v) => onChange("fx", v / 100)} />
      <Slider label="Cadrage vertical" value={Math.round(value.fy * 100)} min={0} max={100} unit="%" disabled={disabled} onChange={(v) => onChange("fy", v / 100)} />
      <Slider label="Luminosité" value={value.brightness} min={50} max={150} unit="%" disabled={disabled} onChange={(v) => onChange("brightness", v)} />
      <Slider label="Contraste" value={value.contrast} min={50} max={150} unit="%" disabled={disabled} onChange={(v) => onChange("contrast", v)} />
      <Slider label="Opacité" value={value.opacity} min={10} max={100} unit="%" disabled={disabled} onChange={(v) => onChange("opacity", v)} />
      <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={onReset} disabled={disabled}><RotateCcw />Réglages d&apos;origine</Button>
    </div>
  );
}

export function Slider({ label, value, min, max, unit = "", step = 1, disabled, onChange }: { label: string; value: number; min: number; max: number; unit?: string; step?: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-0.5 text-xs">
      <span className="flex justify-between font-medium"><span>{label}</span><span className="tabular-nums text-muted-foreground">{value}{unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} className="accent-[#EC008C]" />
    </label>
  );
}

const TEMPLATE_SWATCH: Record<TemplateKey, string> = {
  elite: "linear-gradient(135deg,#071B49 0%,#0B2A6F 60%,#EC008C 100%)",
  institutional: "linear-gradient(180deg,#FFFFFF 0%,#FFFFFF 70%,#071B49 70%)",
  performance: "radial-gradient(circle at 80% 0%,#0E2350,#03070F 70%)",
  women: "linear-gradient(160deg,#0057B8,#7A1E9C 70%,#EC008C)",
};

export function DesignChoices({ doc, update, disabled, compact }: { doc: RoadmapDoc; update: Update; disabled: boolean; compact?: boolean }) {
  const { design } = doc;
  const setDesign = (p: Partial<RoadmapDoc["design"]>, key?: string) => update((d) => ({ ...d, design: { ...d.design, ...p } }), key);
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <SectionTitle>Modèle et format</SectionTitle>
      <div className="flex flex-col gap-4 p-4">
        <div>
          <Label>Modèle graphique</Label>
          <div className={cn("mt-2 grid gap-2", compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4")}>
            {TEMPLATE_KEYS.map((k) => (
              <button key={k} type="button" disabled={disabled} onClick={() => setDesign({ template: k })} aria-pressed={design.template === k}
                className={cn("flex flex-col overflow-hidden rounded-lg border-2 text-left transition", design.template === k ? "border-fuchsia shadow-md" : "border-transparent hover:border-border")}>
                <span className="h-14 w-full" style={{ background: TEMPLATE_SWATCH[k] }} />
                <span className="px-2 py-1.5 text-xs font-bold">{TEMPLATES[k].label}</span>
                {!compact ? <span className="px-2 pb-2 text-[11px] leading-tight text-muted-foreground">{TEMPLATES[k].description}</span> : null}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <F label="Format"><FormatSelect value={design.format} onChange={(f) => setDesign({ format: f })} disabled={disabled} /></F>
          <F label="Police des titres">
            <Select value={design.displayFont} disabled={disabled} onChange={(e) => setDesign({ displayFont: e.target.value as FontKey })}>
              {(Object.keys(FONTS) as FontKey[]).map((k) => <option key={k} value={k}>{FONTS[k].label}</option>)}
            </Select>
          </F>
        </div>
        <PaletteEditor value={design.palette} disabled={disabled} onChange={(palette, key) => setDesign({ palette }, key)} />
      </div>
    </div>
  );
}

export function FormatSelect({ value, onChange, disabled, className }: { value: FormatKey; onChange: (f: FormatKey) => void; disabled?: boolean; className?: string }) {
  return (
    <Select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as FormatKey)} className={className} aria-label="Format">
      {FORMAT_KEYS.map((k) => <option key={k} value={k}>{FORMATS[k].label}</option>)}
    </Select>
  );
}

const PALETTE_LABELS: Record<keyof Palette, string> = { night: "Bleu marine", royal: "Bleu royal", accent: "Rose fuchsia", light: "Blanc", secondary: "Orange (secondaire)" };

export function PaletteEditor({ value, onChange, disabled }: { value: Palette; onChange: (p: Palette, key: string) => void; disabled: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between"><Label>Couleurs de l&apos;affiche</Label>
        <button type="button" className="text-xs text-muted-foreground underline" disabled={disabled} onClick={() => onChange({ ...DEFAULT_PALETTE }, "palette.reset")}>Couleurs officielles</button>
      </div>
      <div className="mt-2 flex flex-wrap gap-3">
        {(Object.keys(PALETTE_LABELS) as (keyof Palette)[]).map((k) => (
          <label key={k} className="flex items-center gap-1.5 text-xs">
            <input type="color" value={value[k]} disabled={disabled} onChange={(e) => onChange({ ...value, [k]: e.target.value }, `palette.${k}`)} className="h-8 w-8 cursor-pointer rounded border bg-transparent" />
            {PALETTE_LABELS[k]}
          </label>
        ))}
      </div>
    </div>
  );
}

export { Textarea };
