"use client";
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft, Check, CheckCircle2, Copy, Download, FileDown, FileImage, ImagePlus, Layers, LayoutTemplate, Loader2, Palette as PaletteIcon,
  PenLine, Printer, Redo2, RotateCcw, Save, Share2, SlidersHorizontal, Sparkles, Square, Trash2, Type, Undo2, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { buildScene } from "@/lib/roadmap/layout";
import { FORMATS, TEMPLATES, TEMPLATE_KEYS, designKey, matchdayShort, type MediaRef, type RoadmapInfo, type TemplateKey } from "@/lib/roadmap/model";
import type { MatchOption, MediaOption, RoadmapRecord } from "@/lib/roadmap/data";
import { deleteRoadmap, duplicateRoadmap, linkRoadmapMatch, saveRoadmap, setRoadmapStatus } from "@/app/(app)/competition/feuilles-de-route/actions";
import { Poster } from "./poster";
import { useDocHistory, type RoadmapDoc } from "./use-doc";
import { DesignChoices, FormatSelect, InfoForm, MediaDesignPanel, PaletteEditor, ProgramEditor, SectionTitle } from "./form-panels";
import { EditorCanvas, LayersPanel, PropertiesPanel, addCustom, patchElement, removeCustom } from "./editor";
import { MediaPicker, uploadImage, type MediaKind } from "./media-picker";
import { dataUrlToBlob, jpegToPdf, renderPoster, thumbnailOf } from "./export";
import { downloadBlob } from "@/components/training/raster";
import { roadmapFontsClass } from "./fonts";

type SaveState = { state: "idle" | "saving" | "saved" | "error" | "invalid"; at?: string; error?: string };
type ExportKind = "png" | "jpeg" | "pdf" | "share" | "print";

const STEPS = ["Infos du match", "Programme", "Médias & design", "Aperçu & export"] as const;

