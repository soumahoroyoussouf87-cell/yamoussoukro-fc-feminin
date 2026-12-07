"use client";

import { useState } from "react";
import { FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { weekReport } from "@/lib/training/actions";
import { downloadBlob } from "../raster";

/** Télécharge le rapport complet de la semaine : programme + fiche complète de chaque séance (PDF). */
export function WeekReportButton({ monday }: { monday: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await weekReport(monday);
      if (!r.ok) throw new Error(r.error);
      const [{ pdf }, mod] = await Promise.all([import("@react-pdf/renderer"), import("./sheet-pdf")]);
      const origin = window.location.origin;
      mod.registerFonts(origin);
      const blob = await pdf(<mod.WeekReportDocument sheets={r.sheets} week={{ monday: r.monday, rows: r.rows }} size="A4" origin={origin} />).toBlob();
      downloadBlob(blob, `rapport-semaine-${r.monday}.pdf`);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Export impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" variant="outline" onClick={run} disabled={busy} title="Programme de la semaine + fiche complète de chaque séance, avec les schémas">
        {busy ? <Loader2 className="animate-spin" /> : <FileText />}
        {busy ? "Préparation du PDF…" : "PDF de la semaine"}
      </Button>
      {error ? <span role="alert" className="text-xs text-destructive">{error}</span> : null}
    </span>
  );
}
