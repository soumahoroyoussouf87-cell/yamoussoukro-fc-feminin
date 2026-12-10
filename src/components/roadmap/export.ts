"use client";

import { toJpeg, toPng } from "html-to-image";

/** Attend polices et images avant la capture (sinon l'export peut être incomplet). */
async function ready(node: HTMLElement) {
  await document.fonts.ready;
  // Textes ajustés à leur cadre avec les polices définitives (même rendu que l'aperçu).
  window.dispatchEvent(new Event("roadmap-refit"));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await Promise.all(Array.from(node.querySelectorAll("img")).map((i) => (i.complete && i.naturalWidth ? Promise.resolve() : i.decode().catch(() => undefined))));
}

/**
 * Capture l'affiche (nœud à taille réelle) en image. Seul le nœud de l'affiche est
 * capturé : aucun bouton, menu ni élément de l'application n'apparaît dans le fichier.
 */
export async function renderPoster(node: HTMLElement, width: number, height: number, kind: "png" | "jpeg", pixelRatio: number, quality = 0.95): Promise<string> {
  await ready(node);
  const opts = { width, height, cacheBust: false, style: { transform: "none", margin: "0" }, backgroundColor: "#071B49" };
  // Premiers rendus à blanc : certains navigateurs (Safari) n'intègrent les images qu'au second passage.
  await toPng(node, { ...opts, pixelRatio: 0.1 });
  await toPng(node, { ...opts, pixelRatio: 0.1 });
  return kind === "png" ? toPng(node, { ...opts, pixelRatio }) : toJpeg(node, { ...opts, pixelRatio, quality });
}

export async function thumbnailOf(node: HTMLElement, width: number, height: number) {
  await ready(node);
  const ratio = 360 / Math.max(width, height);
  return toJpeg(node, { width, height, pixelRatio: ratio, quality: 0.78, cacheBust: false, style: { transform: "none" }, backgroundColor: "#071B49" });
}

export async function dataUrlToBlob(url: string) {
  return (await fetch(url)).blob();
}

/**
 * PDF d'une page contenant l'image JPEG de l'affiche (pleine page, sans marge).
 * Taille de page en points (1 pt = 1/72 pouce) : A4 pour les formats A4, sinon
 * taille du visuel à 96 ppp.
 */
export async function jpegToPdf(jpegDataUrl: string, imgW: number, imgH: number, pageW: number, pageH: number): Promise<Blob> {
  const bin = atob(jpegDataUrl.split(",")[1]);
  const img = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) img[i] = bin.charCodeAt(i);
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: Uint8Array | string) => {
    const b = typeof chunk === "string" ? enc.encode(chunk) : chunk;
    parts.push(b);
    length += b.length;
  };
  const obj = (n: number, body: string) => { offsets[n] = length; push(`${n} 0 obj\n${body}\nendobj\n`); };
  const W = pageW.toFixed(2), H = pageH.toFixed(2);
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  offsets[4] = length;
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`);
  push(img);
  push("\nendstream\nendobj\n");
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  const xref = length;
  let table = "xref\n0 6\n0000000000 65535 f \n";
  for (let n = 1; n <= 5; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
  push(`${table}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}

/** Réduit une photo trop grande avant l'envoi (mêmes pixels, simplement redimensionnés ; aucune retouche). */
export async function prepareUpload(file: File, kind: "photo" | "logo" | "arriere_plan"): Promise<{ file: File; width: number; height: number }> {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return { file, width: 0, height: 0 };
  const max = kind === "logo" ? 1400 : 3200;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size <= 9.5 * 1024 * 1024) {
    const out = { file, width: bmp.width, height: bmp.height };
    bmp.close();
    return out;
  }
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const png = kind === "logo" && file.type === "image/png";
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Conversion impossible"))), png ? "image/png" : "image/jpeg", 0.92));
  const name = file.name.replace(/\.[a-z0-9]+$/i, png ? ".png" : ".jpg");
  return { file: new File([blob], name, { type: blob.type }), width: w, height: h };
}
