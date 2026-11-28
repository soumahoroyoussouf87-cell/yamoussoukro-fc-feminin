/**
 * Montage MP4 d'une playlist, fabriqué DANS LE NAVIGATEUR à partir des fichiers d'origine
 * choisis sur l'ordinateur (ffmpeg.wasm servi par le site). Aucun envoi de fichier, aucun
 * téléchargement depuis YouTube : seuls les repères (début / fin, annotations) viennent de la plateforme.
 */
import type { FFmpeg } from "@ffmpeg/ffmpeg";
import type { Shape } from "./drawing";
import { formatTime } from "./youtube";

export type MontageClip = {
  id: string; videoId: string; title: string; start_s: number; end_s: number; color: string; qualification: string;
  players: string[]; note: string | null; fact: string | null; interpretation: string | null;
  annotations: { at_s: number; caption: string | null; drawing: Shape[] }[];
};
export type MontageOptions = {
  height: 720 | 480; openingCard: boolean; clipCards: boolean; freezeAnnotations: boolean; staffText: boolean;
  cardSeconds: number; freezeSeconds: number;
};
export type MontagePlan = { kind: "card" | "clip" | "freeze"; label: string; seconds: number }[];

const FPS = 25;
const dims = (h: 720 | 480) => ({ w: h === 720 ? 1280 : 854, h });

/** Étapes du montage (pour l'aperçu et la barre de progression). */
export function planMontage(title: string, clips: MontageClip[], o: MontageOptions): MontagePlan {
  const plan: MontagePlan = [];
  if (o.openingCard) plan.push({ kind: "card", label: `Carton « ${title} »`, seconds: o.cardSeconds });
  for (const c of clips) {
    if (o.clipCards) plan.push({ kind: "card", label: `Carton « ${c.title} »`, seconds: o.cardSeconds });
    const stops = o.freezeAnnotations ? annotationsIn(c) : [];
    let from = c.start_s;
    for (const a of stops) {
      if (a.at_s > from + 0.2) plan.push({ kind: "clip", label: `${c.title} ${formatTime(from)} → ${formatTime(a.at_s)}`, seconds: a.at_s - from });
      plan.push({ kind: "freeze", label: `Arrêt sur image ${formatTime(a.at_s)}`, seconds: o.freezeSeconds });
      from = a.at_s;
    }
    if (c.end_s > from + 0.2) plan.push({ kind: "clip", label: `${c.title} ${formatTime(from)} → ${formatTime(c.end_s)}`, seconds: c.end_s - from });
  }
  return plan;
}
const annotationsIn = (c: MontageClip) => c.annotations.filter((a) => a.at_s >= c.start_s && a.at_s <= c.end_s).sort((a, b) => a.at_s - b.at_s);

