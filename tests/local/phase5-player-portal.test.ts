/**
 * Phase 5 · livraison 4 — Espace joueuse (migration 021) sur les VRAIES migrations (PGlite).
 * Chaque joueuse ne voit que ses données (tests validés, charge, plans et vidéos partagés,
 * convocations publiées) et saisit seulement son RPE récent et sa récupération.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, TEAM, tryAs, type Db } from "./pg-harness";

let db: Db;
const u: Record<string, string> = {};
let me = "";
let other = "";
let session = "";
let oldSession = "";

const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const today = async () => (await one<{ d: string }>(`select ((now() at time zone 'Africa/Abidjan')::date)::text d`)).d;
const j = async <T = Record<string, unknown>[]>(user: string, fn: string, params: unknown[] = []) =>
  (await as<{ j: T }>(db, user, `select public.${fn} j`, params))[0].j;

beforeAll(async () => {
  db = await createLocalDb();
  for (const [k, role] of [["player", "player"], ["player2", "player"], ["unlinked", "player"], ["coach", "head_coach"], ["fitness", "fitness_coach"]] as const) {
    u[k] = await makeUser(db, k, role);
  }
  me = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name, profile_id) values ($1, 'Awa', 'MOI', $2) returning id`, [CLUB, u.player])).id;
  other = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name, profile_id) values ($1, 'Bintou', 'AUTRE', $2) returning id`, [CLUB, u.player2])).id;
  const season = (await one<{ id: string }>(`insert into public.seasons (club_id, label, starts_on, ends_on) values ($1, '2026-2027', '2026-08-01', '2027-06-30') returning id`, [CLUB])).id;
  const d = await today();
  session = (await one<{ id: string }>(`insert into public.training_sessions (club_id, team_id, season_id, number, session_date, theme, starts_at, ends_at)
    values ($1, $2, $3, 1, $4::date - 1, 'Pressing', '17:00', '18:30') returning id`, [CLUB, TEAM, season, d])).id;
  oldSession = (await one<{ id: string }>(`insert into public.training_sessions (club_id, team_id, season_id, number, session_date, theme)
    values ($1, $2, $3, 2, $4::date - 6, 'Ancienne') returning id`, [CLUB, TEAM, season, d])).id;
  for (const [s, p, st] of [[session, me, "present"], [session, other, "present"], [oldSession, me, "present"]] as const) {
    await db.query(`insert into public.training_attendance (club_id, session_id, player_id, status) values ($1, $2, $3, $4)`, [CLUB, s, p, st]);
  }
}, 60_000);

describe("Accès", () => {
  it("un compte joueuse non relié à une fiche n'obtient rien", async () => {
    expect(await tryAs(db, u.unlinked, `select public.player_load('2026-01-01')`)).toMatch(/non relié/);
    expect(await tryAs(db, u.coach, `select public.player_videos()`)).toMatch(/non relié/);
  });
});

describe("RPE de séance saisi par la joueuse", () => {
  it("séances récentes où elle était présente, RPE enregistré, minutes reprises de l'horaire", async () => {
    const recent = await j(u.player, "player_recent_sessions()");
    expect(recent.map((r) => r.theme)).toEqual(["Pressing"]);
    await as(db, u.player, `select public.player_set_session_rpe($1, 7::smallint)`, [session]);
    const r = await one<{ rpe: number; minutes: number; srpe: number }>(`select rpe, minutes, srpe from public.training_attendance where session_id = $1 and player_id = $2`, [session, me]);
    expect(r).toEqual({ rpe: 7, minutes: 90, srpe: 630 });
    expect((await one<{ rpe: number | null }>(`select rpe from public.training_attendance where session_id = $1 and player_id = $2`, [session, other])).rpe).toBeNull();
  });
  it("trop ancienne, hors échelle ou sans présence : refusé ; aucune écriture directe", async () => {
    expect(await tryAs(db, u.player, `select public.player_set_session_rpe($1, 5::smallint)`, [oldSession])).toMatch(/trop ancienne/);
    expect(await tryAs(db, u.player, `select public.player_set_session_rpe($1, 11::smallint)`, [session])).toMatch(/0 et 10/);
    await db.query(`delete from public.training_attendance where session_id = $1 and player_id = $2`, [session, other]);
    expect(await tryAs(db, u.player2, `select public.player_set_session_rpe($1, 5::smallint)`, [session])).toMatch(/Présence non enregistrée/);
    expect(await as(db, u.player, `update public.training_attendance set rpe = 1 where player_id = $1 returning id`, [me])).toHaveLength(0);
  });
  it("sa charge contient ses activités, pas celles des autres", async () => {
    await db.query(`insert into public.rpe_records (club_id, player_id, source, activity_on, label, minutes, rpe) values ($1, $2, 'complementaire', current_date - 2, 'Renfo', 45, 5), ($1, $3, 'complementaire', current_date - 2, 'Renfo', 45, 9)`, [CLUB, me, other]);
    const load = await j(u.player, "player_load($1)", ["2026-01-01"]);
    expect(load.map((l) => l.srpe).sort()).toEqual([225, 630]);
    expect(await j(u.player2, "player_load($1)", ["2026-01-01"])).toHaveLength(1);
  });
});

describe("Récupération saisie par la joueuse", () => {
  it("aujourd'hui ou hier seulement, pour elle seule ; elle ne lit que ses réponses", async () => {
    const d = await today();
    const ins = `insert into public.wellness_records (club_id, player_id, recorded_on, fatigue, sleep_hours) values ($1, $2, $3::date - $4::int, 3, 8) returning id`;
    expect(await as(db, u.player, ins, [CLUB, me, d, 0])).toHaveLength(1);
    expect(await as(db, u.player, ins, [CLUB, me, d, 1])).toHaveLength(1);
    expect(await tryAs(db, u.player, ins, [CLUB, me, d, 3])).toMatch(/row-level security/);
    expect(await tryAs(db, u.player, ins, [CLUB, other, d, 0])).toMatch(/row-level security/);
    await as(db, u.fitness, ins, [CLUB, other, d, 0]);
    expect(await as(db, u.player, `select id from public.wellness_records`)).toHaveLength(2);
    expect(await as(db, u.player, `update public.wellness_records set fatigue = 2 where recorded_on = $1::date returning id`, [d])).toHaveLength(1);
  });
});

describe("Tests, plans, vidéos, convocations", () => {
  it("tests physiques : seulement ses résultats de séances validées", async () => {
    const prot = (await one<{ id: string }>(`select id from public.physical_test_protocols where club_id = $1 and code = 'sprint_10m'`, [CLUB])).id;
    const s1 = (await as<{ id: string }>(db, u.fitness, `insert into public.physical_test_sessions (club_id, tested_on, title, protocol_ids, player_ids) values ($1, '2026-11-20', 'Tests validés', array[$2::uuid], array[$3::uuid, $4::uuid]) returning id`, [CLUB, prot, me, other]))[0].id;
    const s2 = (await as<{ id: string }>(db, u.fitness, `insert into public.physical_test_sessions (club_id, tested_on, title, protocol_ids, player_ids) values ($1, '2026-11-21', 'Brouillon', array[$2::uuid], array[$3::uuid]) returning id`, [CLUB, prot, me]))[0].id;
    for (const [s, p, v] of [[s1, me, "{1.85,1.80}"], [s1, other, "{1.70}"], [s2, me, "{1.75}"]] as const) {
      await as(db, u.fitness, `insert into public.physical_test_results (club_id, test_session_id, protocol_id, player_id, trial_values) values ($1, $2, $3, $4, $5)`, [CLUB, s, prot, p, v]);
    }
    await as(db, u.fitness, `update public.physical_test_sessions set status = 'soumis' where id = $1`, [s1]);
    await as(db, u.fitness, `update public.physical_test_sessions set status = 'valide' where id = $1`, [s1]);
    const res = await j(u.player, "player_physical_results()");
    expect(res.map((r) => [r.session, Number(r.best_value)])).toEqual([["Tests validés", 1.8]]);
  });

  it("plan de développement : seulement s'il est partagé, sans l'analyse du staff", async () => {
    const plan = (await as<{ id: string }>(db, u.coach, `insert into public.development_plans (club_id, scope, player_id, title, starts_on, ends_on, findings, analysis) values ($1, 'individuel', $2, 'Jeu de tête', '2026-11-01', '2027-01-31', 'Constat interne', 'Analyse interne') returning id`, [CLUB, me]))[0].id;
    const obj = (await as<{ id: string }>(db, u.coach, `insert into public.development_objectives (club_id, plan_id, label, target, unit) values ($1, $2, 'Duels aériens gagnés', 60, '%') returning id`, [CLUB, plan]))[0].id;
    await as(db, u.coach, `insert into public.development_actions (club_id, objective_id, label, frequency) values ($1, $2, 'Jeu de tête au ballon suspendu', '2 fois par semaine')`, [CLUB, obj]);
    expect(await j(u.player, "player_development()")).toHaveLength(0);
    await as(db, u.coach, `update public.development_plans set shared_with_player = true where id = $1`, [plan]);
    const plans = await j(u.player, "player_development()");
    expect(plans).toHaveLength(1);
    expect(JSON.stringify(plans)).toContain("ballon suspendu");
    expect(JSON.stringify(plans)).not.toMatch(/interne/);
    expect(await j(u.player2, "player_development()")).toHaveLength(0);
  });

  it("vidéos : seulement les séquences partagées avec elle", async () => {
    const video = (await one<{ id: string }>(`insert into public.videos (club_id, title, external_id) values ($1, 'Match J3', 'dQw4w9WgXcQ') returning id`, [CLUB])).id;
    const clip = (await one<{ id: string }>(`insert into public.video_clips (club_id, video_id, title, start_s, end_s, scope, interpretation) values ($1, $2, 'Bon pressing', 10, 25, 'individuel', 'Lecture staff') returning id`, [CLUB, video])).id;
    await db.query(`insert into public.clip_players (club_id, clip_id, player_id) values ($1, $2, $3), ($1, $2, $4)`, [CLUB, clip, me, other]);
    expect(await j(u.player, "player_videos()")).toHaveLength(0);
    await db.query(`update public.clip_players set shared_with_player = true where player_id = $1`, [me]);
    const v = await j(u.player, "player_videos()");
    expect(v.map((x) => x.title)).toEqual(["Bon pressing"]);
    expect(JSON.stringify(v)).not.toContain("Lecture staff");
    expect(await j(u.player2, "player_videos()")).toHaveLength(0);
  });

  it("convocations : listes publiées uniquement", async () => {
    const season = (await one<{ id: string }>(`select id from public.seasons limit 1`)).id;
    const opp = (await one<{ id: string }>(`insert into public.opponents (club_id, name) values ($1, 'Adversaire') returning id`, [CLUB])).id;
    const match = (await one<{ id: string }>(`insert into public.matches (club_id, team_id, season_id, opponent_id, kickoff_at) values ($1, $2, $3, $4, now() + interval '3 days') returning id`, [CLUB, TEAM, season, opp])).id;
    const squad = (await one<{ id: string }>(`insert into public.match_squads (club_id, match_id) values ($1, $2) returning id`, [CLUB, match])).id;
    await db.query(`insert into public.match_squad_players (club_id, squad_id, player_id, shirt_number) values ($1, $2, $3, 8)`, [CLUB, squad, me]);
    expect(await j(u.player, "player_convocations()")).toHaveLength(0);
    await db.query(`update public.match_squads set status = 'publie' where id = $1`, [squad]);
    const c = await j(u.player, "player_convocations()");
    expect(c).toEqual([expect.objectContaining({ opponent: "Adversaire", status: "convoquee", shirt_number: 8 })]);
    expect(await j(u.player2, "player_convocations()")).toHaveLength(0);
  });
});
