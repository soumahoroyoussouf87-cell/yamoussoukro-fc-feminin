import "server-only";
import type { AccessContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getScope, listPlayerOptions, type PlayerOption } from "@/lib/phase2/data";
import { squadIndices, VALIDATED } from "@/lib/performance/data";
import { teamIndices } from "@/lib/performance/collective-data";
import { DIMENSIONS, teamDimensionIndices } from "@/lib/performance/engine";
import { computePlayerStats } from "@/lib/domain/player-stats";
import { resultOf } from "@/lib/tactics/data";
import { loadLoadEntries } from "@/lib/sportscience/data";
import { WELLNESS_FIELDS, wellnessFlag, type Injury } from "@/lib/medical/labels";
import { BILAN_DOMAINS, canReadDomain, type BilanDomain, type BilanPeriod } from "./bilan-domains";


const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? round1(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);
/** Jours communs entre [a1, a2] et [b1, b2] (bornes incluses). */
export function overlapDays(a1: string, a2: string, b1: string, b2: string) {
  const s = Math.max(Date.parse(a1), Date.parse(b1));
  const e = Math.min(Date.parse(a2), Date.parse(b2));
  return e < s ? 0 : Math.round((e - s) / DAY) + 1;
}
function count<T>(xs: T[], key: (x: T) => string | null | undefined) {
  const m = new Map<string, number>();
  for (const x of xs) { const k = key(x); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].sort((a, b) => b[1] - a[1]);
}
/** Dernier jour réellement écoulé de la période (pour ne pas compter l'avenir). */
const elapsedTo = (p: BilanPeriod) => (p.to < today() ? p.to : today());

// ----------------------------------------------------------------- Commentaires du staff
export type Review = {
  id: string; domain: BilanDomain; period_key: string; summary: string | null; strengths: string | null; priorities: string | null;
  status: "brouillon" | "valide"; validated_at: string | null; updated_at: string; author: string | null;
};

export async function listReviews(ctx: AccessContext, periodKey: string): Promise<Map<BilanDomain, Review>> {
  const supabase = await createClient();
  const { data } = await supabase.from("report_reviews")
    .select("id, domain, period_key, summary, strengths, priorities, status, validated_at, updated_at, updated_by")
    .eq("club_id", ctx.clubId).eq("period_key", periodKey);
  const ids = [...new Set((data ?? []).map((r) => r.updated_by).filter((x): x is string => !!x))];
  const { data: names } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const who = new Map((names ?? []).map((n) => [n.id, n.full_name]));
  return new Map((data ?? []).map((r) => [r.domain as BilanDomain, {
    id: r.id, domain: r.domain as BilanDomain, period_key: r.period_key, summary: r.summary, strengths: r.strengths, priorities: r.priorities,
    status: r.status as Review["status"], validated_at: r.validated_at, updated_at: r.updated_at, author: r.updated_by ? who.get(r.updated_by) ?? null : null,
  }]));
}

// ----------------------------------------------------------------- Compétition
async function matchesOf(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const { data } = await supabase.from("matches")
    .select("id, kickoff_at, status, home_away, goals_for, goals_against, matchday, duration_min, post_report, development_axes, opponents(name)")
    .eq("club_id", ctx.clubId).gte("kickoff_at", `${p.from}T00:00:00Z`).lte("kickoff_at", `${p.to}T23:59:59Z`).order("kickoff_at");
  return (data ?? []).map((m) => ({ ...m, opponent: (m.opponents as unknown as { name: string } | null)?.name ?? "Adversaire", result: resultOf(m) }));
}
type MatchLite = Awaited<ReturnType<typeof matchesOf>>[number];

