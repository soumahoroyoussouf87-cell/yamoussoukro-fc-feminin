import { notFound } from "next/navigation";
import { can, requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getMatch, listPlayerOptions, matchTitle } from "@/lib/phase2/data";
import { computePlayerStats, scoreFromEvents } from "@/lib/domain/player-stats";
import { dayLong, dayOf, HOME_AWAY_LABELS, LINEUP_STATUS_LABELS, MATCH_EVENT_LABELS, MATCH_STATUS_LABELS, PERIOD_LABELS, timeOf, WORKFLOW_LABELS } from "@/lib/phase2/labels";
import { isKit, KITS } from "@/lib/phase2/kits";
import { resultOf } from "@/lib/tactics/data";
import { PrintToolbar } from "@/components/phase2/print-toolbar";
import { DocFooter, DocHeader } from "@/components/phase2/doc-header";
import { TeamLogo } from "@/components/phase2/team-logo";
import { EventIcon } from "@/components/phase2/event-icon";
import { VideoQr } from "@/components/phase2/video-qr";
import { eventVideoUrl } from "@/lib/phase2/event-video";
import { H } from "@/components/reports/section-title";

export const metadata = { title: "Rapport complet du match" };

const PERIOD_ORDER = ["1MT", "2MT", "PROL1", "PROL2", "TAB"];
const RESULT_LABEL: Record<string, string> = { V: "Victoire", N: "Match nul", D: "Défaite" };
const RESULT_COLOR: Record<string, string> = { V: "#0a7a3c", N: "#8a5a00", D: "#b00020" };
const num = (n: number | null | undefined, digits = 0) => (n == null ? "—" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: digits }).format(n));
const avg = (xs: (number | null | undefined)[]) => {
  const v = xs.filter((x): x is number => x != null).map(Number);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
};

function Text({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <tr><th style={{ width: "24%" }}>{label}</th><td className="whitespace-pre-line">{value?.trim() ? value : <span className="text-[#889]">Non renseigné</span>}</td></tr>
  );
}

