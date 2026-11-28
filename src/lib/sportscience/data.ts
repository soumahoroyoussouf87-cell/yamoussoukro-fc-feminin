import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AccessContext } from "@/lib/auth";
import { computePlayerStats } from "@/lib/domain/player-stats";
import { addDays, type Better, type LoadEntry, type Quality } from "./engine";

export const VALIDATED = ["valide", "publie"] as const;

export type PhysicalProtocol = {
  id: string; code: string; name: string; quality: Quality; objective: string | null; setup: string;
  unit: string; better: Better; trials: number; ref_best: number | null; ref_limit: number | null;
  version_no: number; active: boolean; sort_order: number;
};

const num = (v: number | string | null) => (v == null ? null : Number(v));

export async function listPhysicalProtocols(ctx: AccessContext, opts: { activeOnly?: boolean } = {}): Promise<PhysicalProtocol[]> {
  const supabase = await createClient();
  let q = supabase.from("physical_test_protocols")
    .select("id, code, name, quality, objective, setup, unit, better, trials, ref_best, ref_limit, version_no, active, sort_order")
    .eq("club_id", ctx.clubId).order("sort_order");
  if (opts.activeOnly) q = q.eq("active", true);
  const { data } = await q;
  return (data ?? []).map((p) => ({ ...p, quality: p.quality as Quality, better: p.better as Better, ref_best: num(p.ref_best), ref_limit: num(p.ref_limit) }));
}

export async function loadPhysicalSession(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("physical_test_sessions")
    .select("id, title, tested_on, location, conditions, notes, status, protocol_ids, player_ids, training_session_id, training_sessions(id, number, theme)")
    .eq("id", id).maybeSingle();
  if (!s) return null;
  const { data: results } = await supabase.from("physical_test_results")
    .select("id, protocol_id, player_id, trial_values, best_value, notes, index_value, protocol_version")
    .eq("test_session_id", id);
  return { session: s, results: results ?? [] };
}

export type PhysicalPoint = {
  sessionId: string; title: string; date: string; playerId: string; protocolId: string;
  version: number; unit: string; better: Better; best: number | null; index: number | null; notes: string | null;
};

/** Résultats des séances de tests physiques validées (pour le suivi dans le temps). */
export async function loadPhysicalResults(ctx: AccessContext, opts: { playerId?: string; protocolId?: string } = {}): Promise<PhysicalPoint[]> {
  const supabase = await createClient();
  let q = supabase.from("physical_test_results")
    .select("player_id, protocol_id, protocol_version, unit, better, best_value, index_value, notes, physical_test_sessions!inner(id, title, tested_on, status)")
    .eq("club_id", ctx.clubId)
    .in("physical_test_sessions.status", [...VALIDATED])
    .not("best_value", "is", null)
    .limit(5000);
  if (opts.playerId) q = q.eq("player_id", opts.playerId);
  if (opts.protocolId) q = q.eq("protocol_id", opts.protocolId);
  const { data } = await q;
  return (data ?? []).map((r) => {
    const s = r.physical_test_sessions as unknown as { id: string; title: string; tested_on: string };
    return {
      sessionId: s.id, title: s.title, date: s.tested_on, playerId: r.player_id, protocolId: r.protocol_id,
      version: r.protocol_version, unit: r.unit, better: r.better as Better, best: num(r.best_value), index: num(r.index_value), notes: r.notes,
    };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Toutes les charges saisies entre deux dates : présences aux entraînements (minutes × RPE)
 * et activités hors entraînement (`rpe_records`). Rien n'est estimé : sans RPE, pas de charge.
 */
export async function loadLoadEntries(ctx: AccessContext, from: string, to: string, playerId?: string): Promise<LoadEntry[]> {
  const supabase = await createClient();
  let att = supabase.from("training_attendance")
    .select("player_id, minutes, rpe, srpe, training_sessions!inner(session_date, number, theme)")
    .eq("club_id", ctx.clubId).not("srpe", "is", null)
    .gte("training_sessions.session_date", from).lte("training_sessions.session_date", to).limit(10000);
  let rec = supabase.from("rpe_records").select("player_id, source, activity_on, label, minutes, rpe, srpe, matches(matchday, opponents(name))")
    .eq("club_id", ctx.clubId).gte("activity_on", from).lte("activity_on", to).limit(10000);
  if (playerId) { att = att.eq("player_id", playerId); rec = rec.eq("player_id", playerId); }
  const [{ data: a }, { data: r }] = await Promise.all([att, rec]);
  const out: LoadEntry[] = [];
  for (const x of a ?? []) {
    const s = x.training_sessions as unknown as { session_date: string; number: number; theme: string | null };
    out.push({ playerId: x.player_id, date: s.session_date, srpe: x.srpe!, minutes: x.minutes ?? 0, rpe: x.rpe ?? 0, source: "entrainement",
      label: `Séance n°${s.number}${s.theme ? ` · ${s.theme}` : ""}` });
  }
  for (const x of r ?? []) {
    const m = x.matches as unknown as { matchday: string | null; opponents: { name: string } | null } | null;
    out.push({ playerId: x.player_id, date: x.activity_on, srpe: x.srpe!, minutes: x.minutes, rpe: x.rpe, source: x.source as LoadEntry["source"],
      label: x.source === "match" ? `Match${m?.opponents?.name ? ` contre ${m.opponents.name}` : ""}${m?.matchday ? ` (${m.matchday})` : ""}` : x.label ?? "" });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

/** Fenêtre de calcul : 28 jours pour le ratio + semaines affichées. */
export const loadWindow = (ref: string, weeks = 8) => ({ from: addDays(ref, -Math.max(28, weeks * 7) - 7), to: ref });

/** Minutes jouées par joueuse dans un match (composition officielle + événements). Sans composition officielle : vide. */
export async function matchMinutes(matchId: string, duration: number): Promise<Map<string, number>> {
  const supabase = await createClient();
  const [{ data: official }, { data: events }] = await Promise.all([
    supabase.from("lineups").select("id, lineup_players(player_id, slot)").eq("match_id", matchId).neq("status", "provisoire").maybeSingle(),
    supabase.from("match_events").select("match_id, type, minute, player_id, related_player_id").eq("match_id", matchId),
  ]);
  if (!official) return new Map();
  const lp = official.lineup_players ?? [];
  const stats = computePlayerStats(
    [{ match_id: matchId, duration, starters: lp.filter((p) => p.slot === "titulaire").map((p) => p.player_id),
       substitutes: lp.filter((p) => p.slot === "remplacante").map((p) => p.player_id) }],
    events ?? [],
  );
  return new Map([...stats].filter(([, v]) => v.minutes > 0).map(([k, v]) => [k, v.minutes]));
}