async function playerMatchStats(matches: MatchLite[]) {
  const ids = matches.filter((m) => m.result).map((m) => m.id);
  if (!ids.length) return { stats: computePlayerStats([], []), missing: 0, lineups: [] as { match_id: string; system: string }[] };
  const supabase = await createClient();
  const [{ data: lineups }, { data: events }] = await Promise.all([
    supabase.from("lineups").select("match_id, system, lineup_players(player_id, slot)").in("match_id", ids).neq("status", "provisoire"),
    supabase.from("match_events").select("match_id, type, minute, player_id, related_player_id").in("match_id", ids),
  ]);
  const dur = new Map(matches.map((m) => [m.id, m.duration_min ?? 90]));
  const stats = computePlayerStats((lineups ?? []).map((l) => ({
    match_id: l.match_id, duration: dur.get(l.match_id) ?? 90,
    starters: (l.lineup_players ?? []).filter((x) => x.slot === "titulaire").map((x) => x.player_id),
    substitutes: (l.lineup_players ?? []).filter((x) => x.slot === "remplacante").map((x) => x.player_id),
  })), events ?? []);
  return { stats, missing: ids.length - new Set((lineups ?? []).map((l) => l.match_id)).size, lineups: (lineups ?? []).map((l) => ({ match_id: l.match_id, system: l.system })) };
}

function record(matches: MatchLite[]) {
  const played = matches.filter((m) => m.result);
  const n = (k: string) => played.filter((m) => m.result === k).length;
  const gf = played.reduce((a, m) => a + (m.goals_for ?? 0), 0);
  const ga = played.reduce((a, m) => a + (m.goals_against ?? 0), 0);
  return {
    played: played.length, won: n("V"), drawn: n("N"), lost: n("D"), gf, ga, points: n("V") * 3 + n("N"),
    cleanSheets: played.filter((m) => m.goals_against === 0).length,
    home: played.filter((m) => m.home_away === "domicile").length, away: played.filter((m) => m.home_away === "exterieur").length,
    upcoming: matches.filter((m) => m.status === "programme").length,
  };
}

export async function loadCompetition(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const scope = await getScope(ctx);
  const [matches, players, { data: standings }] = await Promise.all([
    matchesOf(ctx, p), listPlayerOptions(ctx),
    scope.club.competition ? supabase.from("standings").select("team_name, is_own_team, position, played, points, goals_for, goals_against, as_of").eq("club_id", ctx.clubId).eq("competition_id", scope.club.competition.id).order("position") : Promise.resolve({ data: [] }),
  ]);
  const { stats, missing } = await playerMatchStats(matches);
  const rows = players.map((pl) => ({ p: pl, s: stats.get(pl.id) })).filter((r): r is { p: PlayerOption; s: NonNullable<typeof r.s> } => !!r.s);
  const top = (k: "goals" | "assists" | "minutes") => rows.filter((r) => r.s[k] > 0).sort((a, b) => b.s[k] - a.s[k]).slice(0, 5);
  const own = (standings ?? []).find((s) => s.is_own_team) ?? null;
  return {
    matches, record: record(matches), missing, scorers: top("goals"), assists: top("assists"), minutes: top("minutes"),
    cards: { yellow: rows.reduce((a, r) => a + r.s.yellow, 0), red: rows.reduce((a, r) => a + r.s.red, 0) },
    standing: own ? { ...own, teams: (standings ?? []).length } : null, competition: scope.club.competition?.name ?? null,
  };
}

