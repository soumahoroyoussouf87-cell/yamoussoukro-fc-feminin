/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { CalendarDays, Copy, FilePlus2, Map as MapIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/empty-state";
import { dateLabel, matchdayShort } from "@/lib/roadmap/model";
import type { MatchOption, RoadmapListRow } from "@/lib/roadmap/data";
import { createRoadmap, duplicateRoadmap } from "@/app/(app)/competition/feuilles-de-route/actions";

const fmt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Abidjan" });

/** Formulaire « Nouvelle feuille de route » (rencontre du calendrier facultative). */
export function NewRoadmapForm({ matches, defaultMatch, compact }: { matches: MatchOption[]; defaultMatch?: string; compact?: boolean }) {
  return (
    <form action={createRoadmap} className="flex flex-col gap-2 sm:flex-row sm:items-end">
      {compact ? <input type="hidden" name="match_id" value={defaultMatch ?? ""} /> : (
        <label className="flex flex-1 flex-col gap-1 text-sm font-medium">Rencontre du calendrier
          <Select name="match_id" defaultValue={defaultMatch ?? ""}>
            <option value="">— Sans rencontre (saisie libre) —</option>
            {matches.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </Select>
        </label>
      )}
      <Button type="submit" size="lg"><FilePlus2 />Nouvelle feuille de route</Button>
    </form>
  );
}

export function RoadmapGrid({ rows, canWrite }: { rows: RoadmapListRow[]; canWrite: boolean }) {
  if (!rows.length) return <EmptyState icon={MapIcon} title="Aucune feuille de route" description="Créez la première : les informations du match sont reprises du calendrier." />;
  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-sm">
          <Link href={`/competition/feuilles-de-route/${r.id}`} className="block aspect-[4/3] bg-[#071B49]" aria-label={`Ouvrir ${r.title}`}>
            {r.thumbnail ? <img src={r.thumbnail} alt={`Miniature — ${r.title}`} className="size-full object-contain" /> : <span className="flex size-full items-center justify-center text-sm text-white/60">Miniature créée au premier enregistrement</span>}
          </Link>
          <div className="flex flex-1 flex-col gap-1.5 p-3">
            <div className="flex items-start justify-between gap-2">
              <Link href={`/competition/feuilles-de-route/${r.id}`} className="font-display text-lg font-bold leading-tight hover:underline">{r.title}</Link>
              <Badge variant={r.status === "valide" ? "success" : "warning"}>{r.status === "valide" ? "Validé" : "Brouillon"}</Badge>
            </div>
            <p className="flex items-center gap-1.5 text-sm"><CalendarDays className="size-4 text-muted-foreground" />{dateLabel(r.date) || "Date à définir"}{r.matchday ? ` · ${matchdayShort(r.matchday)}` : ""}</p>
            <p className="text-sm"><span className="text-muted-foreground">Adversaire :</span> <strong>{r.opponent || "—"}</strong></p>
            <p className="truncate text-xs text-muted-foreground">{r.competition}</p>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-muted-foreground">
              <dt>Créée</dt><dd>{fmt.format(new Date(r.createdAt))} par {r.author}</dd>
              <dt>Modifiée</dt><dd>{fmt.format(new Date(r.updatedAt))} par {r.updatedBy}</dd>
            </dl>
            <div className="mt-auto flex gap-2 pt-2">
              <Button asChild size="sm" className="flex-1"><Link href={`/competition/feuilles-de-route/${r.id}`}>Ouvrir</Link></Button>
              {canWrite ? (
                <form action={duplicateRoadmap}>
                  <input type="hidden" name="source_id" value={r.id} />
                  <input type="hidden" name="match_id" value={r.matchId ?? ""} />
                  <Button type="submit" size="sm" variant="outline"><Copy />Dupliquer</Button>
                </form>
              ) : null}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