// ----------------------------------------------------------------- Images (cartons, arrêts sur image)
async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}
async function toPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error("Image impossible"))), "image/png"));
  return new Uint8Array(await blob.arrayBuffer());
}
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const t = line ? `${line} ${word}` : word;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = word; } else line = t;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Carton aux couleurs du club : logo officiel (non retouché), surtitre, titre, lignes de texte. */
async function renderCard(h: 720 | 480, eyebrow: string, title: string, lines: string[], accent: string): Promise<Uint8Array> {
  const { w } = dims(h);
  const s = h / 720;
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#07162e"; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, 14 * s, h);
  ctx.fillStyle = "#ff0068"; ctx.fillRect(0, h - 8 * s, w, 8 * s);
  try {
    const logo = await loadImage("/brand/logo-officiel-yfc.png");
    const lh = 110 * s, lw = (logo.width / logo.height) * lh;
    ctx.drawImage(logo, w - lw - 48 * s, 40 * s, lw, lh);
  } catch { /* logo facultatif */ }
  const x = 80 * s;
  let y = 250 * s;
  ctx.fillStyle = "#ff5c9d";
  ctx.font = `600 ${26 * s}px system-ui, sans-serif`;
  ctx.fillText(eyebrow.toUpperCase(), x, y);
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${58 * s}px system-ui, sans-serif`;
  for (const l of wrap(ctx, title, w - 2 * x).slice(0, 3)) { y += 68 * s; ctx.fillText(l, x, y); }
  ctx.font = `400 ${28 * s}px system-ui, sans-serif`;
  ctx.fillStyle = "#dbe4f3";
  y += 24 * s;
  for (const l of lines.flatMap((t) => wrap(ctx, t, w - 2 * x)).slice(0, 7)) { y += 40 * s; ctx.fillText(l, x, y); }
  return toPng(cv);
}

/** Image extraite + dessin + texte de l'annotation. */
async function renderFreeze(frame: Uint8Array, h: 720 | 480, a: { caption: string | null; drawing: Shape[] }): Promise<Uint8Array> {
  const { w } = dims(h);
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  const url = URL.createObjectURL(new Blob([frame as BlobPart], { type: "image/png" }));
  try { ctx.drawImage(await loadImage(url), 0, 0, w, h); } finally { URL.revokeObjectURL(url); }
  const lw = Math.max(3, 5 * (h / 562.5));
  for (const sh of a.drawing) {
    ctx.strokeStyle = sh.c; ctx.fillStyle = sh.c; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round";
    const P = sh.p.map(([px, py]) => [px * w, py * h] as const);
    ctx.setLineDash(sh.t === "line" ? [lw * 3, lw * 2] : []);
    ctx.beginPath();
    if (sh.t === "circle") {
      const [[cx, cy], [ex, ey]] = P;
      ctx.ellipse(cx, cy, Math.max(1, Math.abs(ex - cx)), Math.max(1, Math.abs(ey - cy)), 0, 0, Math.PI * 2);
      ctx.stroke();
      continue;
    }
    P.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.stroke();
    if (sh.t === "arrow") {
      const [[x1, y1], [x2, y2]] = [P[P.length - 2], P[P.length - 1]];
      const ang = Math.atan2(y2 - y1, x2 - x1), L = lw * 4.5;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - L * Math.cos(ang - 0.45), y2 - L * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - L * Math.cos(ang + 0.45), y2 - L * Math.sin(ang + 0.45));
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.setLineDash([]);
  if (a.caption) {
    const s = h / 720;
    ctx.font = `700 ${30 * s}px system-ui, sans-serif`;
    const lines = wrap(ctx, a.caption, w - 120 * s).slice(0, 3);
    const boxH = (lines.length * 40 + 24) * s;
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(40 * s, h - boxH - 30 * s, w - 80 * s, boxH);
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "center";
    lines.forEach((l, i) => ctx.fillText(l, w / 2, h - boxH - 30 * s + (i + 1) * 40 * s));
    ctx.textAlign = "start";
  }
  return toPng(cv);
}

// ----------------------------------------------------------------- Moteur
let engine: Promise<FFmpeg> | null = null;
export function loadEngine(): Promise<FFmpeg> {
  engine ??= (async () => {
    // Chargé tel quel depuis /ffmpeg (copié de node_modules à la construction) : le bundler ne gère pas son worker.
    const { FFmpeg } = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ "/ffmpeg/index.js" as string)) as typeof import("@ffmpeg/ffmpeg");
    const ff = new FFmpeg();
    await ff.load({ coreURL: "/ffmpeg/ffmpeg-core.js", wasmURL: "/ffmpeg/ffmpeg-core.wasm", classWorkerURL: `${window.location.origin}/ffmpeg/worker.js` });
    return ff;
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

const ENC = ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", "-r", String(FPS), "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2"];
const fit = (w: number, h: number) => `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=${FPS}`;

async function run(ff: FFmpeg, args: string[]) {
  const code = await ff.exec(args);
  if (code !== 0) throw new Error(`Étape de montage échouée (${code}).`);
}

export type Progress = { step: number; total: number; label: string; ratio: number };

/**
 * Fabrique le MP4. `files` associe chaque vidéo de la plateforme au fichier d'origine choisi.
 * Les fichiers sont montés en lecture seule (WORKERFS) : un match de plusieurs Go n'est pas chargé en mémoire.
 */
export async function buildMontage(args: {
  title: string; description: string | null; clips: MontageClip[]; files: Map<string, File>; options: MontageOptions;
  onProgress: (p: Progress) => void; signal?: AbortSignal;
}): Promise<Blob> {
  const { title, description, clips, files, options: o, onProgress, signal } = args;
  const ff = await loadEngine();
  const { w, h } = dims(o.height);
  const plan = planMontage(title, clips, o);
  let step = 0;
  let current = "";
  const onProg = ({ progress }: { progress: number }) => onProgress({ step, total: plan.length, label: current, ratio: Math.min(1, Math.max(0, progress)) });
  ff.on("progress", onProg);
  const logs: string[] = [];
  const onLog = ({ message }: { message: string }) => { logs.push(message); if (logs.length > 400) logs.shift(); };
  ff.on("log", onLog);
  const segs: string[] = [];
  const mounted: string[] = [];
  const tick = (label: string) => { if (signal?.aborted) throw new DOMException("Montage annulé", "AbortError"); current = label; onProgress({ step, total: plan.length, label, ratio: 0 }); };
  const done = () => { step += 1; };

  const still = async (png: Uint8Array, seconds: number, label: string) => {
    tick(label);
    const n = segs.length;
    await ff.writeFile(`img${n}.png`, png);
    await run(ff, ["-loop", "1", "-framerate", String(FPS), "-t", seconds.toFixed(2), "-i", `img${n}.png`, "-f", "lavfi", "-t", seconds.toFixed(2), "-i", "anullsrc=r=44100:cl=stereo",
      "-vf", fit(w, h), ...ENC, "-shortest", `seg${n}.mp4`]);
    await ff.deleteFile(`img${n}.png`);
    segs.push(`seg${n}.mp4`); done();
  };

  try {
    // Fichiers d'origine montés en lecture seule ; présence d'une piste son relevée une fois.
    const paths = new Map<string, string>();
    const hasAudio = new Map<string, boolean>();
    for (const [vid, file] of files) {
      const dir = `/src${mounted.length}`;
      await ff.createDir(dir);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await ff.mount("WORKERFS" as any, { files: [file] }, dir);
      mounted.push(dir);
      const p = `${dir}/${file.name}`;
      paths.set(vid, p);
      logs.length = 0;
      await ff.exec(["-hide_banner", "-i", p]);
      hasAudio.set(vid, logs.some((l) => /Stream #.*Audio:/.test(l)));
    }

    if (o.openingCard) {
      await still(await renderCard(o.height, "Séance vidéo · Yamoussoukro FC Féminin", title, [description ?? "", `${clips.length} séquence${clips.length > 1 ? "s" : ""}`].filter(Boolean), "#ff0068"), o.cardSeconds, `Carton « ${title} »`);
    }
    for (const [i, c] of clips.entries()) {
      const src = paths.get(c.videoId);
      if (!src) throw new Error(`Fichier d'origine manquant pour « ${c.title} ».`);
      if (o.clipCards) {
        const lines = [
          c.players.length ? c.players.join(", ") : "",
          c.note ? `Message : ${c.note}` : "",
          o.staffText && c.fact ? `Fait : ${c.fact}` : "",
          o.staffText && c.interpretation ? `Lecture : ${c.interpretation}` : "",
        ].filter(Boolean);
        await still(await renderCard(o.height, `Séquence ${i + 1} / ${clips.length}`, c.title, lines, c.color), o.cardSeconds, `Carton « ${c.title} »`);
      }
      const cut = async (from: number, to: number) => {
        tick(`${c.title} ${formatTime(from)} → ${formatTime(to)}`);
        const n = segs.length;
        const audio = hasAudio.get(c.videoId);
        await run(ff, [
          "-ss", from.toFixed(2), "-t", (to - from).toFixed(2), "-i", src,
          ...(audio ? [] : ["-f", "lavfi", "-t", (to - from).toFixed(2), "-i", "anullsrc=r=44100:cl=stereo"]),
          "-map", "0:v:0", "-map", audio ? "0:a:0" : "1:a:0", "-vf", fit(w, h), ...ENC, "-shortest", `seg${n}.mp4`,
        ]);
        segs.push(`seg${n}.mp4`); done();
      };
      let from = c.start_s;
      for (const a of o.freezeAnnotations ? annotationsIn(c) : []) {
        if (a.at_s > from + 0.2) await cut(from, a.at_s);
        tick(`Arrêt sur image ${formatTime(a.at_s)}`);
        await run(ff, ["-ss", a.at_s.toFixed(2), "-i", src, "-frames:v", "1", "-vf", fit(w, h), "frame.png"]);
        const frame = (await ff.readFile("frame.png")) as Uint8Array;
        await ff.deleteFile("frame.png");
        await still(await renderFreeze(frame, o.height, a), o.freezeSeconds, `Arrêt sur image ${formatTime(a.at_s)}`);
        from = a.at_s;
      }
      if (c.end_s > from + 0.2) await cut(from, c.end_s);
    }

    tick("Assemblage final");
    await ff.writeFile("list.txt", segs.map((s) => `file '${s}'`).join("\n"));
    await run(ff, ["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "-movflags", "+faststart", "montage.mp4"]);
    const data = (await ff.readFile("montage.mp4")) as Uint8Array;
    onProgress({ step: plan.length, total: plan.length, label: "Terminé", ratio: 1 });
    return new Blob([data as BlobPart], { type: "video/mp4" });
  } finally {
    ff.off("progress", onProg);
    ff.off("log", onLog);
    for (const f of [...segs, "list.txt", "montage.mp4", "frame.png"]) await ff.deleteFile(f).catch(() => {});
    for (const d of mounted) { await ff.unmount(d).catch(() => {}); await ff.deleteDir(d).catch(() => {}); }
  }
}

