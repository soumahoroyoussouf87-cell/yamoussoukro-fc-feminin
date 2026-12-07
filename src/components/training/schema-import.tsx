"use client";

/**
 * Import d'un schéma dans le tableau tactique :
 *  - image ou photo (PNG, JPEG, WebP, collage depuis le presse-papiers),
 *  - page d'un PDF (fiche envoyée par le staff),
 *  - schéma déjà enregistré (bibliothèque ou autre exercice),
 *  - fichier de données (.json) exporté par la plateforme.
 * L'image est recadrée puis compressée dans le navigateur : elle devient le fond du tableau,
 * sur lequel on peut continuer à dessiner.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, FileJson, FileText, Image as ImageIcon, Library, Loader2, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getDiagramData, listDiagramsForPick } from "@/lib/training/actions";
import { MAX_BG_CHARS, buildShapes, diagramSize, parseDiagram, type Background, type Diagram } from "@/lib/training/diagram";
import { cn } from "@/lib/utils";
import { Shapes } from "./shape-svg";

type Rect = { x: number; y: number; w: number; h: number }; // fractions de l'image (0 à 1)
type Step =
  | { s: "choose" }
  | { s: "loading"; text: string }
  | { s: "pages"; pages: string[]; file: File }
  | { s: "crop"; src: string; w: number; h: number }
  | { s: "library" };

export type ImportResult =
  | { kind: "image"; bg: Background }
  | { kind: "diagram"; data: Diagram; title: string; replace: boolean };

type Props = {
  onClose: () => void;
  onDone: (r: ImportResult) => void;
  /** Image déjà jointe à l'exercice (ancien import), proposée comme source. */
  legacyImage?: string | null;
  /** Fichier de données (.json) : géré par le tableau. */
  onJson?: (f: File) => void;
};

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };

export function SchemaImportDialog({ onClose, onDone, legacyImage, onJson }: Props) {
  const [step, setStep] = useState<Step>({ s: "choose" });
  const [err, setErr] = useState<string | null>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const jsonRef = useRef<HTMLInputElement>(null);

  const fromBlob = useCallback(async (b: Blob) => {
    setErr(null);
    setStep({ s: "loading", text: "Lecture de l'image…" });
    try {
      const { src, w, h } = await loadForCrop(b);
      setStep({ s: "crop", src, w, h });
    } catch {
      setErr("Image illisible. Essaie un fichier PNG ou JPEG.");
      setStep({ s: "choose" });
    }
  }, []);

  const fromPdf = useCallback(async (f: File) => {
    setErr(null);
    setStep({ s: "loading", text: "Lecture du PDF…" });
    try {
      const pages = await pdfThumbnails(f);
      if (pages.length === 1) {
        setStep({ s: "loading", text: "Préparation de la page…" });
        await fromBlob(await pdfPage(f, 1));
      } else setStep({ s: "pages", pages, file: f });
    } catch {
      setErr("PDF illisible ou protégé.");
      setStep({ s: "choose" });
    }
  }, [fromBlob]);

  const onFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 25 * 1024 * 1024) return setErr("Fichier trop volumineux (25 Mo maximum).");
    if (f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")) void fromPdf(f);
    else if (f.type.startsWith("image/")) void fromBlob(f);
    else setErr("Format non pris en charge : image (PNG, JPEG, WebP) ou PDF.");
  };

  // Coller une capture d'écran (Ctrl+V) directement dans la fenêtre.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/") || x.type === "application/pdf");
      if (f) { e.preventDefault(); onFile(f); }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("paste", onPaste); window.removeEventListener("keydown", onKey); };
  });

  return (
    <div role="dialog" aria-modal="true" aria-label="Importer un schéma" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex max-h-[95vh] w-full max-w-3xl flex-col gap-3 overflow-y-auto rounded-t-xl bg-background p-4 shadow-xl sm:rounded-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          {step.s !== "choose" && step.s !== "loading" ? <Button type="button" size="sm" variant="ghost" onClick={() => setStep({ s: "choose" })} aria-label="Retour"><ArrowLeft /></Button> : null}
          <h2 className="flex-1 text-base font-bold">
            {step.s === "pages" ? "Choisis la page du PDF" : step.s === "crop" ? "Recadre le schéma" : step.s === "library" ? "Reprendre un schéma existant" : "Importer un schéma"}
          </h2>
          <Button type="button" size="sm" variant="ghost" onClick={onClose} aria-label="Fermer"><X /></Button>
        </div>

        {step.s === "choose" ? (
          <>
            <p className="text-sm text-muted-foreground">Le schéma importé devient le fond du tableau : tu peux ensuite ajouter des joueuses, des flèches, des zones… par-dessus. Il apparaît dans les PDF de la fiche et de la semaine.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <SourceBtn icon={<ImageIcon />} title="Image ou photo" text="PNG, JPEG ou WebP : capture, photo d'un schéma dessiné, image reçue sur WhatsApp." onClick={() => imgRef.current?.click()} />
              <SourceBtn icon={<FileText />} title="Page d'un PDF" text="Fiche envoyée par le staff : choisis la page puis recadre le schéma." onClick={() => pdfRef.current?.click()} />
              <SourceBtn icon={<Library />} title="Schéma existant" text="Un schéma de la bibliothèque ou d'un autre exercice." onClick={() => setStep({ s: "library" })} />
              {legacyImage ? (
                <SourceBtn icon={<ImageIcon />} title="Image de l'exercice" text="L'image déjà jointe à cet exercice." onClick={() => void fetch(legacyImage).then((r) => { if (!r.ok) throw new Error(); return r.blob(); }).then(fromBlob).catch(() => setErr("Image de l'exercice introuvable."))} />
              ) : onJson ? (
                <SourceBtn icon={<FileJson />} title="Fichier de données (.json)" text="Schéma exporté depuis la plateforme (bouton « Données »)." onClick={() => jsonRef.current?.click()} />
              ) : null}
            </div>
            {legacyImage && onJson ? <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => jsonRef.current?.click()}><FileJson />Fichier de données (.json)</Button> : null}
            <p className="text-xs text-muted-foreground">Astuce : tu peux aussi coller une capture d&apos;écran avec Ctrl+V.</p>
            <input ref={imgRef} type="file" accept="image/png,image/jpeg,image/webp,image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={pdfRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={jsonRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f && onJson) { onJson(f); onClose(); } }} />
          </>
        ) : null}

        {step.s === "loading" ? <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />{step.text}</p> : null}

        {step.s === "pages" ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {step.pages.map((src, k) => (
              <button key={k} type="button" className="flex flex-col items-center gap-1 rounded-lg border p-2 hover:border-primary hover:bg-accent"
                onClick={() => { setStep({ s: "loading", text: `Préparation de la page ${k + 1}…` }); void pdfPage(step.file, k + 1).then(fromBlob).catch(() => { setErr("Page illisible."); setStep({ s: "choose" }); }); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={`Page ${k + 1}`} className="w-full rounded border bg-white" />
                <span className="text-xs font-semibold">Page {k + 1}</span>
              </button>
            ))}
          </div>
        ) : null}

        {step.s === "crop" ? (
          <Cropper src={step.src} w={step.w} h={step.h} onCancel={() => setStep({ s: "choose" })}
            onDone={async (r) => {
              setStep({ s: "loading", text: "Compression de l'image…" });
              try { onDone({ kind: "image", bg: await compress(step.src, step.w, step.h, r) }); onClose(); }
              catch { setErr("Compression impossible."); setStep({ s: "choose" }); }
            }} />
        ) : null}

        {step.s === "library" ? <LibraryPicker onPick={(data, title, replace) => { onDone({ kind: "diagram", data, title, replace }); onClose(); }} /> : null}

        {err ? <p role="alert" className="text-sm font-medium text-danger">{err}</p> : null}
      </div>
    </div>
  );
}