const slug = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function RoadmapStudio({ roadmap, media: initialMedia, matches, canWrite, initialView }: {
  roadmap: RoadmapRecord;
  media: MediaOption[];
  matches: MatchOption[];
  canWrite: boolean;
  initialView: "form" | "editor";
}) {
  const { doc, update, undo, redo, seal, canUndo, canRedo } = useDocHistory({ title: roadmap.title, info: roadmap.info, items: roadmap.items, design: roadmap.design });
  const [status, setStatus] = useState(roadmap.status);
  const [matchId, setMatchId] = useState(roadmap.matchId);
  const [view, setView] = useState<"form" | "editor">(initialView);
  const [step, setStep] = useState(0);
  const [media, setMedia] = useState(initialMedia);
  const [picker, setPicker] = useState<{ bind: keyof RoadmapInfo; kind: MediaKind } | null>(null);
  const [save, setSave] = useState<SaveState>({ state: "idle" });
  const [busy, setBusy] = useState<ExportKind | "save" | "status" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [panel, setPanel] = useState<"props" | "layers" | "design">("props");
  const [dupOpen, setDupOpen] = useState(false);
  const [printUrl, setPrintUrl] = useState<string | null>(null);
  const poster = useRef<HTMLDivElement>(null);
  const disabled = !canWrite;
  const [viewportH, setViewportH] = useState(800);
  useEffect(() => {
    const on = () => setViewportH(Math.max(420, window.innerHeight - 220));
    const raf = requestAnimationFrame(on);
    window.addEventListener("resize", on);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", on); };
  }, []);

  const f = FORMATS[doc.design.format];
  const scene = useMemo(() => buildScene(doc.info, doc.items, doc.design), [doc.info, doc.items, doc.design]);
  const selectedEl = scene.find((e) => e.id === selected) ?? null;
  const invalidItem = doc.items.findIndex((i) => !i.label.trim() || !/^\d{2}:\d{2}$/.test(i.time));

  // ------------------------------------------------------------ Sauvegarde automatique
  const lastSaved = useRef(JSON.stringify(doc));
  const saving = useRef(false);
  const persist = useCallback(async (d: RoadmapDoc, thumbnail?: string | null) => {
    const snapshot = JSON.stringify(d);
    saving.current = true;
    setSave((s) => ({ ...s, state: "saving" }));
    const res = await saveRoadmap(roadmap.id, { title: d.title, info: d.info, design: d.design, items: d.items, thumbnail: thumbnail ?? null });
    saving.current = false;
    if (res.ok) {
      lastSaved.current = snapshot;
      setSave({ state: "saved", at: new Date(res.savedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) });
    } else setSave({ state: "error", error: res.error });
    return res.ok;
  }, [roadmap.id]);

  useEffect(() => {
    if (!canWrite) return;
    const snapshot = JSON.stringify(doc);
    if (snapshot === lastSaved.current) return;
    if (invalidItem >= 0) return;
    const t = setTimeout(() => { if (!saving.current) void persist(doc); }, 1200);
    return () => clearTimeout(t);
  }, [doc, canWrite, invalidItem, persist, save.state]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (canWrite && JSON.stringify(doc) !== lastSaved.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [doc, canWrite]);

  async function saveNow() {
    if (invalidItem >= 0) { setStep(1); setView("form"); return; }
    setBusy("save");
    const thumb = poster.current ? await thumbnailOf(poster.current, f.width, f.height).catch(() => null) : null;
    const ok = await persist(doc, thumb);
    setBusy(null);
    if (ok) flash("Feuille de route enregistrée.");
  }

  async function toggleStatus() {
    setBusy("status");
    if (JSON.stringify(doc) !== lastSaved.current || status === "brouillon") {
      const thumb = poster.current ? await thumbnailOf(poster.current, f.width, f.height).catch(() => null) : null;
      if (!(await persist(doc, thumb))) { setBusy(null); return; }
    }
    const next = status === "valide" ? "brouillon" : "valide";
    const res = await setRoadmapStatus(roadmap.id, next);
    setBusy(null);
    if (res.ok) { setStatus(next); flash(next === "valide" ? "Feuille de route validée." : "Repassée en brouillon."); } else setNotice(res.error);
  }

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice((n) => (n === msg ? null : n)), 3500);
  }

  // ------------------------------------------------------------ Raccourcis clavier (éditeur)
  useEffect(() => {
    if (view !== "editor") return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
      if (!selectedEl || disabled || selectedEl.locked) return;
      const step = e.shiftKey ? 10 : 1;
      const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (moves[e.key]) {
        e.preventDefault();
        const [dx, dy] = moves[e.key];
        update((d) => patchElement(d, selectedEl.id, { x: selectedEl.x + dx, y: selectedEl.y + dy }), `nudge.${selectedEl.id}`);
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedEl.custom) { e.preventDefault(); update((d) => removeCustom(d, selectedEl.id)); setSelected(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, selectedEl, disabled, undo, redo, update]);

  // ------------------------------------------------------------ Médias
  const setMediaRef = (bind: keyof RoadmapInfo, ref: MediaRef) => update((d) => ({ ...d, info: { ...d.info, [bind]: ref } }));
  async function onUpload(bind: keyof RoadmapInfo, kind: MediaKind, file: File) {
    setNotice(null);
    const res = await uploadImage(file, kind);
    if (!res.ok) { setNotice(res.error); return; }
    setMedia((m) => [res.option, ...m]);
    setMediaRef(bind, res.option.ref);
  }

  async function onLinkMatch(id: string) {
    const res = await linkRoadmapMatch(roadmap.id, id);
    if (!res.ok) { setNotice(res.error); return; }
    setMatchId(id);
    update((d) => ({ ...d, info: { ...d.info, ...res.info } }));
    flash("Informations reprises du calendrier (modifiables).");
  }

  // ------------------------------------------------------------ Exports
  const baseName = `feuille-de-route-${slug(matchdayShort(doc.info.matchday) || "match")}-${slug(/yamoussoukro/i.test(doc.info.homeName) ? doc.info.awayName : doc.info.homeName) || "yfc"}-${doc.design.format.replace("_", "-")}`;
  async function exportAs(kind: ExportKind) {
    const node = poster.current;
    if (!node) return;
    setBusy(kind);
    setNotice(null);
    setSelected(null);
    try {
      const W = f.width, H = f.height;
      if (kind === "png") downloadBlob(await dataUrlToBlob(await renderPoster(node, W, H, "png", f.scale)), `${baseName}.png`);
      if (kind === "jpeg") downloadBlob(await dataUrlToBlob(await renderPoster(node, W, H, "jpeg", f.scale, 0.95)), `${baseName}.jpg`);
      if (kind === "pdf") {
        const url = await renderPoster(node, W, H, "jpeg", f.scale, 0.93);
        const page = f.print ?? { w: W * 0.75, h: H * 0.75 };
        downloadBlob(await jpegToPdf(url, W * f.scale, H * f.scale, page.w, page.h), `${baseName}.pdf`);
      }
      if (kind === "share") {
        const blob = await dataUrlToBlob(await renderPoster(node, W, H, "jpeg", 1, 0.9));
        const file = new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: doc.title }); } catch (e) { if ((e as Error).name !== "AbortError") throw e; }
        } else {
          downloadBlob(blob, file.name);
          setNotice("Le partage direct n'est pas disponible sur cet appareil : l'image a été téléchargée, envoyez-la depuis WhatsApp ou votre messagerie.");
        }
      }
      if (kind === "print") setPrintUrl(await renderPoster(node, W, H, "jpeg", f.scale, 0.95));
    } catch (e) {
      setNotice(e instanceof Error ? `Export impossible : ${e.message}` : "Export impossible.");
    } finally {
      setBusy(null);
    }
  }

  const exportButtons = (variant: "bar" | "grid") => {
    const b = (kind: ExportKind, icon: React.ReactNode, label: string, primary = false) => (
      <Button key={kind} variant={primary ? "default" : "outline"} size={variant === "bar" ? "sm" : "default"} onClick={() => exportAs(kind)} disabled={!!busy} className={variant === "grid" ? "justify-start" : undefined}>
        {busy === kind ? <Loader2 className="animate-spin" /> : icon}{label}
      </Button>
    );
    return [
      b("png", <FileImage />, "Télécharger PNG HD", true),
      b("jpeg", <Download />, "Télécharger JPEG HD"),
      b("pdf", <FileDown />, "Exporter en PDF"),
      b("share", <Share2 />, "Partager"),
      b("print", <Printer />, "Imprimer"),
    ];
  };

  const shownSave: SaveState = invalidItem >= 0 && canWrite ? { state: "invalid", error: `Complétez l'activité n°${invalidItem + 1} (heure et intitulé) pour enregistrer.` } : save;
  const saveBadge = (
    <span className={cn("inline-flex items-center gap-1 text-xs", shownSave.state === "error" || shownSave.state === "invalid" ? "font-semibold text-danger" : "text-muted-foreground")} role="status">
      {save.state === "saving" ? <><Loader2 className="size-3 animate-spin" />Enregistrement…</> : shownSave.state === "invalid" ? shownSave.error : save.state === "saved" ? <><Check className="size-3" />Enregistré à {save.at}</> : save.state === "error" ? save.error : canWrite ? "Sauvegarde automatique activée" : "Lecture seule"}
    </span>
  );

  const statusBadge = (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold uppercase", status === "valide" ? "bg-emerald-600 text-white" : "bg-amber-400 text-[#3b2a00]")}>{status === "valide" ? "Validé" : "Brouillon"}</span>
  );

  const openPicker = (bind: keyof RoadmapInfo, kind: MediaKind) => setPicker({ bind, kind });

  // ------------------------------------------------------------ Rendu
  return (
    <div className={cn("roadmap-studio", roadmapFontsClass)}>
      {/* En-tête du studio */}
      <div className="mb-4 flex flex-col gap-3 rounded-2xl border bg-card p-3 shadow-sm sm:flex-row sm:items-center">
        <Link href="/competition/feuilles-de-route" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />Bibliothèque</Link>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Input value={doc.title} onChange={(e) => update((d) => ({ ...d, title: e.target.value }), "title")} disabled={disabled} maxLength={120} aria-label="Nom de la feuille de route" className="h-9 min-w-0 flex-1 font-display text-lg font-bold" />
          {statusBadge}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saveBadge}
          {canWrite ? (
            <>
              <Button size="sm" variant="outline" onClick={saveNow} disabled={!!busy}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />}Enregistrer</Button>
              <Button size="sm" variant={status === "valide" ? "outline" : "secondary"} onClick={toggleStatus} disabled={!!busy}>{busy === "status" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}{status === "valide" ? "Repasser en brouillon" : "Valider"}</Button>
              <Button size="sm" variant="outline" onClick={() => setDupOpen(true)}><Copy />Dupliquer</Button>
            </>
          ) : null}
        </div>
      </div>
      {notice ? <p role="alert" className="mb-3 rounded-lg bg-[#fff4d6] px-3 py-2 text-sm font-medium text-[#6b4700]">{notice}</p> : null}

      {view === "form" ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4" aria-label="Étapes">
              {STEPS.map((s, i) => (
                <li key={s}>
                  <button type="button" onClick={() => setStep(i)} aria-current={step === i ? "step" : undefined}
                    className={cn("flex w-full items-center gap-2 rounded-full border px-3 py-1.5 text-left text-xs font-semibold transition", step === i ? "border-transparent bg-fuchsia text-white shadow" : "bg-card hover:border-fuchsia")}>
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px]", step === i ? "bg-white text-fuchsia" : "bg-muted")}>{i + 1}</span>{s}
                  </button>
                </li>
              ))}
            </ol>
            {step === 0 ? <InfoForm doc={doc} update={update} disabled={disabled} matches={matches} matchId={matchId} onLinkMatch={onLinkMatch} onPickMedia={openPicker} onUpload={onUpload} /> : null}
            {step === 1 ? <ProgramEditor doc={doc} update={update} disabled={disabled} /> : null}
            {step === 2 ? <MediaDesignPanel doc={doc} update={update} disabled={disabled} onPickMedia={openPicker} onUpload={onUpload} /> : null}
            {step === 3 ? (
              <div className="rounded-xl border bg-card shadow-sm">
                <SectionTitle>Exporter l&apos;affiche</SectionTitle>
                <div className="grid gap-2 p-4 sm:grid-cols-2">{exportButtons("grid")}</div>
                <p className="px-4 pb-4 text-xs text-muted-foreground">
                  PNG et JPEG HD : {f.width * f.scale} × {f.height * f.scale} pixels. PDF : {f.print ? "page A4, prête à imprimer" : "une page à la taille du visuel"}. Les fichiers ne contiennent que l&apos;affiche, sans aucun bouton ni menu.
                </p>
                <div className="lg:hidden"><DesignChoices doc={doc} update={update} disabled={disabled} compact /></div>
              </div>
            ) : null}
            <div className="sticky bottom-2 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-card/95 p-2 shadow-lg backdrop-blur">
              <Button variant="outline" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>Précédent</Button>
              {step < 3 ? <Button variant="outline" onClick={() => setStep((s) => Math.min(3, s + 1))}>Suivant</Button> : null}
              <Button size="lg" className="ml-auto bg-gradient-to-r from-[#EC008C] to-[#ff3d9a] font-display text-lg uppercase tracking-wide" onClick={() => { setView("editor"); setSelected(null); }}>
                <Sparkles />Générer l&apos;affiche
              </Button>
            </div>
          </div>
          <div className={cn("min-w-0", step === 3 ? "block" : "hidden lg:block")}>
            <div className="lg:sticky lg:top-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold uppercase">Aperçu de l&apos;affiche</h2>
                <Select value={doc.design.template} onChange={(e) => update((d) => ({ ...d, design: { ...d.design, template: e.target.value as TemplateKey } }))} disabled={disabled} className="ml-auto h-8 w-auto text-xs" aria-label="Modèle">
                  {TEMPLATE_KEYS.map((k) => <option key={k} value={k}>{TEMPLATES[k].label}</option>)}
                </Select>
                <FormatSelect value={doc.design.format} onChange={(fm) => update((d) => ({ ...d, design: { ...d.design, format: fm } }))} disabled={disabled} className="h-8 w-auto text-xs" />
              </div>
              <ScaledPoster doc={doc} scene={scene} posterRef={poster} maxHeight={760} />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {/* Barre d'outils de l'éditeur */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-[#071B49] p-2 text-white">
            <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => setView("form")}><PenLine />Modifier les informations</Button>
            <span className="mx-1 hidden h-6 w-px bg-white/20 sm:block" />
            <Select value={doc.design.template} onChange={(e) => update((d) => ({ ...d, design: { ...d.design, template: e.target.value as TemplateKey } }))} disabled={disabled} className="h-8 w-auto bg-white text-xs text-[#071B49]" aria-label="Changer de modèle">
              {TEMPLATE_KEYS.map((k) => <option key={k} value={k}>Modèle {TEMPLATES[k].label}</option>)}
            </Select>
            <FormatSelect value={doc.design.format} onChange={(fm) => { setSelected(null); update((d) => ({ ...d, design: { ...d.design, format: fm } })); }} disabled={disabled} className="h-8 w-auto bg-white text-xs text-[#071B49]" />
            <span className="mx-1 hidden h-6 w-px bg-white/20 sm:block" />
            <Button size="icon" variant="ghost" className="size-8 text-white hover:bg-white/10" onClick={undo} disabled={!canUndo} aria-label="Annuler" title="Annuler (Ctrl+Z)"><Undo2 /></Button>
            <Button size="icon" variant="ghost" className="size-8 text-white hover:bg-white/10" onClick={redo} disabled={!canRedo} aria-label="Rétablir" title="Rétablir (Ctrl+Y)"><Redo2 /></Button>
            {canWrite ? (
              <>
                <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => { const maxZ = Math.max(0, ...scene.map((e) => e.z)); let id = ""; update((d) => { const r = addCustom(d, "text", f.width, f.height, maxZ); id = r.id; return r.doc; }); setSelected(id); setPanel("props"); }}><Type />Texte</Button>
                <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => { const maxZ = Math.max(0, ...scene.map((e) => e.z)); let id = ""; update((d) => { const r = addCustom(d, "shape", f.width, f.height, maxZ); id = r.id; return r.doc; }); setSelected(id); setPanel("props"); }}><Square />Forme</Button>
                <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => openPicker("photo", "photo")}><ImagePlus />Photo</Button>
                <Button size="sm" variant="ghost" className="text-white hover:bg-white/10" onClick={() => {
                  if (!window.confirm(`Réinitialiser le design du modèle « ${TEMPLATES[doc.design.template].label} » en ${FORMATS[doc.design.format].short} ? Les informations et le programme sont conservés.`)) return;
                  const key = designKey(doc.design);
                  setSelected(null);
                  update((d) => { const o = { ...d.design.overrides }; const c = { ...d.design.custom }; delete o[key]; delete c[key]; return { ...d, design: { ...d.design, overrides: o, custom: c } }; });
                }}><RotateCcw />Réinitialiser le design</Button>
              </>
            ) : null}
            <div className="ml-auto flex flex-wrap gap-1.5 [&_button]:border-white/30 [&_button]:bg-white/5 [&_button]:text-white">{exportButtons("bar")}</div>
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="min-w-0 rounded-xl border bg-[#3d4660] p-3 sm:p-5">
              <EditorCanvas scene={scene} doc={doc} width={f.width} height={f.height} selected={selected} onSelect={(id) => { setSelected(id); if (id) setPanel("props"); }} update={update} seal={seal} disabled={disabled} posterRef={poster} maxHeight={viewportH} />
            </div>
            <aside className="flex max-h-[calc(100vh-180px)] min-h-80 flex-col overflow-hidden rounded-xl border bg-card lg:sticky lg:top-4">
              <div className="grid grid-cols-3 border-b text-xs font-semibold" role="tablist">
                {([["props", SlidersHorizontal, "Propriétés"], ["layers", Layers, "Calques"], ["design", PaletteIcon, "Design"]] as const).map(([k, I, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={panel === k} onClick={() => setPanel(k)} className={cn("flex items-center justify-center gap-1.5 py-2.5", panel === k ? "border-b-2 border-fuchsia text-foreground" : "text-muted-foreground")}><I className="size-4" />{label}</button>
                ))}
              </div>
              <div className="flex-1 overflow-y-auto">
                {panel === "props" ? <PropertiesPanel el={selectedEl} doc={doc} update={update} disabled={disabled} width={f.width} height={f.height} onPickMedia={openPicker} onDelete={(id) => { update((d) => removeCustom(d, id)); setSelected(null); }} /> : null}
                {panel === "layers" ? <LayersPanel scene={scene} selected={selected} onSelect={(id) => { setSelected(id); setPanel("props"); }} update={update} disabled={disabled} /> : null}
                {panel === "design" ? (
                  <div className="flex flex-col gap-4 p-3">
                    <div>
                      <p className="mb-2 flex items-center gap-1.5 text-sm font-bold"><LayoutTemplate className="size-4" />Modèles</p>
                      <div className="grid grid-cols-2 gap-2">
                        {TEMPLATE_KEYS.map((k) => (
                          <button key={k} type="button" disabled={disabled} onClick={() => { setSelected(null); update((d) => ({ ...d, design: { ...d.design, template: k } })); }}
                            className={cn("rounded-lg border-2 p-2 text-left text-xs font-semibold", doc.design.template === k ? "border-fuchsia" : "border-border")}>{TEMPLATES[k].label}</button>
                        ))}
                      </div>
                    </div>
                    <PaletteEditor value={doc.design.palette} disabled={disabled} onChange={(palette, key) => update((d) => ({ ...d, design: { ...d.design, palette } }), key)} />
                    <MediaDesignPanel doc={doc} update={update} disabled={disabled} onPickMedia={openPicker} onUpload={onUpload} />
                  </div>
                ) : null}
              </div>
            </aside>
          </div>
        </div>
      )}

      <MediaPicker open={!!picker} kind={picker?.kind ?? "photo"} media={media} onMedia={setMedia} canWrite={canWrite}
        onPick={(ref) => { if (picker) setMediaRef(picker.bind, ref); setPicker(null); }} onClose={() => setPicker(null)} />

      {dupOpen ? (
        <div role="dialog" aria-modal="true" aria-label="Dupliquer" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setDupOpen(false)}>
          <form action={duplicateRoadmap} className="w-full max-w-md rounded-2xl bg-card p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl font-bold uppercase">Dupliquer</h2><Button type="button" size="icon" variant="ghost" onClick={() => setDupOpen(false)} aria-label="Fermer"><X /></Button></div>
            <input type="hidden" name="source_id" value={roadmap.id} />
            <label className="flex flex-col gap-1 text-sm font-medium">Pour quelle rencontre ?
              <Select name="match_id" defaultValue={matchId ?? ""}>
                <option value="">La même rencontre</option>
                {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </Select>
            </label>
            <p className="mt-2 text-xs text-muted-foreground">Le programme, les photos et le design sont copiés. Pour une autre rencontre, la date, l&apos;adversaire, le stade et l&apos;heure sont repris du calendrier.</p>
            <div className="mt-4 flex justify-between gap-2">
              <Button type="submit" formAction={deleteRoadmap} name="id" value={roadmap.id} variant="ghost" className="text-danger" onClick={(e) => { if (!window.confirm("Supprimer définitivement cette feuille de route ?")) e.preventDefault(); }}><Trash2 />Supprimer l&apos;originale</Button>
              <Button type="submit"><Copy />Créer la copie</Button>
            </div>
          </form>
        </div>
      ) : null}

      {printUrl ? <PrintSheet url={printUrl} format={doc.design.format} onDone={() => setPrintUrl(null)} /> : null}
    </div>
  );
}

