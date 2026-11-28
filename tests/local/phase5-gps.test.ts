/**
 * Phase 5 · livraison 2 — Données GPS importées (migration 019) sur les VRAIES migrations (PGlite).
 * Bornes et cohérence des mesures, unicité joueuse/exercice, gardes de club et de date, RLS par rôle.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, tryAs, type Db } from "./pg-harness";

let db: Db;
const u: Record<string, string> = {};
let player = "";
let other = "";
let club2 = "";
let gps = "";

const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const insSession = `insert into public.gps_sessions (club_id, session_date, label, source, file_name) values ($1, $2, $3, 'statsports', 'export.csv') returning id`;
const insMetric = `insert into public.gps_metrics (club_id, gps_session_id, player_id, drill, duration_min, total_distance_m, hsr_distance_m, max_speed_kmh, raw)
  values ($1, $2, $3, $4, $5, $6, $7, $8, '{"Player Name":"Test"}') returning id`;

beforeAll(async () => {
  db = await createLocalDb();
  for (const [k, role] of [["fitness", "fitness_coach"], ["coach", "head_coach"], ["assistant", "assistant_coach"], ["medical", "medical_staff"],
    ["analyst", "video_analyst"], ["comm", "communication"], ["player", "player"]] as const) {
    u[k] = await makeUser(db, k, role);
  }
  player = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Test', 'GPS') returning id`, [CLUB])).id;
  club2 = (await one<{ id: string }>(`insert into public.clubs (name, short_name) values ('Autre club', 'AC') returning id`)).id;
  other = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Autre', 'CLUB') returning id`, [club2])).id;
}, 60_000);

describe("Importation GPS (§38)", () => {
  it("le préparateur et l'entraîneur principal importent ; l'adjoint, le médical, l'analyste et la communication non", async () => {
    gps = (await as<{ id: string }>(db, u.fitness, insSession, [CLUB, "2026-11-27", "Séance du 27/11"]))[0].id;
    expect(await as(db, u.coach, insSession, [CLUB, "2026-11-26", "Séance du 26/11"])).toHaveLength(1);
    for (const k of ["assistant", "medical", "analyst", "comm", "player"]) {
      expect(await tryAs(db, u[k], insSession, [CLUB, "2026-11-25", "Refusé"])).toMatch(/row-level security/);
    }
  });

  it("pas de date future, pas d'importation pour un autre club", async () => {
    expect(await tryAs(db, u.fitness, insSession, [CLUB, "2099-01-01", "Futur"])).toMatch(/date future/);
    expect(await tryAs(db, u.fitness, insSession, [club2, "2026-11-27", "Autre club"])).toMatch(/row-level security/);
  });

  it("une mesure par joueuse et par exercice, valeurs du fichier conservées telles quelles", async () => {
    await as(db, u.fitness, insMetric, [CLUB, gps, player, "", 92.2, 7812.4, 512.3, 29.5]);
    await as(db, u.fitness, insMetric, [CLUB, gps, player, "Jeu réduit", 20, 1900, null, null]);
    expect(await tryAs(db, u.fitness, insMetric, [CLUB, gps, player, "", 90, 7000, null, null])).toMatch(/duplicate key|unique/);
    const r = await one<{ total_distance_m: string; raw: Record<string, string> }>(`select total_distance_m, raw from public.gps_metrics where gps_session_id = $1 and drill = ''`, [gps]);
    expect(Number(r.total_distance_m)).toBe(7812.4);
    expect(r.raw["Player Name"]).toBe("Test");
  });

  it("valeurs hors limites ou incohérentes refusées, mesure vide refusée", async () => {
    expect(await tryAs(db, u.fitness, insMetric, [CLUB, gps, player, "A", null, null, null, 52])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, insMetric, [CLUB, gps, player, "B", null, 1000, 2000, null])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, insMetric, [CLUB, gps, player, "C", null, null, null, null])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, `insert into public.gps_metrics (club_id, gps_session_id, player_id, hr_avg, hr_max) values ($1, $2, $3, 180, 170)`, [CLUB, gps, player])).toMatch(/check/);
  });

  it("joueuse d'un autre club refusée, une mesure ne change pas d'importation", async () => {
    expect(await tryAs(db, u.fitness, insMetric, [CLUB, gps, other, "", 90, 7000, null, null])).toMatch(/incohérente/);
    const second = (await one<{ id: string }>(`select id from public.gps_sessions where label = 'Séance du 26/11'`)).id;
    expect(await tryAs(db, u.fitness, `update public.gps_metrics set gps_session_id = $1 where gps_session_id = $2`, [second, gps])).toMatch(/ne change pas/);
  });

  it("lecture sportscience.read (staff technique et médical) ; rien pour l'analyste, la communication et les joueuses", async () => {
    for (const k of ["fitness", "coach", "assistant", "medical"]) expect(await as(db, u[k], `select id from public.gps_metrics`)).toHaveLength(2);
    for (const k of ["analyst", "comm", "player"]) {
      expect(await as(db, u[k], `select id from public.gps_metrics`)).toHaveLength(0);
      expect(await as(db, u[k], `select id from public.gps_sessions`)).toHaveLength(0);
    }
  });

  it("la suppression d'une importation retire ses mesures et laisse une trace d'audit", async () => {
    expect(await as(db, u.assistant, `delete from public.gps_sessions where id = $1 returning id`, [gps])).toHaveLength(0);
    expect(await as(db, u.fitness, `delete from public.gps_sessions where id = $1 returning id`, [gps])).toHaveLength(1);
    expect((await one<{ n: number }>(`select count(*)::int n from public.gps_metrics where gps_session_id = $1`, [gps])).n).toBe(0);
    expect((await one<{ n: number }>(`select count(*)::int n from public.audit_logs where record_id = $1 and action = 'DELETE'`, [gps])).n).toBe(1);
  });
});