// ----------------------------------------------------------------- Coach
export async function loadCoach(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const can = (x: string) => ctx.permissions.has(x);
  const [matches, { data: sessions }, { data: tasks }, { data: plans }, { data: scouting }] = await Promise.all([
    matchesOf(ctx, p),
    can("planning.read") ? supabase.from("training_sessions").select("id, session_date, starts_at, ends_at, theme, intensity, status, training_attendance(status)")
      .eq("club_id", ctx.clubId).gte("session_date", p.from).lte("session_date", p.to).order("session_date") : Promise.resolve({ data: null }),
    supabase.from("staff_tasks").select("status, due_on").eq("club_id", ctx.clubId).gte("created_at", `${p.from}T00:00:00Z`).lte("created_at", `${p.to}T23:59:59Z`),
    can("development.read") ? supabase.from("development_plans").select("status, scope, starts_on, ends_on, closed_at").eq("club_id", ctx.clubId).lte("starts_on", p.to).gte("ends_on", p.from) : Promise.resolve({ data: null }),
    can("evaluations.read") ? supabase.from("opponent_scouting").select("id").eq("club_id", ctx.clubId).gte("observed_on", p.from).lte("observed_on", p.to) : Promise.resolve({ data: null }),
  ]);
  const ss = sessions ?? [];
  const att = ss.flatMap((s) => (s.training_attendance ?? []) as { status: string }[]);
  const minutes = ss.reduce((a, s) => {
    if (!s.starts_at || !s.ends_at) return a;
    const [h1, m1] = s.starts_at.split(":").map(Number);
    const [h2, m2] = s.ends_at.split(":").map(Number);
    return a + Math.max(0, h2 * 60 + m2 - (h1 * 60 + m1));
  }, 0);
  const t = tasks ?? [];
  const now = today();
  return {
    planning: sessions != null,
    sessions: {
      total: ss.length, done: ss.filter((s) => s.session_date <= now).length, published: ss.filter((s) => s.status === "publie" || s.status === "valide").length,
      minutes, themes: count(ss, (s) => s.theme?.trim()).slice(0, 8), intensity: count(ss, (s) => s.intensity),
    },
    attendance: { marks: att.length, rate: att.length ? round1((att.filter((a) => a.status === "present" || a.status === "retard").length / att.length) * 100) : null, byStatus: count(att, (a) => a.status) },
    record: record(matches),
    axes: matches.filter((m) => m.result && (m.development_axes || m.post_report)).map((m) => ({ id: m.id, date: m.kickoff_at.slice(0, 10), opponent: m.opponent, result: `${m.result} ${m.goals_for}-${m.goals_against}`, axes: m.development_axes, report: !!m.post_report })),
    reportsToWrite: matches.filter((m) => m.result && !m.post_report).length,
    tasks: { total: t.length, done: t.filter((x) => x.status === "terminee").length, late: t.filter((x) => x.status !== "terminee" && x.status !== "annulee" && x.due_on && x.due_on < now).length },
    plans: plans == null ? null : { total: plans.length, active: plans.filter((x) => x.status === "actif").length, closed: plans.filter((x) => x.status === "termine").length, individual: plans.filter((x) => x.scope === "individuel").length },
    scouting: scouting == null ? null : scouting.length,
  };
}

