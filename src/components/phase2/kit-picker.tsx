"use client";

/* eslint-disable @next/next/no-img-element */
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { KITS, type KitId } from "@/lib/phase2/kits";
import { cn } from "@/lib/utils";

/** Choix de la tenue du match : une case par maillot, avec sa photo. Enregistré au clic. */
export function KitPicker({ value, editable, suggested, onSave }: {
  value: KitId | null;
  editable: boolean;
  suggested?: KitId | null;
  onSave: (kit: KitId | null) => Promise<{ error?: string } | void>;
}) {
  const [current, setCurrent] = useState<KitId | null>(value);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const choose = (k: KitId) => {
    if (!editable || pending) return;
    const next = current === k ? null : k;
    const previous = current;
    setCurrent(next);
    setError(null);
    start(async () => {
      const r = await onSave(next);
      if (r && r.error) { setCurrent(previous); setError(r.error); }
    });
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Tenue du match">
        {(Object.keys(KITS) as KitId[]).map((k) => {
          const kit = KITS[k];
          const on = current === k;
          return (
            <button key={k} type="button" role="radio" aria-checked={on} disabled={!editable && !on}
              onClick={() => choose(k)}
              className={cn(
                "relative flex flex-col items-center gap-1 rounded-lg border-2 bg-white p-2 text-[#0b1020] transition",
                on ? "border-primary ring-2 ring-primary/30" : "border-border opacity-80 hover:opacity-100",
                editable ? "cursor-pointer" : "cursor-default",
                !editable && !on && "hidden",
              )}>
              <span className={cn("absolute left-2 top-2 flex size-5 items-center justify-center rounded border-2", on ? "border-primary bg-primary text-white" : "border-[#9aa3b5] bg-white")}>
                {on ? <Check className="size-3.5" /> : null}
              </span>
              <img src={kit.image} alt={`Tenue ${kit.label.toLowerCase()} (${kit.colors.toLowerCase()})`} className="h-36 w-auto object-contain" />
              <span className="text-sm font-semibold">{kit.label}</span>
              <span className="text-xs text-[#556]">{kit.colors}{suggested === k ? " · conseillé" : ""}</span>
            </button>
          );
        })}
      </div>
      {!editable && !current ? <p className="text-sm text-muted-foreground">Aucune tenue choisie.</p> : null}
      {editable ? <p className="text-xs text-muted-foreground">{pending ? "Enregistrement…" : "Cochez la tenue : elle apparaît sur le document officiel. Recliquez pour la retirer."}</p> : null}
      {error ? <p role="alert" className="text-xs font-medium text-danger">{error}</p> : null}
    </div>
  );
}