/** Rapport complet d'un match : tout le dossier du Match Center réuni dans un seul document. */
export default async function FullMatchReport({ params }: PageProps<"/impression/rapport-match/[id]">) {
  const ctx = await requirePermission("matches.read");
  const { id } = await params;
  const m = await getMatch(id);
  if (!m || m.club_id !== ctx.clubId) notFound();
  const supabase = await createClient();
  const sport = can(ctx, "sportscience.read");
  const evals = can(ctx, "evaluations.read");
  const video = can(ctx, "video.read");
  const none = Promise.resolve({ data: null });
  const [{ data: squad }, { data: lineups }, { data: events }, { data: delegation }, players, { data: rpe }, { data: gps }, { data: coll }, { data: videos }] = await Promise.all([
    supabase.from("match_squads").select("status, size_limit, match_squad_players(player_id, status, shirt_number)").eq("match_id", id).maybeSingle(),
    supabase.from("lineups").select("id, label, system, status, instructions, lineup_players(player_id, slot, position_label, is_captain, sort_order)").eq("match_id", id),
    supabase.from("match_events").select("id, match_id, type, period, minute, added_minute, player_id, related_player_id, note, video_url, clip:video_clips(start_s, video:videos(external_id))").eq("match_id", id),
    supabase.from("delegations").select("status, kit, head:staff_members!delegations_head_staff_id_fkey(first_name, last_name), delegation_members(id, member_group)").eq("match_id", id).maybeSingle(),
    listPlayerOptions(ctx),
    sport ? supabase.from("rpe_records").select("player_id, minutes, rpe, srpe").eq("match_id", id) : none,
    sport ? supabase.from("gps_sessions").select("id, label, source, gps_metrics(player_id, drill, duration_min, total_distance_m, hsr_distance_m, sprint_distance_m, max_speed_kmh, sprints)").eq("match_id", id) : none,
    evals ? supabase.from("collective_evaluations").select("id, title, status, evaluated_on, notes, collective_scores(score)").eq("match_id", id).order("evaluated_on") : none,
    video ? supabase.from("videos").select("id, title, kind, duration_s").eq("match_id", id).order("created_at") : none,
  ]);

  const byId = new Map(players.map((p) => [p.id, p]));
  const shirt = new Map((squad?.match_squad_players ?? []).map((p) => [p.player_id, p.shirt_number]));
  const no = (pid: string) => shirt.get(pid) ?? byId.get(pid)?.shirt ?? "";
  const nm = (pid: string | null) => (pid ? byId.get(pid)?.name ?? "?" : "");
  const official = (lineups ?? []).find((l) => l.status !== "provisoire") ?? null;
  const lp = [...(official?.lineup_players ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const starters = lp.filter((p) => p.slot === "titulaire");
  const bench = lp.filter((p) => p.slot === "remplacante");
  const hasVideo = (events ?? []).some((e) => eventVideoUrl(e));
  const list = [...(events ?? [])].sort((a, b) => PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period) || a.minute - b.minute || (a.added_minute ?? 0) - (b.added_minute ?? 0));
  const stats = computePlayerStats(official ? [{ match_id: id, duration: m.duration_min, starters: starters.map((p) => p.player_id), substitutes: bench.map((p) => p.player_id) }] : [], list);
  const sc = scoreFromEvents(list);
  const rpeBy = new Map((rpe ?? []).map((r) => [r.player_id, r]));
  const convoked = (squad?.match_squad_players ?? []).filter((p) => p.status === "convoquee").map((p) => p.player_id);
  const inLineup = new Set(lp.map((p) => p.player_id));
  const notListed = convoked.filter((pid) => !inLineup.has(pid));

  const played = m.status === "joue";
  const res = resultOf(m);
  const us = m.goals_for ?? sc.us;
  const them = m.goals_against ?? sc.them;
  const home = m.home_away !== "exterieur";
  const opp = m.opponents?.name ?? "Adversaire";
  const yfc = { name: "Yamoussoukro FC", logo: "/brand/logo-officiel-yfc.png" };
  const other = { name: opp, logo: m.opponents?.logo_path ?? null };
  const [left, right] = home ? [yfc, other] : [other, yfc];
  const scorers = list.filter((e) => e.type === "but" || e.type === "csc_pour").map((e) => `${e.type === "csc_pour" ? "CSC adverse" : nm(e.player_id)} ${e.minute}'${e.added_minute ? `+${e.added_minute}` : ""}`);
  const count = (t: string) => list.filter((e) => e.type === t).length;
  const kit = isKit(delegation?.kit) ? KITS[delegation.kit] : null;
  const day = dayOf(m.kickoff_at);

  const lineRow = (pid: string, role: string, pos?: string | null, captain?: boolean) => {
    const s = stats.get(pid);
    const r = rpeBy.get(pid);
    return (
      <tr key={pid}>
        <td className="text-center font-bold">{no(pid)}</td>
        <td>{nm(pid)}{captain ? " (C)" : ""}</td>
        <td>{pos ?? byId.get(pid)?.positionLabel ?? ""}</td>
        <td>{role}</td>
        <td className="text-center">{s?.played ? s.minutes : "—"}</td>
        <td className="text-center whitespace-nowrap">{s?.goals ? <span className="inline-flex items-center gap-0.5">{s.goals}<EventIcon type="but" size={13} title="But" /></span> : ""}</td>
        <td className="text-center">{s?.assists || ""}</td>
        <td className="text-center">{Array.from({ length: s?.yellow ?? 0 }, (_, i) => <EventIcon key={`j${i}`} type="carton_jaune" size={14} title="Carton jaune" />)}{Array.from({ length: s?.red ?? 0 }, (_, i) => <EventIcon key={`r${i}`} type="carton_rouge" size={14} title="Carton rouge" />)}</td>
        {sport ? <><td className="text-center">{r?.rpe ?? ""}</td><td className="text-center">{r ? num(r.srpe) : ""}</td></> : null}
      </tr>
    );
  };

  const gpsRows = (gps ?? []).flatMap((g) => (g.gps_metrics ?? []).filter((x) => x.drill === "").map((x) => ({ ...x, session: g.label })));

  return (
    <>
      <PrintToolbar filename={`rapport-match-${day}`} />
      <div id="document" className="print-sheet">
        <DocHeader title="Rapport complet du match" subtitle={`${matchTitle(m)} · ${dayLong(day)} · ${timeOf(m.kickoff_at)}`} reference={`${m.competitions?.name ?? ""}${m.matchday ? ` · ${m.matchday}` : ""}`} />

        {/* Bandeau du score (équipe à domicile à gauche) */}
        <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-5 rounded-lg bg-[#07162E] px-4 py-3 text-white">
          <div className="flex items-center justify-end gap-2">
            <span className="text-right font-display text-sm font-bold uppercase">{left.name}</span>
            <TeamLogo name={left.name} path={left.logo} size={44} />
          </div>
          <div className="text-center">
            <p className="font-display text-4xl font-extrabold tabular-nums">{played ? (home ? `${us} – ${them}` : `${them} – ${us}`) : "– : –"}</p>
            <p className="text-[10px] font-bold uppercase tracking-widest">
              {res ? <span className="rounded px-1.5 py-0.5" style={{ background: RESULT_COLOR[res] }}>{RESULT_LABEL[res]}</span> : MATCH_STATUS_LABELS[m.status]}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <TeamLogo name={right.name} path={right.logo} size={44} />
            <span className="font-display text-sm font-bold uppercase">{right.name}</span>
          </div>
        </div>
        {scorers.length ? <p className="mb-1 flex items-center justify-center gap-1.5 text-xs"><EventIcon type="but" size={15} title="But" /><strong>Buts YFC :</strong> {scorers.join(" · ")}</p> : null}
        {played && list.length > 0 && (sc.us !== us || sc.them !== them) ? <p className="mb-1 text-center text-[10px] text-[#a0003f]">Attention : le score enregistré ({us}-{them}) diffère des événements saisis ({sc.us}-{sc.them}).</p> : null}

        <H>Fiche du match</H>
        <table>
          <tbody>
            <tr><th style={{ width: "24%" }}>Compétition</th><td>{m.competitions?.name ?? "—"}{m.matchday ? ` · ${m.matchday}` : ""}</td><th style={{ width: "18%" }}>Statut</th><td>{MATCH_STATUS_LABELS[m.status]}</td></tr>
            <tr><th>Date et heure</th><td className="capitalize">{dayLong(day)} · {timeOf(m.kickoff_at)}</td><th>Lieu</th><td>{HOME_AWAY_LABELS[m.home_away]}{m.venue ? ` — ${m.venue}` : ""}</td></tr>
            <tr><th>Arbitre</th><td>{m.referee ?? "—"}</td><th>Durée</th><td>{m.duration_min} min</td></tr>
            <tr><th>Système / composition</th><td>{official ? `${official.system ?? ""} · ${official.label} · ${LINEUP_STATUS_LABELS[official.status]}` : "Aucune composition officielle"}</td><th>Tenue</th><td>{kit ? `${kit.label} (${kit.colors})` : "—"}</td></tr>
            <tr><th>Convocation</th><td>{squad ? `${convoked.length}/${squad.size_limit} convoquées · ${WORKFLOW_LABELS[squad.status]}` : "Non créée"}</td><th>Délégation</th><td>{delegation ? `${(delegation.delegation_members ?? []).length} membre(s) · ${WORKFLOW_LABELS[delegation.status]}${delegation.head ? ` · chef : ${delegation.head.first_name} ${delegation.head.last_name}` : ""}` : "Non créée"}</td></tr>
          </tbody>
        </table>

        <H>Avant-match</H>
        <table>
          <tbody>
            <Text label="Objectifs du match" value={m.objectives} />
            <Text label="Plan de jeu" value={m.game_plan} />
            {m.briefing ? <Text label="Causerie" value={m.briefing} /> : null}
            {official?.instructions ? <Text label="Consignes du onze" value={official.instructions} /> : null}
          </tbody>
        </table>

        <H>Composition et statistiques individuelles</H>
        {!official && !convoked.length ? <p className="text-sm">Aucune composition officielle ni convocation enregistrée.</p> : (
          <table>
            <thead>
              <tr><th style={{ width: 32 }}>N°</th><th>Joueuse</th><th>Poste</th><th>Rôle</th><th className="text-center">Min.</th><th className="text-center">Buts</th><th className="text-center">P.D.</th><th className="text-center">Cartons</th>{sport ? <><th className="text-center">RPE</th><th className="text-center">sRPE</th></> : null}</tr>
            </thead>
            <tbody>
              {starters.map((p) => lineRow(p.player_id, "Titulaire", p.position_label, p.is_captain))}
              {bench.map((p) => lineRow(p.player_id, stats.get(p.player_id)?.played ? "Entrée en jeu" : "Remplaçante (non entrée)", p.position_label, p.is_captain))}
              {notListed.map((pid) => lineRow(pid, "Convoquée (hors feuille)"))}
            </tbody>
          </table>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
          <span className="inline-flex items-center gap-1"><EventIcon type="but" size={13} /><strong>Buts :</strong> {us}</span><span className="inline-flex items-center gap-1"><EventIcon type="but_adverse" size={13} /><strong>Encaissés :</strong> {them}</span>
          <span className="inline-flex items-center gap-1"><EventIcon type="carton_jaune" size={13} /><strong>Cartons :</strong> {count("carton_jaune")} jaune(s), {count("carton_rouge")} rouge(s)</span>
          <span className="inline-flex items-center gap-1"><EventIcon type="remplacement" size={13} /><strong>Remplacements :</strong> {count("remplacement")}</span>
          {count("penalty_manque") ? <span className="inline-flex items-center gap-1"><EventIcon type="penalty_manque" size={13} /><strong>Penalties manqués :</strong> {count("penalty_manque")}</span> : null}
          {count("blessure") ? <span className="inline-flex items-center gap-1"><EventIcon type="blessure" size={13} /><strong>Blessures :</strong> {count("blessure")}</span> : null}
          {sport && (rpe ?? []).length ? <span><strong>Charge :</strong> RPE moyen {num(avg((rpe ?? []).map((r) => r.rpe)), 1)} · sRPE total {num((rpe ?? []).reduce((a, r) => a + (r.srpe ?? 0), 0))} UA</span> : null}
          {sport && !(rpe ?? []).length && played ? <span className="text-[#889]">RPE du match non saisi (Sport science › RPE).</span> : null}
        </div>

        <H>Chronologie du match</H>
        {list.length === 0 ? <p className="text-sm">Aucun événement saisi.</p> : (
          <table>
            <thead><tr><th style={{ width: 52 }}>Min.</th><th style={{ width: 110 }}>Période</th><th style={{ width: 190 }}>Événement</th><th>Détail</th>{hasVideo ? <th style={{ width: 130 }}>Vidéo</th> : null}</tr></thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id}>
                  <td className="font-bold">{e.minute}&apos;{e.added_minute ? `+${e.added_minute}` : ""}</td>
                  <td>{PERIOD_LABELS[e.period]}</td>
                  <td><span className="inline-flex items-center gap-1.5"><EventIcon type={e.type} size={18} title={MATCH_EVENT_LABELS[e.type]} />{MATCH_EVENT_LABELS[e.type]}</span></td>
                  <td>
                    {e.type === "remplacement" ? <>Sortie : {nm(e.player_id) || "?"} · Entrée : {nm(e.related_player_id) || "?"}</> : <>{nm(e.player_id)}{e.type === "but" && e.related_player_id ? ` (passe : ${nm(e.related_player_id)})` : ""}</>}
                    {e.note ? <span className="block text-[10px] text-[#556]">{e.note}</span> : null}
                  </td>
                  {hasVideo ? <td className="text-center">{(() => { const url = eventVideoUrl(e); return url ? <VideoQr url={url} label={["but", "csc_pour"].includes(e.type) ? "Vidéo du but" : "Vidéo"} size={52} /> : null; })()}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {sport && gpsRows.length ? (
          <>
            <H>Données GPS</H>
            <table>
              <thead><tr><th>Joueuse</th><th className="text-center">Durée (min)</th><th className="text-center">Distance (m)</th><th className="text-center">Haute intensité (m)</th><th className="text-center">Sprint (m)</th><th className="text-center">Vmax (km/h)</th><th className="text-center">Sprints</th></tr></thead>
              <tbody>
                {gpsRows.map((x) => (
                  <tr key={`${x.session}-${x.player_id}`}><td>{nm(x.player_id)}</td><td className="text-center">{num(x.duration_min)}</td><td className="text-center">{num(x.total_distance_m)}</td><td className="text-center">{num(x.hsr_distance_m)}</td><td className="text-center">{num(x.sprint_distance_m)}</td><td className="text-center">{num(x.max_speed_kmh, 1)}</td><td className="text-center">{num(x.sprints)}</td></tr>
                ))}
                <tr className="font-bold"><td>Moyenne équipe</td><td className="text-center">{num(avg(gpsRows.map((x) => x.duration_min)))}</td><td className="text-center">{num(avg(gpsRows.map((x) => x.total_distance_m)))}</td><td className="text-center">{num(avg(gpsRows.map((x) => x.hsr_distance_m)))}</td><td className="text-center">{num(avg(gpsRows.map((x) => x.sprint_distance_m)))}</td><td className="text-center">{num(avg(gpsRows.map((x) => x.max_speed_kmh)), 1)}</td><td className="text-center">{num(avg(gpsRows.map((x) => x.sprints)))}</td></tr>
              </tbody>
            </table>
          </>
        ) : null}

        {evals && (coll ?? []).length ? (
          <>
            <H>Performance collective</H>
            <table>
              <thead><tr><th>Évaluation</th><th style={{ width: 90 }}>Statut</th><th style={{ width: 90 }} className="text-center">Note moy. /5</th><th>Notes</th></tr></thead>
              <tbody>
                {(coll ?? []).map((c) => (
                  <tr key={c.id}><td>{c.title}</td><td>{WORKFLOW_LABELS[c.status]}</td><td className="text-center">{num(avg((c.collective_scores ?? []).map((s) => s.score)), 1)}</td><td className="whitespace-pre-line">{c.notes ?? "—"}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        ) : null}

        {video && (videos ?? []).length ? (
          <>
            <H>Vidéos du match</H>
            <ul className="list-disc pl-5 text-xs">{(videos ?? []).map((v) => <li key={v.id}>{v.title}{v.duration_s ? ` (${Math.round(v.duration_s / 60)} min)` : ""}</li>)}</ul>
          </>
        ) : null}

        <H>Analyse d&apos;après-match</H>
        <table>
          <tbody>
            <Text label="Rapport d'après-match" value={m.post_report} />
            <Text label="Axes de travail" value={m.development_axes} />
          </tbody>
        </table>

        <div className="mt-8 grid grid-cols-2 gap-6 text-xs" style={{ breakInside: "avoid" }}>
          {["L'analyste vidéo", "L'entraîneur principal"].map((s) => (
            <div key={s}><p className="font-semibold">{s}</p><p className="text-[10px] text-[#667]">Nom, date et visa</p><div className="mt-12 border-t border-dashed" /></div>
          ))}
        </div>
        <DocFooter note="Rapport de match interne — Yamoussoukro FC Féminin." />
      </div>
    </>
  );
}