// ----------------------------------------------------------------- Performance
export async function loadPerformance(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const evalOk = ctx.permissions.has("evaluations.read");
  const sciOk = ctx.permissions.has("sportscience.read");
  const [squad, evals, tests, physical, loads, gps, wellness] = await Promise.all([
    evalOk ? squadIndices(ctx, p) : null,
    evalOk ? supabase.from("evaluation_sessions").select("id").eq("club_id", ctx.clubId).in("status", [...VALIDATED]).gte("evaluated_on", p.from).lte("evaluated_on", p.to) : null,
    evalOk ? supabase.from("technical_test_sessions").select("id").eq("club_id", ctx.clubId).in("status", [...VALIDATED]).gte("tested_on", p.from).lte("tested_on", p.to) : null,
    sciOk ? supabase.from("physical_test_sessions").select("id, physical_test_results(id)").eq("club_id", ctx.clubId).in("status", [...VALIDATED]).gte("tested_on", p.from).lte("tested_on", p.to) : null,
    sciOk ? loadLoadEntries(ctx, p.from, p.to) : null,
    sciOk ? supabase.from("gps_metrics").select("gps_session_id, player_id, drill, total_distance_m, hsr_distance_m, sprint_distance_m, max_speed_kmh, gps_sessions!inner(session_date)")
      .eq("club_id", ctx.clubId).gte("gps_sessions.session_date", p.from).lte("gps_sessions.session_date", p.to).limit(10000) : null,
    sciOk ? supabase.from("wellness_records").select("player_id, sleep_hours, sleep_quality, fatigue, soreness, stress, mood").eq("club_id", ctx.clubId).gte("recorded_on", p.from).lte("recorded_on", p.to).limit(10000) : null,
  ]);

  let indices = null;
  if (squad) {
    const team = teamDimensionIndices(squad.rows.map((r) => r.indices), squad.min);
    indices = {
      ipi: team.ipi, players: team.players, dims: DIMENSIONS.map((d) => ({ label: d.label, index: team.dims[d.code].index })),
      top: squad.rows.filter((r) => r.indices.ipi != null).sort((a, b) => b.indices.ipi! - a.indices.ipi!).slice(0, 5).map((r) => ({ name: r.player.name, ipi: r.indices.ipi!, idi: r.idi })),
      evaluations: evals?.data?.length ?? 0, technicalTests: tests?.data?.length ?? 0, min: squad.min,
    };
  }

  let science = null;
  if (sciOk) {
    const l = loads ?? [];
    const days = overlapDays(p.from, elapsedTo(p), p.from, p.to);
    const weeks = Math.max(1, days / 7);
    const perPlayer = new Map<string, number>();
    for (const e of l) perPlayer.set(e.playerId, (perPlayer.get(e.playerId) ?? 0) + e.srpe);
    // GPS : une valeur par joueuse et par session (ligne « totale » si présente, sinon somme des exercices).
    const byPS = new Map<string, { dist: number | null; hsr: number | null; sprint: number | null; vmax: number | null; total: boolean }>();
    for (const g of gps?.data ?? []) {
      const k = `${g.gps_session_id}:${g.player_id}`;
      const cur = byPS.get(k);
      const isTotal = g.drill === "";
      const num = (x: number | string | null) => (x == null ? null : Number(x));
      const v = { dist: num(g.total_distance_m), hsr: num(g.hsr_distance_m), sprint: num(g.sprint_distance_m), vmax: num(g.max_speed_kmh), total: isTotal };
      if (!cur || (isTotal && !cur.total)) { byPS.set(k, v); continue; }
      if (cur.total) { cur.vmax = Math.max(cur.vmax ?? 0, v.vmax ?? 0) || null; continue; }
      const add = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
      byPS.set(k, { dist: add(cur.dist, v.dist), hsr: add(cur.hsr, v.hsr), sprint: add(cur.sprint, v.sprint), vmax: Math.max(cur.vmax ?? 0, v.vmax ?? 0) || null, total: false });
    }
    const ps = [...byPS.values()];
    const w = wellness?.data ?? [];
    science = {
      physicalSessions: physical?.data?.length ?? 0,
      physicalResults: (physical?.data ?? []).reduce((a, s) => a + ((s.physical_test_results ?? []) as unknown[]).length, 0),
      load: {
        entries: l.length, players: perPlayer.size, total: Math.round(l.reduce((a, e) => a + e.srpe, 0)),
        rpe: mean(l.map((e) => e.rpe).filter((x) => x > 0)),
        weeklyPerPlayer: perPlayer.size ? Math.round([...perPlayer.values()].reduce((a, b) => a + b, 0) / perPlayer.size / weeks) : null,
        bySource: count(l, (e) => e.source),
      },
      gps: {
        sessions: new Set((gps?.data ?? []).map((g) => g.gps_session_id)).size, records: ps.length,
        distance: mean(ps.map((x) => x.dist).filter((x): x is number => x != null)),
        hsr: mean(ps.map((x) => x.hsr).filter((x): x is number => x != null)),
        sprint: mean(ps.map((x) => x.sprint).filter((x): x is number => x != null)),
        vmax: ps.reduce<number | null>((a, x) => (x.vmax != null && (a == null || x.vmax > a) ? x.vmax : a), null),
      },
      wellness: {
        records: w.length, players: new Set(w.map((x) => x.player_id)).size,
        avg: Object.fromEntries(WELLNESS_FIELDS.map((f) => [f, mean(w.map((x) => x[f]).filter((v): v is number => v != null).map(Number))])) as Record<(typeof WELLNESS_FIELDS)[number], number | null>,
        flagged: w.filter((x) => WELLNESS_FIELDS.some((f) => wellnessFlag(f, x[f] == null ? null : Number(x[f])))).length,
      },
    };
  }
  return { indices, science };
}

