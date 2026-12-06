import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil, Trash2, Video } from "lucide-react";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMatch, listPlayerOptions } from "@/lib/phase2/data";
import { formatTime } from "@/lib/video/youtube";
import { scoreFromEvents } from "@/lib/domain/player-stats";
import { MATCH_EVENT_LABELS, PERIOD_LABELS } from "@/lib/phase2/labels";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AutoForm, type FieldDef, type Option } from "@/components/phase2/auto-form";
import { EventIcon } from "@/components/phase2/event-icon";
import { eventVideoUrl } from "@/lib/phase2/event-video";
import { ActionButton } from "@/components/phase2/action-button";
import { addMatchEvent, applyEventScore, deleteMatchEvent, updateMatchEvent } from "../../../actions";

export const metadata = { title: "Pendant le match" };

const PERIOD_ORDER = ["1MT", "2MT", "PROL1", "PROL2", "TAB"];
const TONE: Record<string, "success" | "danger" | "warning" | "secondary" | "outline"> = {
  but: "success", csc_pour: "success", but_adverse: "danger", csc_contre: "danger", carton_jaune: "warning", carton_rouge: "danger", remplacement: "secondary",
};

type EventRow = { type: string; period: string; minute: number; added_minute: number | null; player_id: string | null; related_player_id: string | null; note: string | null; video_url: string | null; clip_id: string | null };

/** Champs du formulaire d'événement, pré-remplis quand on modifie un événement existant. */
function eventFields(options: Option[], clips: Option[], e?: EventRow): FieldDef[] {
  return [
    { name: "type", label: "Événement", type: "select", required: true, span: 2, options: Object.entries(MATCH_EVENT_LABELS).map(([value, label]) => ({ value, label })), defaultValue: e?.type ?? "but" },
    { name: "period", label: "Période", type: "select", required: true, options: Object.entries(PERIOD_LABELS).map(([value, label]) => ({ value, label })), defaultValue: e?.period ?? "1MT" },
    { name: "minute", label: "Minute", type: "number", required: true, min: 0, max: 130, defaultValue: e?.minute },
    { name: "added_minute", label: "Temps additionnel", type: "number", min: 1, max: 30, defaultValue: e?.added_minute },
    { name: "player_id", label: "Joueuse (buteuse, avertie, sortante…)", type: "select", span: 2, emptyOption: "—", options, defaultValue: e?.player_id },
    { name: "related_player_id", label: "Passeuse décisive / joueuse entrante", type: "select", span: 2, emptyOption: "—", options, defaultValue: e?.related_player_id },
    { name: "note", label: "Observation", type: "textarea", span: 2, maxLength: 500, rows: 2, defaultValue: e?.note },
    ...(clips.length || e?.clip_id
      ? [{ name: "clip_id", label: "Séquence vidéo (vidéothèque)", type: "select", span: 2, emptyOption: "— Aucune —", options: clips, defaultValue: e?.clip_id, hint: "Séquences des vidéos rattachées à ce match." } satisfies FieldDef]
      : []),
    { name: "video_url", label: "Ou lien vidéo de l'action", type: "url", span: 2, maxLength: 500, placeholder: "https://youtu.be/…", defaultValue: e?.video_url, hint: "Utile surtout pour les buts : le lien apparaît dans le rapport complet (QR code à l'impression)." },
  ];
}

