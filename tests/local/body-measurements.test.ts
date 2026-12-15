/**
 * Migration 032 : pesées (poids, taille, IMC calculé), droits et taille de la fiche.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, tryAs, type Db } from "./pg-harness";

let db: Db;
let coach = "";
let analyst = "";
let player = "";

beforeAll(async () => {
  db = await createLocalDb();
  coach = await makeUser(db, "coach", "head_coach");
  analyst = await makeUser(db, "analyste", "video_analyst");
  player = (await db.query<{ id: string }>(`insert into public.players (club_id, first_name, last_name, height_cm) values ($1, 'Debora', 'AZANIN', 160) returning id`, [CLUB])).rows[0].id;
}, 60_000);

const ins = (user: string, d: string, w: number, h: number) =>
  tryAs(db, user, `insert into public.body_measurements (club_id, player_id, measured_on, weight_kg, height_cm) values ($1, $2, $3, $4, $5)`, [CLUB, player, d, w, h]);

describe("Pesées", () => {
  it("calcule l'IMC et met la taille de la fiche à jour", async () => {
    expect(await ins(coach, "2026-10-31", 61, 165)).toBeNull();
    expect(await ins(coach, "2026-12-15", 66, 165)).toBeNull();
    const rows = await as<{ measured_on: string; bmi: string }>(db, coach, `select measured_on::text, bmi::text from public.body_measurements order by 1`);
    expect(rows.map((r) => r.bmi)).toEqual(["22.4", "24.2"]);
    const [p] = (await db.query<{ height_cm: number }>(`select height_cm from public.players where id = $1`, [player])).rows;
    expect(p.height_cm).toBe(165);
  });

  it("une pesée plus ancienne ne remplace pas la taille actuelle", async () => {
    expect(await ins(coach, "2026-09-01", 59, 163)).toBeNull();
    const [p] = (await db.query<{ height_cm: number }>(`select height_cm from public.players where id = $1`, [player])).rows;
    expect(p.height_cm).toBe(165);
  });

  it("refuse une date future, un doublon et un poids aberrant", async () => {
    expect(await ins(coach, "2099-01-01", 60, 165)).toMatch(/future/);
    expect(await ins(coach, "2026-12-15", 60, 165)).toBeTruthy();
    expect(await ins(coach, "2026-11-15", 250, 165)).toBeTruthy();
  });

  it("réserve la saisie au staff sport science / médical", async () => {
    expect(await ins(analyst, "2026-11-20", 62, 165)).toBeTruthy();
  });
});