// ----------------------------------------------------------------- Médical
export async function loadMedical(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const end = elapsedTo(p);
  const [{ data: injuries, error }, players, { data: avail }, { data: wellness }] = await Promise.all([
    supabase.rpc("medical_report_injuries", { p_club: ctx.clubId }), listPlayerOptions(ctx),
    supabase.from("player_availability").select("player_id, status, reason, starts_on, ended_on").eq("club_id", ctx.clubId).neq("status", "disponible").lte("starts_on", p.to),
    supabase.from("wellness_records").select("player_id, sleep_hours, sleep_quality, fatigue, soreness, stress, mood").eq("club_id", ctx.clubId).gte("recorded_on", p.from).lte("recorded_on", p.to).limit(10000),
  ]);
  if (error) throw new Error("Lecture du bilan médical impossible.");
  const all = (injuries ?? []) as unknown as Pick<Injury, "id" | "player_id" | "occurred_on" | "context" | "mechanism" | "body_zone" | "side" | "phase" | "expected_return_on" | "returned_on">[];
  const name = new Map(players.map((x) => [x.id, x.name]));
  const inPeriod = all.filter((i) => i.occurred_on <= p.to && (i.returned_on == null || i.returned_on >= p.from));
  const fresh = inPeriod.filter((i) => i.occurred_on >= p.from);
  const lost = (i: (typeof all)[number]) => (end < p.from ? 0 : overlapDays(i.occurred_on, i.returned_on ?? end, p.from, end));
  const rows = inPeriod.map((i) => ({ ...i, name: name.get(i.player_id) ?? "Joueuse", lostInPeriod: lost(i) })).sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
  const otherReasons = (avail ?? []).filter((a) => a.reason && a.reason !== "blessure" && (a.ended_on == null || a.ended_on >= p.from));
  const w = wellness ?? [];
  return {
    rows, fresh: fresh.length, returned: inPeriod.filter((i) => i.returned_on && i.returned_on >= p.from && i.returned_on <= p.to).length,
    ongoing: inPeriod.filter((i) => !i.returned_on).length, daysLost: rows.reduce((a, r) => a + r.lostInPeriod, 0),
    players: new Set(inPeriod.map((i) => i.player_id)).size,
    byZone: count(inPeriod, (i) => i.body_zone), byContext: count(inPeriod, (i) => i.context), byMechanism: count(inPeriod, (i) => i.mechanism),
    otherAbsences: count(otherReasons, (a) => a.reason),
    wellness: { records: w.length, flagged: w.filter((x) => WELLNESS_FIELDS.some((f) => wellnessFlag(f, x[f] == null ? null : Number(x[f])))).length },
  };
}

// ----------------------------------------------------------------- Analyse vidéo
export async function loadVideo(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const [{ data: videos }, { data: clips }, { data: playlists }, { data: notes }, players] = await Promise.all([
    supabase.from("videos").select("id, kind, recorded_on, created_at, duration_s").eq("club_id", ctx.clubId),
    supabase.from("video_clips").select("id, scope, moment, qualification, created_at, clip_players(player_id, shared_with_player)").eq("club_id", ctx.clubId)
      .gte("created_at", `${p.from}T00:00:00Z`).lte("created_at", `${p.to}T23:59:59Z`).limit(10000),
    supabase.from("video_playlists").select("purpose").eq("club_id", ctx.clubId).gte("created_at", `${p.from}T00:00:00Z`).lte("created_at", `${p.to}T23:59:59Z`),
    supabase.from("clip_annotations").select("id").eq("club_id", ctx.clubId).gte("created_at", `${p.from}T00:00:00Z`).lte("created_at", `${p.to}T23:59:59Z`),
    listPlayerOptions(ctx),
  ]);
  const vids = (videos ?? []).filter((v) => { const d = v.recorded_on ?? v.created_at.slice(0, 10); return d >= p.from && d <= p.to; });
  const c = clips ?? [];
  const links = c.flatMap((x) => (x.clip_players ?? []) as { player_id: string; shared_with_player: boolean }[]);
  const name = new Map(players.map((x) => [x.id, x.name]));
  return {
    videos: vids.length, hours: round1(vids.reduce((a, v) => a + (v.duration_s ?? 0), 0) / 3600), byKind: count(vids, (v) => v.kind),
    clips: c.length, byQualification: count(c, (x) => x.qualification), byMoment: count(c, (x) => x.moment ?? "sans_moment"), byScope: count(c, (x) => x.scope),
    playlists: (playlists ?? []).length, byPurpose: count(playlists ?? [], (x) => x.purpose), annotations: (notes ?? []).length,
    shared: links.filter((l) => l.shared_with_player).length,
    topPlayers: count(links, (l) => l.player_id).slice(0, 8).map(([id, n]) => ({ name: name.get(id) ?? "Joueuse", n, shared: links.filter((l) => l.player_id === id && l.shared_with_player).length })),
  };
}

