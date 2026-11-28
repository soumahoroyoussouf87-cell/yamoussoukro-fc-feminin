/**
 * Phase 5 · livraison 1 — Tests physiques et charges (migration 018) sur les VRAIES migrations (PGlite).
 * Protocoles types, versionnage, copie du protocole et meilleur essai calculés par la base,
 * circuit de validation et verrouillage, RPE de match et séances complémentaires, RLS par rôle.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, TEAM, tryAs, type Db } from "./pg-harness";

let db: Db;
const u: Record<string, string> = {};
let player = "";
let other = "";
const prot: Record<string, string> = {};
let session = "";
let match = "";

const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

beforeAll(async () => {
  db = await createLocalDb();
  for (const [k, role] of [["fitness", "fitness_coach"], ["coach", "head_coach"], ["assistant", "assistant_coach"], ["medical", "medical_staff"],
    ["analyst", "video_analyst"], ["comm", "communication"], ["admin", "admin"], ["player", "player"]] as const) {
    u[k] = await makeUser(db, k, role);
  }
  player = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Test', 'PHYSIQUE') returning id`, [CLUB])).id;
  const club2 = (await one<{ id: string }>(`insert into public.clubs (name, short_name) values ('Autre club', 'AC') returning id`)).id;
  other = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Autre', 'CLUB') returning id`, [club2])).id;
  for (const r of (await db.query<{ id: string; code: string }>(`select id, code from public.physical_test_protocols where club_id = $1`, [CLUB])).rows) prot[r.code] = r.id;
  const season = (await one<{ id: string }>(`insert into public.seasons (club_id, label, starts_on, ends_on) values ($1, '2026-2027', '2026-08-01', '2027-06-30') returning id`, [CLUB])).id;
  const opp = (await one<{ id: string }>(`insert into public.opponents (club_id, name) values ($1, 'Adversaire test') returning id`, [CLUB])).id;
  match = (await one<{ id: string }>(`insert into public.matches (club_id, team_id, season_id, opponent_id, kickoff_at) values ($1, $2, $3, $4, '2026-11-22 15:00:00+00') returning id`,
    [CLUB, TEAM, season, opp])).id;
}, 60_000);

describe("Protocoles types (§38)", () => {
  it("11 protocoles, toutes les qualités athlétiques, sans barème ni résultat", async () => {
    expect(Object.keys(prot)).toHaveLength(11);
    const q = await db.query<{ quality: string }>(`select distinct quality from public.physical_test_protocols where club_id = $1`, [CLUB]);
    expect(q.rows).toHaveLength(10);
    expect((await one<{ n: number }>(`select count(*)::int n from public.physical_test_protocols where ref_best is not null`)).n).toBe(0);
    expect((await one<{ n: number }>(`select count(*)::int n from public.physical_test_results`)).n).toBe(0);
  });

  it("un nouveau club reçoit les protocoles types", async () => {
    expect((await one<{ n: number }>(`select count(*)::int n from public.physical_test_protocols p join public.clubs c on c.id = p.club_id where c.name = 'Autre club'`)).n).toBe(11);
  });

  it("lecture sportscience.read ; aucune lecture pour l'analyste, la communication, l'admin et les joueuses", async () => {
    for (const k of ["fitness", "coach", "assistant", "medical"]) expect(await as(db, u[k], `select id from public.physical_test_protocols where club_id = $1`, [CLUB])).toHaveLength(11);
    for (const k of ["analyst", "comm", "admin", "player"]) expect(await as(db, u[k], `select id from public.physical_test_protocols`)).toHaveLength(0);
  });

  it("gestion par sportscience.write (préparateur, entraîneur principal), versionnage, pas de suppression", async () => {
    expect(await as(db, u.assistant, `update public.physical_test_protocols set name = 'X' where id = $1 returning id`, [prot.sprint_10m])).toHaveLength(0);
    await as(db, u.fitness, `update public.physical_test_protocols set name = 'Sprint 10 m départ arrêté' where id = $1`, [prot.sprint_10m]);
    expect((await one<{ v: number }>(`select version_no v from public.physical_test_protocols where id = $1`, [prot.sprint_10m])).v).toBe(1);
    await as(db, u.coach, `update public.physical_test_protocols set ref_best = 1.7, ref_limit = 2.3 where id = $1`, [prot.sprint_10m]);
    expect((await one<{ v: number }>(`select version_no v from public.physical_test_protocols where id = $1`, [prot.sprint_10m])).v).toBe(2);
    // Barème dans le mauvais sens et changement d'unité refusés.
    expect(await tryAs(db, u.fitness, `update public.physical_test_protocols set ref_best = 2.3, ref_limit = 1.7 where id = $1`, [prot.sprint_10m])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, `update public.physical_test_protocols set unit = 'm' where id = $1`, [prot.sprint_10m])).toMatch(/ne changent pas/);
    expect(await as(db, u.fitness, `delete from public.physical_test_protocols where id = $1 returning id`, [prot.sprint_10m])).toHaveLength(0);
  });
});

describe("Séances et résultats", () => {
  it("création par le préparateur ; refus pour l'adjoint et les protocoles d'un autre club", async () => {
    session = (await as<{ id: string }>(db, u.fitness,
      `insert into public.physical_test_sessions (club_id, tested_on, title, protocol_ids, player_ids) values ($1, '2026-11-20', 'Tests novembre', $2, $3) returning id`,
      [CLUB, [prot.sprint_10m, prot.cmj], [player]]))[0].id;
    expect(await tryAs(db, u.assistant, `insert into public.physical_test_sessions (club_id, tested_on, title) values ($1, '2026-11-20', 'X')`, [CLUB])).toMatch(/row-level security/);
    expect(await tryAs(db, u.fitness, `insert into public.physical_test_sessions (club_id, tested_on, title, player_ids) values ($1, '2026-11-20', 'X', $2)`, [CLUB, [other]])).toMatch(/autre club/);
  });

  it("meilleur essai selon le sens, indice selon le barème, copie de la version", async () => {
    await as(db, u.fitness, `insert into public.physical_test_results (club_id, test_session_id, protocol_id, player_id, trial_values) values ($1, $2, $3, $4, '{2.05,null,1.95}')`,
      [CLUB, session, prot.sprint_10m, player]);
    await as(db, u.fitness, `insert into public.physical_test_results (club_id, test_session_id, protocol_id, player_id, trial_values) values ($1, $2, $3, $4, '{31.5,33,32}')`,
      [CLUB, session, prot.cmj, player]);
    const r = await db.query<{ unit: string; best_value: string; index_value: string | null; protocol_version: number }>(
      `select unit, best_value, index_value, protocol_version from public.physical_test_results where test_session_id = $1 order by unit`, [session]);
    expect(r.rows.map((x) => [x.unit, Number(x.best_value), x.index_value == null ? null : Number(x.index_value), x.protocol_version]))
      .toEqual([["cm", 33, null, 1], ["s", 1.95, 58.3, 2]]);
  });

  it("refuse plus d'essais que prévu, une valeur négative et un résultat pour une joueuse d'un autre club", async () => {
    expect(await tryAs(db, u.fitness, `update public.physical_test_results set trial_values = '{30,31,32,33}' where protocol_id = $1`, [prot.cmj])).toMatch(/essais/);
    expect(await tryAs(db, u.fitness, `update public.physical_test_results set trial_values = '{-1}' where protocol_id = $1`, [prot.cmj])).toMatch(/invalide/);
    expect(await tryAs(db, u.fitness, `insert into public.physical_test_results (club_id, test_session_id, protocol_id, player_id, trial_values) values ($1, $2, $3, $4, '{30}')`,
      [CLUB, session, prot.yoyo_ir1, other])).toMatch(/incohérent/);
  });

  it("validation par sportscience.write, historisée ; verrouillage pour les autres ; la copie ne bouge plus", async () => {
    expect(await tryAs(db, u.assistant, `update public.physical_test_sessions set status = 'valide' where id = $1`, [session])).toBeNull();
    expect((await one<{ s: string }>(`select status s from public.physical_test_sessions where id = $1`, [session])).s).toBe("brouillon");
    await as(db, u.fitness, `update public.physical_test_sessions set status = 'valide' where id = $1`, [session]);
    const s = await one<{ status: string; validated_by: string }>(`select status, validated_by from public.physical_test_sessions where id = $1`, [session]);
    expect(s).toEqual({ status: "valide", validated_by: u.fitness });
    expect((await one<{ n: number }>(`select count(*)::int n from public.approval_history where entity_id = $1`, [session])).n).toBe(2);
    await as(db, u.fitness, `update public.physical_test_protocols set ref_best = 1.8, ref_limit = 2.4 where id = $1`, [prot.sprint_10m]);
    await as(db, u.fitness, `update public.physical_test_results set notes = 'Vent de face' where protocol_id = $1`, [prot.sprint_10m]);
    const r = await one<{ protocol_version: number; ref_best: string; index_value: string }>(`select protocol_version, ref_best, index_value from public.physical_test_results where protocol_id = $1`, [prot.sprint_10m]);
    expect([r.protocol_version, Number(r.ref_best), Number(r.index_value)]).toEqual([2, 1.7, 58.3]);
  });

  it("le staff médical lit les tests mais ne les modifie pas ; notification aux autres membres du staff", async () => {
    expect(await as(db, u.medical, `select id from public.physical_test_results`)).toHaveLength(2);
    expect(await as(db, u.medical, `update public.physical_test_results set notes = 'X' returning id`)).toHaveLength(0);
    expect((await one<{ n: number }>(`select count(*)::int n from public.notifications where link = $1 and user_id = $2`, [`/sport-science/tests-physiques/${session}`, u.coach])).n).toBe(1);
  });
});

describe("Charges : RPE hors entraînement", () => {
  it("RPE de match : date du coup d'envoi, sRPE calculé, une ligne par joueuse et par match", async () => {
    await as(db, u.coach, `insert into public.rpe_records (club_id, player_id, source, match_id, activity_on, minutes, rpe) values ($1, $2, 'match', $3, '2000-01-01', 90, 8)`,
      [CLUB, player, match]);
    const r = await one<{ activity_on: string; srpe: number }>(`select activity_on::text, srpe from public.rpe_records where match_id = $1`, [match]);
    expect(r).toEqual({ activity_on: "2026-11-22", srpe: 720 });
    expect(await tryAs(db, u.coach, `insert into public.rpe_records (club_id, player_id, source, match_id, activity_on, minutes, rpe) values ($1, $2, 'match', $3, '2000-01-01', 80, 7)`,
      [CLUB, player, match])).toMatch(/duplicate|unique/);
  });

  it("séance complémentaire : intitulé requis, pas de date future, RPE de 0 à 10", async () => {
    expect(await tryAs(db, u.fitness, `insert into public.rpe_records (club_id, player_id, source, activity_on, minutes, rpe) values ($1, $2, 'complementaire', '2026-11-21', 40, 5)`, [CLUB, player])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, `insert into public.rpe_records (club_id, player_id, source, activity_on, label, minutes, rpe) values ($1, $2, 'complementaire', now()::date + 3, 'Muscu', 40, 5)`, [CLUB, player])).toMatch(/future/);
    expect(await tryAs(db, u.fitness, `insert into public.rpe_records (club_id, player_id, source, activity_on, label, minutes, rpe) values ($1, $2, 'complementaire', '2026-11-21', 'Muscu', 40, 11)`, [CLUB, player])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, `insert into public.rpe_records (club_id, player_id, source, activity_on, label, minutes, rpe) values ($1, $2, 'complementaire', '2026-11-21', 'Muscu', 40, 5)`, [CLUB, player])).toBeNull();
    expect(await tryAs(db, u.fitness, `insert into public.rpe_records (club_id, player_id, source, activity_on, label, minutes, rpe) values ($1, $2, 'complementaire', '2026-11-21', 'Muscu', 40, 5)`, [CLUB, other])).toMatch(/autre club|row-level/);
  });

  it("écriture : sportscience.write ou planning.write ; lecture : sportscience.read uniquement", async () => {
    expect(await tryAs(db, u.comm, `insert into public.rpe_records (club_id, player_id, source, activity_on, label, minutes, rpe) values ($1, $2, 'autre', '2026-11-21', 'Footing', 30, 4)`, [CLUB, player])).toMatch(/row-level security/);
    expect(await as(db, u.assistant, `select id from public.rpe_records`)).toHaveLength(2);
    for (const k of ["analyst", "comm", "admin", "player"]) expect(await as(db, u[k], `select id from public.rpe_records`)).toHaveLength(0);
    expect(await as(db, u.medical, `delete from public.rpe_records returning id`)).toHaveLength(0);
  });

  it("l'entraîneur principal a désormais sportscience.write", async () => {
    expect((await one<{ n: number }>(`select count(*)::int n from public.role_permissions rp join public.roles r on r.id = rp.role_id join public.permissions p on p.id = rp.permission_id
      where r.code = 'head_coach' and p.code = 'sportscience.write'`)).n).toBe(1);
  });
});
