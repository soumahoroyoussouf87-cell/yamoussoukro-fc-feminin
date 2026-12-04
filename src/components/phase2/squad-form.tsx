"use client";

import { startTransition, useActionState, useState, useSyncExternalStore } from "react";
import type { FormState } from "@/app/(app)/effectif/actions";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/form";
import { SQUAD_STATUS_LABELS } from "@/lib/phase2/labels";
import { cn } from "@/lib/utils";

type P = {
  id: string; name: string; shirt: number | null; position: string | null; positionLabel?: string | null;
  availability: string | null; photoUrl?: string | null;
};
type Row = { status: string; shirt: number | null; comment: string | null };
type View = "tres_grandes" | "grandes" | "moyennes" | "petites" | "liste" | "details";
const VIEWS: [View, string][] = [
  ["tres_grandes", "Très grandes icônes"], ["grandes", "Grandes icônes"], ["moyennes", "Icônes moyennes"],
  ["petites", "Petites icônes"], ["liste", "Liste"], ["details", "Détails"],
];
const VIEW_KEY = "yfc.convocation.affichage";
const viewListeners = new Set<() => void>();
function subscribeView(cb: () => void) {
  viewListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => { viewListeners.delete(cb); window.removeEventListener("storage", cb); };
}
function readView(): View {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return VIEWS.some(([k]) => k === v) ? (v as View) : "details";
  } catch { return "details"; }
}
function writeView(v: View) {
  try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* navigation privée : choix non retenu */ }
  viewListeners.forEach((cb) => cb());
}
const GRID: Record<Exclude<View, "details">, string> = {
  tres_grandes: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
  grandes: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
  moyennes: "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8",
  petites: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
  liste: "grid-cols-1 lg:grid-cols-2",
};
type Filter = "toutes" | "convoquee" | "reserviste" | "non_retenue";

const FILTERS: [Filter, string][] = [["toutes", "Toutes"], ["convoquee", "Convoquées"], ["reserviste", "Réservistes"], ["non_retenue", "Non retenues"]];

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
}