// ----------------------------------------------------------------- Tactique
export async function loadTactics(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const [coll, matches, { data: evals }, { data: routines }, { data: scouting }] = await Promise.all([
    teamIndices(ctx, p), matchesOf(ctx, p),
    supabase.from("collective_evaluations").select("context").eq("club_id", ctx.clubId).in("status", [...VALIDATED]).gte("evaluated_on", p.from).lte("evaluated_on", p.to),
    supabase.from("set_piece_routines").select("category").eq("club_id", ctx.clubId).is("archived_at", null),
    supabase.from("opponent_scouting").select("id").eq("club_id", ctx.clubId).gte("observed_on", p.from).lte("observed_on", p.to),
  ]);
  const { lineups } = await playerMatchStats(matches);
  const res = new Map(matches.map((m) => [m.id, m.result]));
  const systems = count(lineups, (l) => l.system).map(([system, n]) => {
    const ms = lineups.filter((l) => l.system === system).map((l) => res.get(l.match_id));
    return { system, n, won: ms.filter((r) => r === "V").length, drawn: ms.filter((r) => r === "N").length, lost: ms.filter((r) => r === "D").length };
  });
  return {
    team: coll.team, reference: !!coll.reference, min: coll.min,
    evaluations: { total: (evals ?? []).length, match: (evals ?? []).filter((e) => e.context === "match").length, training: (evals ?? []).filter((e) => e.context === "entrainement").length },
    systems, record: record(matches), setPieces: count(routines ?? [], (r) => r.category), scouting: (scouting ?? []).length,
  };
}

// ----------------------------------------------------------------- Joueuses
export async function loadPlayers(ctx: AccessContext, p: BilanPeriod) {
  const supabase = await createClient();
  const end = elapsedTo(p);
  const sciOk = ctx.permissions.has("sportscience.read");
  const [players, matches, squad, { data: att }, { data: avail }, loads] = await Promise.all([
    listPlayerOptions(ctx), matchesOf(ctx, p), squadIndices(ctx, p),
    ctx.permissions.has("planning.read") ? supabase.from("training_attendance").select("player_id, status, training_sessions!inner(session_date)").eq("club_id", ctx.clubId)
      .gte("training_sessions.session_date", p.from).lte("training_sessions.session_date", p.to).limit(10000) : Promise.resolve({ data: null }),
    ctx.permissions.has("availability.read") ? supabase.from("player_availability").select("player_id, status, starts_on, ended_on").eq("club_id", ctx.clubId).in("status", ["indisponible", "restreinte"]).lte("starts_on", p.to) : Promise.resolve({ data: null }),
    sciOk ? loadLoadEntries(ctx, p.from, p.to) : null,
  ]);
  const { stats, missing } = await playerMatchStats(matches);
  const ipi = new Map(squad.rows.map((r) => [r.player.id, r.indices.ipi]));
  const weeks = Math.max(1, overlapDays(p.from, end, p.from, p.to) / 7);
  const rows = players.map((pl) => {
    const s = stats.get(pl.id);
    const a = att == null ? null : att.filter((x) => x.player_id === pl.id);
    const out = avail == null ? null : avail.filter((x) => x.player_id === pl.id && x.status === "indisponible")
      .reduce((acc, x) => acc + (end < p.from ? 0 : overlapDays(x.starts_on, x.ended_on ?? end, p.from, end)), 0);
    const l = loads?.filter((x) => x.playerId === pl.id) ?? null;
    return {
      id: pl.id, shirt: pl.shirt, name: pl.name, position: pl.position, availability: pl.availability,
      played: s?.played ?? 0, starts: s?.starts ?? 0, minutes: s?.minutes ?? 0, goals: s?.goals ?? 0, assists: s?.assists ?? 0, yellow: s?.yellow ?? 0, red: s?.red ?? 0,
      attendance: a == null || a.length === 0 ? null : round1((a.filter((x) => x.status === "present" || x.status === "retard").length / a.length) * 100),
      sessions: a?.length ?? null, ipi: ipi.get(pl.id) ?? null, daysOut: out,
      weeklyLoad: l == null || l.length === 0 ? null : Math.round(l.reduce((acc, x) => acc + x.srpe, 0) / weeks),
    };
  });
  return { rows, missing, played: matches.filter((m) => m.result).length, attendanceShown: att != null, availabilityShown: avail != null, loadShown: sciOk };
}