function SourceBtn({ icon, title, text, onClick }: { icon: React.ReactNode; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex items-start gap-3 rounded-lg border p-3 text-left hover:border-primary hover:bg-accent [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-primary-text">
      {icon}
      <span><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-muted-foreground">{text}</span></span>
    </button>
  );
}

// ------------------------------------------------------------------ Recadrage
function Cropper({ src, w, h, onDone, onCancel }: { src: string; w: number; h: number; onDone: (r: Rect) => void; onCancel: () => void }) {
  const [r, setR] = useState<Rect>(FULL);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "new" | "move" | "size"; start: { x: number; y: number }; orig: Rect } | null>(null);
  const at = (e: React.PointerEvent) => {
    const b = box.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
  };
  const down = (e: React.PointerEvent, asked: "new" | "move" | "size") => {
    e.stopPropagation();
    // Cadre sur toute l'image : un glissé dessine une nouvelle sélection.
    const mode = asked === "move" && r.w > 0.97 && r.h > 0.97 ? "new" : asked;
    e.preventDefault();
    box.current!.setPointerCapture(e.pointerId);
    const p = at(e);
    drag.current = { mode, start: p, orig: r };
    if (mode === "new") setR({ x: p.x, y: p.y, w: 0, h: 0 });
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = at(e);
    if (d.mode === "new") setR({ x: Math.min(p.x, d.start.x), y: Math.min(p.y, d.start.y), w: Math.abs(p.x - d.start.x), h: Math.abs(p.y - d.start.y) });
    else if (d.mode === "move") {
      const x = clamp(d.orig.x + p.x - d.start.x, 0, 1 - d.orig.w), y = clamp(d.orig.y + p.y - d.start.y, 0, 1 - d.orig.h);
      setR({ ...d.orig, x, y });
    } else setR({ ...d.orig, w: Math.max(0.03, p.x - d.orig.x), h: Math.max(0.03, p.y - d.orig.y) });
  };
  const up = () => {
    if (drag.current?.mode === "new" && (r.w < 0.03 || r.h < 0.03)) setR(FULL);
    drag.current = null;
  };
  const px = (v: number, total: number) => Math.round(v * total);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">Fais glisser sur l&apos;image pour ne garder que le schéma. Déplace le cadre ou tire son coin rose pour l&apos;ajuster.</p>
      <div className="flex justify-center rounded-lg bg-muted p-2">
        <div ref={box} className="relative touch-none select-none" style={{ aspectRatio: `${w} / ${h}`, width: `min(100%, calc(60vh * ${w / h}))` }}
          onPointerDown={(e) => down(e, "new")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Image à recadrer" className="pointer-events-none absolute inset-0 size-full" draggable={false} />
          <div className="pointer-events-none absolute inset-0 bg-black/45" style={{ clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${r.x * 100}% ${r.y * 100}%, ${r.x * 100}% ${(r.y + r.h) * 100}%, ${(r.x + r.w) * 100}% ${(r.y + r.h) * 100}%, ${(r.x + r.w) * 100}% ${r.y * 100}%, ${r.x * 100}% ${r.y * 100}%)`, clipRule: "evenodd" }} />
          <div className="absolute cursor-move border-2 border-primary" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} onPointerDown={(e) => down(e, "move")}>
            <span className="absolute -bottom-2.5 -right-2.5 size-5 cursor-nwse-resize rounded-sm border-2 border-primary bg-white" onPointerDown={(e) => down(e, "size")} aria-label="Agrandir ou réduire le cadre" />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={r.w < 0.03 || r.h < 0.03} onClick={() => onDone(r)}><Check />Utiliser comme schéma</Button>
        <Button type="button" variant="outline" onClick={() => setR(FULL)}><Maximize2 />Toute l&apos;image</Button>
        <Button type="button" variant="ghost" onClick={onCancel}>Choisir un autre fichier</Button>
        <span className="text-xs text-muted-foreground">{px(r.w, w)} × {px(r.h, h)} px</span>
      </div>
    </div>
  );
}

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));

// ------------------------------------------------------------------ Bibliothèque
type PickRow = { id: string; title: string; updated_at: string; preview: unknown; hasImage: boolean };
function LibraryPicker({ onPick }: { onPick: (d: Diagram, title: string, replace: boolean) => void }) {
  const [rows, setRows] = useState<PickRow[] | null>(null);
  const [q, setQ] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { void listDiagramsForPick().then((r) => (r.ok ? setRows(r.rows) : setErr(r.error))); }, []);
  const pick = async (id: string) => {
    setBusy(id);
    const r = await getDiagramData(id);
    setBusy(null);
    const d = r.ok ? parseDiagram(r.data) : null;
    if (!r.ok || !d) return setErr(r.ok ? "Ce schéma ne peut pas être repris." : r.error);
    onPick(d, r.title, true);
  };
  if (err) return <p className="text-sm text-danger">{err}</p>;
  if (!rows) return <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Chargement des schémas…</p>;
  const shown = rows.filter((r) => r.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">Le schéma choisi est copié dans ce tableau : l&apos;original n&apos;est pas modifié. Pense à enregistrer ensuite.</p>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un schéma…" className="h-9 rounded-md border bg-transparent px-3 text-sm" aria-label="Rechercher un schéma" />
      {!shown.length ? <p className="text-sm text-muted-foreground">Aucun schéma.</p> : null}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {shown.map((r) => {
          const d = parseDiagram(r.preview);
          const size = d ? diagramSize(d) : null;
          return (
            <button key={r.id} type="button" disabled={!!busy} onClick={() => void pick(r.id)} className={cn("flex flex-col gap-1 rounded-lg border p-2 text-left hover:border-primary hover:bg-accent", busy === r.id && "opacity-60")}>
              <span className="relative block overflow-hidden rounded border bg-white">
                {d && size && !r.hasImage ? <svg viewBox={`0 0 ${size.w} ${size.h}`} className="block h-auto w-full" aria-hidden><Shapes shapes={buildShapes(d)} /></svg>
                  : <span className="flex aspect-[4/3] items-center justify-center text-xs text-muted-foreground"><ImageIcon className="mr-1 size-4" />Schéma importé</span>}
                {busy === r.id ? <Loader2 className="absolute right-1 top-1 size-4 animate-spin" /> : null}
              </span>
              <span className="line-clamp-2 text-xs font-semibold">{r.title}</span>
              <span className="text-[11px] text-muted-foreground">{new Date(r.updated_at).toLocaleDateString("fr-FR")}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Images
function loadImg(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("image")); i.src = src; });
}

/** Image source réduite à 2400 px pour l'écran de recadrage. */
async function loadForCrop(b: Blob) {
  const url = URL.createObjectURL(b);
  try {
    const img = await loadImg(url);
    const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return { src: c.toDataURL("image/png"), w, h };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Découpe puis compresse en JPEG jusqu'à tenir dans la limite de la base. */
async function compress(src: string, w: number, h: number, r: Rect): Promise<Background> {
  const img = await loadImg(src);
  const sx = Math.round(r.x * w), sy = Math.round(r.y * h);
  const sw = Math.max(1, Math.round(r.w * w)), sh = Math.max(1, Math.round(r.h * h));
  let side = 1600;
  for (let attempt = 0; attempt < 8; attempt++) {
    const k = Math.min(1, side / Math.max(sw, sh));
    const cw = Math.max(1, Math.round(sw * k)), ch = Math.max(1, Math.round(sh * k));
    const c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, cw, ch);
    for (const q of [0.86, 0.76, 0.66]) {
      const data = c.toDataURL("image/jpeg", q);
      if (data.length <= MAX_BG_CHARS) return { src: data, w: cw, h: ch, opacity: 1 };
    }
    side = Math.round(side * 0.8);
  }
  throw new Error("trop lourd");
}

// ------------------------------------------------------------------ PDF (pdf.js)
async function openPdf(f: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  return pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) });
}

type PdfDoc = Awaited<Awaited<ReturnType<typeof openPdf>>["promise"]>;
async function renderPage(doc: PdfDoc, n: number, maxSide: number) {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: maxSide / Math.max(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, canvas, viewport }).promise;
  page.cleanup();
  return canvas;
}

async function pdfThumbnails(f: File) {
  const task = await openPdf(f);
  const doc = await task.promise;
  try {
    const out: string[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, 24); n++) out.push((await renderPage(doc, n, 360)).toDataURL("image/jpeg", 0.7));
    return out;
  } finally {
    await task.destroy();
  }
}

async function pdfPage(f: File, n: number) {
  const task = await openPdf(f);
  const doc = await task.promise;
  try {
    const c = await renderPage(doc, n, 2400);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("page"))), "image/png"));
  } finally {
    await task.destroy();
  }
}