/** Aperçu en temps réel, réduit à la largeur disponible (rendu identique au fichier exporté). */
function ScaledPoster({ doc, scene, posterRef, maxHeight }: { doc: RoadmapDoc; scene: ReturnType<typeof buildScene>; posterRef: React.Ref<HTMLDivElement>; maxHeight: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(560);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const f = FORMATS[doc.design.format];
  const s = Math.min(w / f.width, maxHeight / f.height);
  return (
    <div ref={box} className="w-full">
      <div className="mx-auto overflow-hidden rounded-lg shadow-2xl" style={{ width: f.width * s, height: f.height * s }}>
        <div style={{ width: f.width, height: f.height, transform: `scale(${s})`, transformOrigin: "0 0" }}>
          <Poster scene={scene} info={doc.info} items={doc.items} width={f.width} height={f.height} posterRef={posterRef} />
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-muted-foreground">Aperçu réduit · export en {f.width * f.scale} × {f.height * f.scale} px</p>
    </div>
  );
}

/** Impression : seule l'image de l'affiche est imprimée (aucun élément de l'application). */
function PrintSheet({ url, format, onDone }: { url: string; format: keyof typeof FORMATS; onDone: () => void }) {
  const f = FORMATS[format];
  const size = f.print ? `A4 ${f.width > f.height ? "landscape" : "portrait"}` : `${Math.round(f.width * 0.75)}pt ${Math.round(f.height * 0.75)}pt`;
  useEffect(() => {
    const after = () => onDone();
    window.addEventListener("afterprint", after);
    const t = setTimeout(() => window.print(), 300);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", after); };
  }, [onDone]);
  return (
    <div id="roadmap-print" className="hidden print:block">
      <style>{`@media print { @page { size: ${size}; margin: 0; } body * { visibility: hidden !important; } #roadmap-print, #roadmap-print * { visibility: visible !important; } #roadmap-print { position: fixed; inset: 0; } #roadmap-print img { width: 100%; height: 100%; object-fit: contain; } }`}</style>
      <img src={url} alt="Feuille de route" />
    </div>
  );
}