// ----------------------------------------------------------------- Bilan général
/** Chiffres clés de chaque domaine accessible + synthèses du staff des autres bilans de la même période. */
export async function loadGeneral(ctx: AccessContext, p: BilanPeriod) {
  const can = (d: BilanDomain) => canReadDomain(ctx.permissions, d);
  const [competition, coach, performance, tactics, video, medical, reviews] = await Promise.all([
    can("competition") ? loadCompetition(ctx, p) : null,
    can("coach") ? loadCoach(ctx, p) : null,
    can("performance") ? loadPerformance(ctx, p) : null,
    can("tactique") ? loadTactics(ctx, p) : null,
    can("video") ? loadVideo(ctx, p) : null,
    can("medical") ? loadMedical(ctx, p) : null,
    listReviews(ctx, p.key),
  ]);
  const syntheses = BILAN_DOMAINS.filter((d) => d !== "general" && can(d)).map((d) => ({ domain: d, review: reviews.get(d) ?? null }));
  return { competition, coach, performance, tactics, video, medical, syntheses };
}

export type GeneralBilan = Awaited<ReturnType<typeof loadGeneral>>;
export type CompetitionBilan = Awaited<ReturnType<typeof loadCompetition>>;
export type CoachBilan = Awaited<ReturnType<typeof loadCoach>>;
export type PerformanceBilan = Awaited<ReturnType<typeof loadPerformance>>;
export type MedicalBilan = Awaited<ReturnType<typeof loadMedical>>;
export type VideoBilan = Awaited<ReturnType<typeof loadVideo>>;
export type TacticsBilan = Awaited<ReturnType<typeof loadTactics>>;
export type PlayersBilan = Awaited<ReturnType<typeof loadPlayers>>;

export type BilanData =
  | { domain: "general"; data: GeneralBilan } | { domain: "competition"; data: CompetitionBilan } | { domain: "coach"; data: CoachBilan } | { domain: "performance"; data: PerformanceBilan }
  | { domain: "medical"; data: MedicalBilan } | { domain: "video"; data: VideoBilan } | { domain: "tactique"; data: TacticsBilan } | { domain: "joueuses"; data: PlayersBilan };

export async function loadBilan(ctx: AccessContext, domain: BilanDomain, p: BilanPeriod): Promise<BilanData> {
  switch (domain) {
    case "general": return { domain, data: await loadGeneral(ctx, p) };
    case "competition": return { domain, data: await loadCompetition(ctx, p) };
    case "coach": return { domain, data: await loadCoach(ctx, p) };
    case "performance": return { domain, data: await loadPerformance(ctx, p) };
    case "medical": return { domain, data: await loadMedical(ctx, p) };
    case "video": return { domain, data: await loadVideo(ctx, p) };
    case "tactique": return { domain, data: await loadTactics(ctx, p) };
    case "joueuses": return { domain, data: await loadPlayers(ctx, p) };
  }
}