export function SquadForm({
  action, players, initial, sizeLimit, notes, readOnly, showComments,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  players: P[];
  initial: Record<string, Row>;
  sizeLimit: number;
  notes: string | null;
  readOnly: boolean;
  showComments: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [statuses, setStatuses] = useState<Record<string, string>>(() => Object.fromEntries(players.map((p) => [p.id, initial[p.id]?.status ?? ""])));
  const [shirts, setShirts] = useState<Record<string, string>>(() => Object.fromEntries(players.map((p) => [p.id, String(initial[p.id]?.shirt ?? p.shirt ?? "")])));
  const [comments, setComments] = useState<Record<string, string>>(() => Object.fromEntries(players.map((p) => [p.id, initial[p.id]?.comment ?? ""])));
  const [limit, setLimit] = useState(sizeLimit);
  const view = useSyncExternalStore(subscribeView, readView, () => "details" as View);
  const [filter, setFilter] = useState<Filter>("toutes");
  const convoked = Object.values(statuses).filter((s) => s === "convoquee").length;
  const over = convoked > limit;
  const full = convoked >= limit;

  const decision = (p: P, className: string) => (
    <Select name={`st_${p.id}`} value={statuses[p.id]} onChange={(e) => setStatuses((s) => ({ ...s, [p.id]: e.target.value }))} disabled={readOnly} className={className} aria-label={`Décision pour ${p.name}`}>
      <option value="">—</option>
      {Object.entries(SQUAD_STATUS_LABELS).map(([k, l]) => {
        const lockedOut = k === "convoquee" && full && statuses[p.id] !== "convoquee";
        return <option key={k} value={k} disabled={lockedOut}>{lockedOut ? `${l} (liste complète)` : l}</option>;
      })}
    </Select>
  );
  const shirtInput = (p: P, className: string) => (
    <Input name={`no_${p.id}`} type="number" min={1} max={99} value={shirts[p.id]} onChange={(e) => setShirts((s) => ({ ...s, [p.id]: e.target.value }))} disabled={readOnly} className={className} aria-label={`Numéro de ${p.name}`} />
  );
  const commentInput = (p: P, className: string) => (
    <Input name={`cm_${p.id}`} value={comments[p.id]} onChange={(e) => setComments((s) => ({ ...s, [p.id]: e.target.value }))} maxLength={500} disabled={readOnly} className={className} aria-label={`Commentaire confidentiel sur ${p.name}`} placeholder={view !== "details" ? "Commentaire confidentiel" : undefined} />
  );
  const availabilityBadge = (p: P) =>
    p.availability && p.availability !== "disponible" ? <span className="rounded bg-warning/15 px-1.5 text-[11px] font-semibold text-warning">{p.availability}</span> : null;

  const avatar = (p: P, size: string) => p.photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={p.photoUrl} alt={`Photo de ${p.name}`} className={cn("shrink-0 rounded-full object-cover object-top", size)} loading="lazy" />
  ) : (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-muted-foreground", size)}>{initials(p.name)}</span>
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => formAction(fd)); }} className="flex flex-col gap-3">
      {state.error ? <p role="alert" className="rounded-md bg-danger/10 px-4 py-3 text-sm font-medium text-danger">{state.error}</p> : null}
      {state.ok ? <p role="status" className="rounded-md bg-success/10 px-4 py-3 text-sm font-medium text-success">{state.ok}</p> : null}
      <div className="flex flex-wrap items-end gap-4 rounded-lg border bg-card p-3">
        <p className={cn("font-display text-3xl font-bold tabular-nums", over ? "text-danger" : full ? "text-warning" : "")} aria-live="polite">{convoked}<span className="text-lg text-muted-foreground">/{limit}</span></p>
        <p className="text-sm text-muted-foreground">joueuses convoquées{over ? " — liste trop longue" : full ? " — liste complète" : ""}</p>
        <div className="ml-auto flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium">Affichage</span>
            <Select value={view} onChange={(e) => writeView(e.target.value as View)} className="h-9 w-52" aria-label="Affichage des joueuses">
              {VIEWS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs font-medium">Limite de la feuille de match</span>
            <Input type="number" name="size_limit" min={11} max={40} value={limit} onChange={(e) => setLimit(Number(e.target.value) || 18)} disabled={readOnly} className="h-9 w-24" />
          </label>
        </div>
      </div>
      {full && !over && !readOnly ? (
        <p role="status" className="rounded-md bg-warning/10 px-4 py-3 text-sm font-medium text-warning">
          Liste complète : {limit} convoquées sur {limit}. Le choix « Convoquée » est verrouillé. Pour convoquer une autre joueuse, passez d&apos;abord une convoquée en « Réserviste » ou « Non retenue ».
        </p>
      ) : null}

      {view === "details" ? (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs uppercase text-muted-foreground">
              <tr><th className="px-3 py-2">Joueuse</th><th className="px-3 py-2">Décision</th><th className="px-3 py-2">N°</th>{showComments ? <th className="px-3 py-2">Commentaire confidentiel (staff)</th> : null}</tr>
            </thead>
            <tbody className="divide-y">
              {players.map((p) => (
                <tr key={p.id} className={statuses[p.id] === "convoquee" ? "bg-success/5" : statuses[p.id] === "reserviste" ? "bg-warning/5" : undefined}>
                  <td className="px-3 py-2">
                    <span className="mr-2 inline-block align-middle">{avatar(p, "size-8 text-xs")}</span>
                    <span className="font-semibold">{p.name}</span> <span className="text-xs text-muted-foreground">{p.position ?? ""}</span>
                    {availabilityBadge(p) ? <span className="ml-2">{availabilityBadge(p)}</span> : null}
                  </td>
                  <td className="px-3 py-2">{decision(p, "h-9 min-w-40")}</td>
                  <td className="px-3 py-2">{shirtInput(p, "h-9 w-20")}</td>
                  {showComments ? <td className="px-3 py-2">{commentInput(p, "h-9")}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrer les joueuses">
            {FILTERS.map(([k, l]) => {
              const n = k === "toutes" ? players.length : Object.values(statuses).filter((s) => s === k).length;
              return (
                <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
                  className={cn("rounded-full border px-3 py-1 text-sm", filter === k ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {l} <span className="tabular-nums opacity-80">({n})</span>
                </button>
              );
            })}
          </div>
          <div className={cn("grid gap-3", GRID[view])}>
            {players.map((p) => {
              const st = statuses[p.id];
              const hidden = filter !== "toutes" && st !== filter;
              const frame = cn("overflow-hidden rounded-xl border bg-card", hidden && "hidden",
                st === "convoquee" ? "border-success/60 ring-1 ring-success/40" : st === "reserviste" ? "border-warning/60" : st === "non_retenue" ? "opacity-60" : "");
              if (view === "petites" || view === "liste") {
                const small = view === "liste";
                return (
                  <div key={p.id} className={cn(frame, "flex items-center gap-3 p-2")}>
                    {avatar(p, small ? "size-10 text-sm" : "size-16 text-lg")}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold leading-tight">{shirts[p.id] ? <span className="mr-1 tabular-nums text-muted-foreground">{shirts[p.id]}.</span> : null}{p.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{p.positionLabel ?? p.position ?? "Poste non renseigné"} {availabilityBadge(p)}</p>
                      {!small ? <div className="mt-1.5 flex gap-2">{decision(p, "h-8 min-w-0 flex-1 text-xs")}{shirtInput(p, "h-8 w-14 text-xs")}</div> : null}
                    </div>
                    {small ? <div className="flex shrink-0 gap-2">{decision(p, "h-8 w-36 text-xs")}{shirtInput(p, "h-8 w-14 text-xs")}</div> : null}
                    {showComments ? <input type="hidden" name={`cm_${p.id}`} value={comments[p.id]} /> : null}
                  </div>
                );
              }
              const big = view === "tres_grandes";
              const mid = view === "moyennes";
              return (
                <div key={p.id} className={cn(frame, "flex flex-col")}>
                  <div className="relative aspect-[3/4] w-full bg-muted">
                    {p.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.photoUrl} alt={`Photo de ${p.name}`} className="absolute inset-0 size-full object-cover object-top" loading="lazy" />
                    ) : (
                      <div className={cn("absolute inset-0 flex items-center justify-center font-display font-bold text-muted-foreground", big ? "text-7xl" : mid ? "text-3xl" : "text-5xl")}>{initials(p.name)}</div>
                    )}
                    {shirts[p.id] ? <span className={cn("absolute left-2 top-2 rounded-md bg-background/85 px-2 py-0.5 font-display font-bold tabular-nums", big ? "text-4xl" : mid ? "text-base" : "text-2xl")}>{shirts[p.id]}</span> : null}
                    {p.position ? <span className={cn("absolute right-2 top-2 rounded-md bg-primary px-2 py-0.5 font-bold text-primary-foreground", big ? "text-lg" : mid ? "text-[11px]" : "text-sm")}>{p.position}</span> : null}
                    {st ? (
                      <span className={cn("absolute inset-x-0 bottom-0 px-2 py-1 text-center font-semibold uppercase tracking-wide", mid ? "text-[10px]" : "text-xs",
                        st === "convoquee" ? "bg-success text-white" : st === "reserviste" ? "bg-warning text-black" : "bg-background/85 text-muted-foreground")}>
                        {SQUAD_STATUS_LABELS[st]}
                      </span>
                    ) : null}
                  </div>
                  <div className={cn("flex flex-1 flex-col gap-2", mid ? "p-2" : "p-3")}>
                    <div>
                      <p className={cn("font-display font-bold leading-tight", big ? "text-2xl" : mid ? "text-sm" : "text-lg")}>{p.name}</p>
                      <p className={cn("text-muted-foreground", big ? "text-base" : mid ? "text-xs" : "text-sm")}>{p.positionLabel ?? p.position ?? "Poste non renseigné"}</p>
                      {availabilityBadge(p)}
                    </div>
                    <div className={cn("mt-auto flex gap-2", mid && "flex-col")}>
                      {decision(p, cn("min-w-0 flex-1", mid ? "h-8 text-xs" : "h-9"))}
                      {shirtInput(p, mid ? "h-8 w-full text-xs" : "h-9 w-16")}
                    </div>
                    {showComments ? (mid ? <input type="hidden" name={`cm_${p.id}`} value={comments[p.id]} /> : commentInput(p, "h-9")) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Notes (visibles du staff)</span>
        <Textarea name="notes" defaultValue={notes ?? ""} maxLength={2000} disabled={readOnly} />
      </label>
      {!readOnly ? <div className="flex justify-end"><Button type="submit" disabled={pending || over}>{pending ? "Enregistrement…" : "Enregistrer la convocation"}</Button></div> : null}
    </form>
  );
}
