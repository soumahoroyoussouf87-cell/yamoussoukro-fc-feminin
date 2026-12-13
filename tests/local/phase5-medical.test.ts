/**
 * Phase 5 · livraison 3 — Suivi médical et récupération (migration 020) sur les VRAIES migrations (PGlite).
 * Schéma `medical` fermé à l'API, accès par fonctions réservées au staff médical, disponibilité sportive
 * synchronisée sans détail médical, journal médical séparé, questionnaire de récupération.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, tryAs, type Db } from "./pg-harness";

let db: Db;
const u: Record<string, string> = {};
let player = "";
let other = "";
let injury = "";

const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const save = `select public.medical_save_injury($1, $2, $3, $4, 'entrainement', 'sans_contact', 'cuisse_arriere', 'droite', $5, 'Glace, repos') id`;
const avail = async () => one<{ status: string; reason: string | null; sporting_note: string | null }>(
  `select status::text, reason::text, sporting_note from public.player_current_availability where player_id = $1`, [player]);

beforeAll(async () => {
  db = await createLocalDb();
  for (const [k, role] of [["medical", "medical_staff"], ["fitness", "fitness_coach"], ["coach", "head_coach"], ["assistant", "assistant_coach"],
    ["analyst", "video_analyst"], ["comm", "communication"], ["admin", "admin"], ["player", "player"]] as const) {
    u[k] = await makeUser(db, k, role);
  }
  player = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Test', 'MEDICAL') returning id`, [CLUB])).id;
  const club2 = (await one<{ id: string }>(`insert into public.clubs (name, short_name) values ('Autre club', 'AC') returning id`)).id;
  other = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Autre', 'CLUB') returning id`, [club2])).id;
}, 60_000);

describe("Dossier médical (§38, schéma medical)", () => {
  it("seuls le staff médical et l'administrateur déclarent une blessure", async () => {
    for (const k of ["fitness", "coach", "assistant", "analyst", "comm", "player"]) {
      expect(await tryAs(db, u[k], save, [CLUB, null, player, "2026-11-20", "2026-12-05"])).toMatch(/staff médical/);
    }
    injury = (await as<{ id: string }>(db, u.medical, save, [CLUB, null, player, "2026-11-20", "2026-12-05"]))[0].id;
    expect(injury).toBeTruthy();
  });

  it("le schéma medical n'est lisible par personne en direct, même le staff médical", async () => {
    for (const k of ["medical", "coach", "admin"]) {
      expect(await tryAs(db, u[k], `select * from medical.injuries`)).toMatch(/permission denied/);
      expect(await tryAs(db, u[k], `select * from medical.audit_logs`)).toMatch(/permission denied/);
      expect(await tryAs(db, u[k], `select medical.sync_injury($1)`, [injury])).toMatch(/permission denied/);
    }
  });

  it("lecture réservée au staff médical (et à l'administrateur), sans diagnostic", async () => {
    const r = (await as<{ j: Record<string, unknown>[] }>(db, u.medical, `select public.medical_injuries($1) j`, [CLUB]))[0].j;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ body_zone: "cuisse_arriere", side: "droite", phase: "soins", care_notes: "Glace, repos" });
    expect(r[0]).not.toHaveProperty("availability_id");
    expect((r[0].steps as unknown[]).length).toBe(1);
    for (const k of ["fitness", "coach", "assistant", "player"]) {
      expect(await tryAs(db, u[k], `select public.medical_injuries($1)`, [CLUB])).toMatch(/staff médical/);
    }
  });

  it("le reste du staff voit seulement « indisponible · blessure »", async () => {
    expect(await avail()).toEqual({ status: "indisponible", reason: "blessure", sporting_note: null });
    const seen = await as<{ status: string; expected_end_on: string }>(db, u.coach,
      `select status::text, expected_end_on::text from public.player_current_availability where player_id = $1`, [player]);
    expect(seen[0]).toEqual({ status: "indisponible", expected_end_on: "2026-12-05" });
  });

  it("les étapes du retour au jeu mettent à jour la disponibilité", async () => {
    await as(db, u.medical, `select public.medical_add_step($1, '2026-11-24', 'reathletisation', 'Vélo')`, [injury]);
    await as(db, u.medical, `select public.medical_add_step($1, '2026-11-26', 'reprise_partielle', null)`, [injury]);
    expect((await avail()).status).toBe("restreinte");
    const step = (await as<{ id: string }>(db, u.medical, `select public.medical_add_step($1, '2026-11-27', 'reprise_complete', null) id`, [injury]))[0].id;
    expect((await avail()).status).toBe("disponible");
    expect((await one<{ r: string; p: string }>(`select returned_on::text r, phase p from medical.injuries where id = $1`, [injury]))).toEqual({ r: "2026-11-27", p: "reprise_complete" });
    // Dernier jour d'indisponibilité = la veille de la reprise complète.
    expect((await one<{ e: string }>(`select ended_on::text e from public.player_availability where player_id = $1`, [player])).e).toBe("2026-11-26");
    await as(db, u.medical, `select public.medical_delete_step($1)`, [step]);
    expect((await avail()).status).toBe("restreinte");
    expect((await one<{ r: string | null }>(`select returned_on r from medical.injuries where id = $1`, [injury])).r).toBeNull();
  });

  it("dates et joueuses contrôlées, première étape protégée", async () => {
    expect(await tryAs(db, u.medical, `select public.medical_add_step($1, '2099-01-01', 'soins', null)`, [injury])).toMatch(/future/);
    expect(await tryAs(db, u.medical, `select public.medical_add_step($1, '2026-11-01', 'soins', null)`, [injury])).toMatch(/précéder/);
    expect(await tryAs(db, u.medical, save, [CLUB, null, other, "2026-11-20", null])).toMatch(/autre club/);
    expect(await tryAs(db, u.medical, `select public.medical_add_step($1, '2026-11-25', 'guerison', null)`, [injury])).toMatch(/check/);
    const first = (await one<{ id: string }>(`select id from medical.injury_steps where injury_id = $1 order by step_on limit 1`, [injury])).id;
    await as(db, u.medical, `select public.medical_delete_step($1)`, [first]);
    const last = await db.query<{ id: string }>(`select id from medical.injury_steps where injury_id = $1`, [injury]);
    for (const r of last.rows.slice(1)) await as(db, u.medical, `select public.medical_delete_step($1)`, [r.id]);
    expect(await tryAs(db, u.medical, `select public.medical_delete_step($1)`, [last.rows[0].id])).toMatch(/première étape/);
  });

  it("journal médical séparé : rien de médical dans le journal général", async () => {
    expect((await one<{ n: number }>(`select count(*)::int n from medical.audit_logs where record_id = $1`, [injury])).n).toBeGreaterThan(0);
    expect((await one<{ n: number }>(`select count(*)::int n from public.audit_logs where table_name in ('injuries', 'injury_steps')`)).n).toBe(0);
    expect((await one<{ n: number }>(`select count(*)::int n from public.audit_logs where new_data::text ilike '%cuisse%' or new_data::text ilike '%Glace%'`)).n).toBe(0);
  });

  it("supprimer la blessure retire aussi la disponibilité créée", async () => {
    expect(await tryAs(db, u.coach, `select public.medical_delete_injury($1)`, [injury])).toMatch(/staff médical/);
    await as(db, u.medical, `select public.medical_delete_injury($1)`, [injury]);
    expect((await avail()).status).toBe("disponible");
    expect((await one<{ n: number }>(`select count(*)::int n from public.player_availability where player_id = $1`, [player])).n).toBe(0);
  });
});

describe("Récupération (questionnaire facultatif)", () => {
  const ins = `insert into public.wellness_records (club_id, player_id, recorded_on, sleep_hours, sleep_quality, fatigue) values ($1, $2, $3, 7.5, 4, 2) returning id`;
  it("saisie par la sport science et le médical, pas par les autres", async () => {
    expect(await as(db, u.fitness, ins, [CLUB, player, "2026-11-25"])).toHaveLength(1);
    expect(await as(db, u.medical, ins, [CLUB, player, "2026-11-26"])).toHaveLength(1);
    expect(await as(db, u.coach, ins, [CLUB, player, "2026-11-27"])).toHaveLength(1);
    for (const k of ["assistant", "analyst", "comm", "player"]) {
      expect(await tryAs(db, u[k], ins, [CLUB, player, "2026-11-24"])).toMatch(/row-level security/);
    }
  });
  it("une réponse par jour, échelles 1-5, pas de date future ni de réponse vide", async () => {
    expect(await tryAs(db, u.fitness, ins, [CLUB, player, "2026-11-25"])).toMatch(/duplicate key|unique/);
    expect(await tryAs(db, u.fitness, ins, [CLUB, player, "2099-01-01"])).toMatch(/future/);
    expect(await tryAs(db, u.fitness, `insert into public.wellness_records (club_id, player_id, recorded_on, fatigue) values ($1, $2, '2026-11-20', 6)`, [CLUB, player])).toMatch(/check/);
    expect(await tryAs(db, u.fitness, `insert into public.wellness_records (club_id, player_id, recorded_on) values ($1, $2, '2026-11-20')`, [CLUB, player])).toMatch(/check/);
  });
  it("lecture : staff technique et médical ; rien pour l'analyste, la communication, les joueuses ; hors journal général", async () => {
    for (const k of ["fitness", "medical", "coach", "assistant", "admin"]) expect(await as(db, u[k], `select id from public.wellness_records`)).toHaveLength(3);
    for (const k of ["analyst", "comm", "player"]) expect(await as(db, u[k], `select id from public.wellness_records`)).toHaveLength(0);
    expect((await one<{ n: number }>(`select count(*)::int n from public.audit_logs where table_name = 'wellness_records'`)).n).toBe(0);
  });
});
