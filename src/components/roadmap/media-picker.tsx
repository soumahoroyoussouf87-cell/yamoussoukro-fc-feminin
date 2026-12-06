"use client";
/* eslint-disable @next/next/no-img-element */

import { useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { mediaUrl, type MediaRef } from "@/lib/roadmap/model";
import type { MediaOption } from "@/lib/roadmap/data";
import { deleteRoadmapMedia, uploadRoadmapMedia } from "@/app/(app)/competition/feuilles-de-route/actions";
import { prepareUpload } from "./export";

export type MediaKind = "photo" | "logo" | "arriere_plan";

/** Envoi d'une image locale vers la médiathèque (réduite si trop grande, jamais retouchée). */
export async function uploadImage(file: File, kind: MediaKind): Promise<{ ok: true; option: MediaOption } | { ok: false; error: string }> {
  const prepared = await prepareUpload(file, kind);
  const fd = new FormData();
  fd.set("file", prepared.file);
  fd.set("kind", kind);
  fd.set("label", file.name.replace(/\.[a-z0-9]+$/i, ""));
  fd.set("width", String(prepared.width));
  fd.set("height", String(prepared.height));
  const res = await uploadRoadmapMedia(fd);
  if (!res.ok) return res;
  return { ok: true, option: { ref: res.ref, id: res.id, label: res.label, kind: res.kind } };
}

const GROUPS: { key: MediaOption["kind"][]; title: string }[] = [
  { key: ["photo"], title: "Photos importées" },
  { key: ["joueuse"], title: "Photos de l'effectif" },
  { key: ["logo", "club", "adversaire"], title: "Logos" },
  { key: ["arriere_plan"], title: "Arrière-plans" },
];

/** Médiathèque : choisir une image déjà importée, un logo ou une photo de l'effectif. */
export function MediaPicker({ open, kind, media, onMedia, onPick, onClose, canWrite }: {
  open: boolean;
  kind: MediaKind;
  media: MediaOption[];
  onMedia: (next: MediaOption[]) => void;
  onPick: (ref: MediaRef) => void;
  onClose: () => void;
  canWrite: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!open) return null;
  const order = kind === "logo" ? [2, 0, 1, 3] : kind === "arriere_plan" ? [3, 0, 1, 2] : [0, 1, 2, 3];

  async function onFile(f: File | undefined) {
    if (!f) return;
    setBusy(true);
    setError(null);
    const res = await uploadImage(f, kind);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    onMedia([res.option, ...media]);
    onPick(res.option.ref);
  }

  async function remove(o: MediaOption) {
    if (!o.id || !window.confirm(`Retirer « ${o.label} » de la médiathèque ?`)) return;
    const res = await deleteRoadmapMedia(o.id);
    if (!res.ok) return setError(res.error);
    onMedia(media.filter((m) => m.ref !== o.ref));
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Médiathèque" className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-t-2xl bg-card shadow-2xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 border-b p-4">
          <h2 className="font-display text-xl font-bold uppercase">Médiathèque</h2>
          <div className="flex items-center gap-2">
            {canWrite ? (
              <>
                <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
                <Button size="sm" onClick={() => input.current?.click()} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Upload />}Importer depuis l&apos;appareil</Button>
              </>
            ) : null}
            <Button size="icon" variant="ghost" onClick={onClose} aria-label="Fermer"><X /></Button>
          </div>
        </div>
        {error ? <p role="alert" className="mx-4 mt-3 rounded bg-red-100 px-3 py-2 text-sm text-red-800">{error}</p> : null}
        <div className="overflow-y-auto p-4">
          {order.map((gi) => {
            const g = GROUPS[gi];
            const list = media.filter((m) => g.key.includes(m.kind));
            if (!list.length) return null;
            return (
              <section key={g.title} className="mb-5">
                <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{g.title} ({list.length})</h3>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {list.map((o) => (
                    <div key={o.ref} className="group relative">
                      <button type="button" onClick={() => onPick(o.ref)} className="flex w-full flex-col overflow-hidden rounded-lg border bg-muted text-left hover:ring-2 hover:ring-fuchsia" title={o.label}>
                        <span className="flex aspect-square w-full items-center justify-center bg-[repeating-conic-gradient(#e5e9f2_0_25%,#f6f8fc_0_50%)] bg-[length:16px_16px]">
                          <img src={mediaUrl(o.ref) ?? ""} alt={o.label} loading="lazy" className={o.kind === "photo" || o.kind === "joueuse" || o.kind === "arriere_plan" ? "h-full w-full object-cover" : "h-4/5 w-4/5 object-contain"} />
                        </span>
                        <span className="truncate px-2 py-1 text-xs">{o.label}</span>
                      </button>
                      {canWrite && o.id ? (
                        <button type="button" onClick={() => remove(o)} className="absolute right-1 top-1 hidden rounded bg-white/90 p-1 text-red-700 shadow group-hover:block" aria-label={`Retirer ${o.label}`}><Trash2 className="size-4" /></button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
          {!media.length ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><ImagePlus className="size-4" />La médiathèque est vide : importez une image.</p> : null}
        </div>
      </div>
    </div>
  );
}
