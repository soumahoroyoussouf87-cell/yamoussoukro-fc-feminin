"use client";

import { useLayoutEffect } from "react";

/**
 * Réduit le contenu de `#document .fit-body` (CSS zoom) pour qu'il tienne dans la
 * hauteur fixe de la feuille A4. Ne fait rien si le contenu tient déjà.
 */
export function FitToPage({ min = 0.6 }: { min?: number }) {
  useLayoutEffect(() => {
    const fit = () => {
      const sheet = document.getElementById("document");
      const body = sheet?.querySelector<HTMLElement>(".fit-body");
      if (!sheet || !body) return;
      body.style.zoom = "1";
      const cs = getComputedStyle(sheet);
      const available = sheet.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const needed = body.scrollHeight;
      if (needed > available + 1) body.style.zoom = String(Math.max(min, Math.floor((available / needed) * 1000) / 1000));
    };
    fit();
    void document.fonts?.ready.then(fit);
    window.addEventListener("load", fit);
    return () => window.removeEventListener("load", fit);
  }, [min]);
  return null;
}
