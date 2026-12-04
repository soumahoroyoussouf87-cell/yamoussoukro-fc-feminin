"use client";

import { useState } from "react";
import { Download, Printer } from "lucide-react";
import { toJpeg, toPng } from "html-to-image";
import { Button } from "@/components/ui/button";

/** Barre d'outils des documents : impression / PDF (navigateur) et export en image (PNG ou JPEG). */
export function PrintToolbar({ filename, landscape = false }: { filename: string; landscape?: boolean }) {
  const [busy, setBusy] = useState<"png" | "jpeg" | null>(null);
  async function exportImage(format: "png" | "jpeg") {
    const el = document.getElementById("document");
    if (!el) return;
    setBusy(format);
    try {
      // La feuille est centrée à l'écran (marge auto) : on neutralise marge et ombre pour l'image.
      const options = { pixelRatio: 2, backgroundColor: "#ffffff", style: { margin: "0", boxShadow: "none" } };
      const url = format === "png" ? await toPng(el, options) : await toJpeg(el, { ...options, quality: 0.95 });
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filename}.${format === "png" ? "png" : "jpg"}`;
      a.click();
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="no-print sticky top-0 z-10 mb-4 flex flex-wrap items-center justify-center gap-2 bg-[#07162E] p-3 text-white">
      {landscape ? <style>{"@media print { @page { size: A4 landscape; } }"}</style> : null}
      <Button onClick={() => window.print()}><Printer />Imprimer / Enregistrer en PDF</Button>
      <Button variant="secondary" onClick={() => exportImage("jpeg")} disabled={busy !== null}><Download />{busy === "jpeg" ? "Export…" : "Exporter en JPEG"}</Button>
      <Button variant="secondary" onClick={() => exportImage("png")} disabled={busy !== null}><Download />{busy === "png" ? "Export…" : "Exporter en PNG"}</Button>
      <Button variant="ghost" className="text-white hover:bg-white/10" onClick={() => window.close()}>Fermer</Button>
      <p className="w-full text-center text-xs text-white/60">Pour un PDF : « Imprimer » puis choisissez « Enregistrer au format PDF » comme imprimante.</p>
    </div>
  );
}