export default async function LivePage({ params, searchParams }: PageProps<"/competition/rencontres/[id]/direct">) {
  const ctx = await requirePermission("matches.read");
  const { id } = await params;
  const sp = await searchParams;
  const editId = typeof sp.modifier === "string" ? sp.modifier : null;
  const m = await getMatch(id);
  if (!m) notFound();
  const supabase = await createClient();
  const [{ data: events }, { data: squad }, players, { data: clipRows }] = await Promise.all([
    supabase.from("match_events").select("*, clip:video_clips(start_s, video:videos(external_id))").eq("match_id", id),
    supabase.from("match_squads").select("match_squad_players(player_id, status)").eq("match_id", id).maybeSingle(),
    listPlayerOptions(ctx),
    can(ctx, "video.read")
      ? supabase.from("video_clips").select("id, title, start_s, video:videos!inner(title, match_id)").eq("video.match_id", id).order("start_s")
      : Promise.resolve({ data: [] as { id: string; title: string; start_s: number; video: { title: string; match_id: string | null } }[] }),
  ]);
  const clips: Option[] = (clipRows ?? []).map((c) => ({ value: c.id, label: `${formatTime(c.start_s)} · ${c.title}` }));
  const byId = new Map(players.map((p) => [p.id, p]));
  const convoked = new Set((squad?.match_squad_players ?? []).filter((p) => p.status === "convoquee").map((p) => p.player_id));
  const options = (convoked.size ? players.filter((p) => convoked.has(p.id)) : players).map((p) => ({ value: p.id, label: `${p.shirt ?? ""} ${p.name}`.trim() }));
  const editing = editId ? (events ?? []).find((e) => e.id === editId) ?? null : null;
  // En modification, garder sélectionnables les joueuses déjà liées à l'événement même si elles ne sont pas convoquées.
  const editOptions = [...options];
  for (const pid of [editing?.player_id, editing?.related_player_id]) {
    const p = pid ? byId.get(pid) : null;
    if (p && !editOptions.some((o) => o.value === p.id)) editOptions.push({ value: p.id, label: `${p.shirt ?? ""} ${p.name}`.trim() });
  }
  const list = [...(events ?? [])].sort((a, b) => PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period) || a.minute - b.minute || (a.added_minute ?? 0) - (b.added_minute ?? 0));
  const sc = scoreFromEvents(list);
  const write = can(ctx, "matches.write");
  const mismatch = m.status === "joue" && (m.goals_for !== sc.us || m.goals_against !== sc.them) && list.length > 0;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle className="text-base">Chronologie</CardTitle>
          <p className="font-display text-2xl font-bold tabular-nums" title="Score reconstitué à partir des événements">YFC {sc.us} – {sc.them}</p>
        </CardHeader>
        <CardContent>
          {mismatch ? <p className="mb-3 rounded-md bg-warning/10 px-3 py-2 text-sm text-warning">Le score enregistré ({m.goals_for}-{m.goals_against}) diffère des événements ({sc.us}-{sc.them}).</p> : null}
          {list.length === 0 ? <p className="text-sm text-muted-foreground">Aucun événement saisi.</p> : (
            <ol className="flex flex-col gap-1">
              {list.map((e) => {
                const p = e.player_id ? byId.get(e.player_id) : null;
                const r = e.related_player_id ? byId.get(e.related_player_id) : null;
                return (
                  <li key={e.id} className={`flex items-start gap-3 rounded-md border p-2 text-sm ${e.id === editing?.id ? "border-primary bg-primary/5 ring-1 ring-primary" : ""}`}>
                    <span className="w-16 shrink-0 font-display text-lg font-bold tabular-nums">{e.minute}&apos;{e.added_minute ? `+${e.added_minute}` : ""}</span>
                    <div className="flex-1">
                      <EventIcon type={e.type} size={20} title={MATCH_EVENT_LABELS[e.type]} /> <Badge variant={TONE[e.type] ?? "outline"}>{MATCH_EVENT_LABELS[e.type]}</Badge> <span className="text-xs text-muted-foreground">{PERIOD_LABELS[e.period]}</span>
                      <p>
                        {e.type === "remplacement" ? <>Sortie : {p?.name ?? "?"} · Entrée : {r?.name ?? "?"}</> : <>{p?.name ?? ""}{e.type === "but" && r ? <span className="text-muted-foreground"> (passe : {r.name})</span> : null}</>}
                      </p>
                      {e.note ? <p className="text-xs text-muted-foreground">{e.note}</p> : null}
                      {(() => {
                        const url = eventVideoUrl(e);
                        return url ? <a href={url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary underline"><Video className="size-3.5" />Voir la séquence vidéo</a> : null;
                      })()}
                    </div>
                    {write ? (
                      <Button asChild variant="ghost" size="sm" title="Modifier l'événement">
                        <Link href={`/competition/rencontres/${id}/direct?modifier=${e.id}#formulaire-evenement`}><Pencil className="size-4" aria-label="Modifier" /></Link>
                      </Button>
                    ) : null}
                    {write ? <ActionButton action={deleteMatchEvent.bind(null, id, e.id)} variant="ghost" confirm="Supprimer"><Trash2 className="size-4" aria-label="Supprimer" /></ActionButton> : null}
                  </li>
                );
              })}
            </ol>
          )}
          {write && list.length > 0 && (m.status !== "joue" || mismatch) ? (
            <div className="mt-3"><ActionButton action={applyEventScore.bind(null, id, sc.us, sc.them)} variant="secondary">Enregistrer le score final {sc.us}-{sc.them} (match joué)</ActionButton></div>
          ) : null}
        </CardContent>
      </Card>
      {write && editing ? (
        <Card id="formulaire-evenement" className="scroll-mt-4 border-primary">
          <CardHeader><CardTitle className="text-base">Modifier l&apos;événement</CardTitle></CardHeader>
          <CardContent>
            <AutoForm key={editing.id} bare columns={2} action={updateMatchEvent.bind(null, id, editing.id)} submitLabel="Enregistrer les modifications"
              cancelHref={`/competition/rencontres/${id}/direct`} fields={eventFields(editOptions, clips, editing)} />
          </CardContent>
        </Card>
      ) : write ? (
        <Card>
          <CardHeader><CardTitle className="text-base">Ajouter un événement</CardTitle></CardHeader>
          <CardContent>
            <AutoForm bare columns={2} action={addMatchEvent.bind(null, id)} submitLabel="Ajouter" fields={eventFields(options, clips)} />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
