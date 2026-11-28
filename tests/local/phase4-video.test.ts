/**
 * Phase 4 · livraison 2 — Vidéothèque (migration 016) sur les VRAIES migrations (PGlite).
 * Identifiant YouTube contrôlé, doublon refusé, séquence = intervalle valide, joueuses du club, confidentialité.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, tryAs, type Db } from "./pg-harness";

let db: Db;
const u: Record<string, string> = {};
let player = "";
let foreign = "";
let video = "";
let clip = "";

const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

beforeAll(async () => {
  db = await createLocalDb();
  for (const [k, role] of [["coach", "head_coach"], ["analyst", "video_analyst"], ["fitness", "fitness_coach"], ["comm", "communication"], ["player", "player"]] as const) {
    u[k] = await makeUser(db, k, role);
  }
  player = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Awa', 'VIDEO') returning id`, [CLUB])).id;
  const club2 = (await one<{ id: string }>(`insert into public.clubs (name) values ('Autre club') returning id`)).id;
  foreign = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Hors', 'CLUB') returning id`, [club2])).id;
}, 60_000);

describe("Vidéothèque", () => {
  it("l'analyste vidéo ajoute une vidéo ; identifiant contrôlé, doublon refusé", async () => {
    video = (await as<{ id: string }>(db, u.analyst, `insert into public.videos (club_id, title, kind, external_id, duration_s) values ($1, 'Match J3', 'match', 'dQw4w9WgXcQ', 5400) returning id`, [CLUB]))[0].id;
    expect(await tryAs(db, u.analyst, `insert into public.videos (club_id, title, external_id) values ($1, 'Doublon', 'dQw4w9WgXcQ')`, [CLUB])).toMatch(/duplicate|unique|doublon/i);
    expect(await tryAs(db, u.analyst, `insert into public.videos (club_id, title, external_id) values ($1, 'Lien piégé', 'abc"><script')`, [CLUB])).toMatch(/check|contrainte/);
  });

  it("séquence : intervalle valide, dans la durée, joueuses du club uniquement", async () => {
    clip = (await as<{ id: string }>(db, u.analyst, `insert into public.video_clips (club_id, video_id, title, start_s, end_s, scope, qualification) values ($1, $2, 'Pressing haut', 750, 790, 'individuel', 'positive') returning id`, [CLUB, video]))[0].id;
    await as(db, u.analyst, `insert into public.clip_players (club_id, clip_id, player_id) values ($1, $2, $3)`, [CLUB, clip, player]);
    expect(await tryAs(db, u.analyst, `insert into public.video_clips (club_id, video_id, title, start_s, end_s) values ($1, $2, 'À l''envers', 800, 790)`, [CLUB, video])).toMatch(/check|contrainte/);
    expect(await tryAs(db, u.analyst, `insert into public.video_clips (club_id, video_id, title, start_s, end_s) values ($1, $2, 'Trop loin', 5500, 5520)`, [CLUB, video])).toMatch(/durée/);
    expect(await tryAs(db, u.analyst, `insert into public.video_clips (club_id, video_id, title, start_s, end_s, scope) values ($1, $2, 'Sans secteur', 10, 20, 'sectoriel')`, [CLUB, video])).toMatch(/check|contrainte/);
    expect(await tryAs(db, u.analyst, `insert into public.clip_players (club_id, clip_id, player_id) values ($1, $2, $3)`, [CLUB, clip, foreign])).toMatch(/autre club/);
    expect(await tryAs(db, u.analyst, `update public.videos set external_id = 'aaaaaaaaaaa' where id = $1`, [video])).toMatch(/lien ne peut plus changer/);
  });

  it("confidentialité : préparateur physique en lecture seule ; communication et joueuses sans accès", async () => {
    expect(await as(db, u.fitness, `select id from public.videos`)).toHaveLength(0);
    expect(await as(db, u.coach, `select id from public.video_clips`)).toHaveLength(1);
    for (const k of ["comm", "player"]) {
      expect(await as(db, u[k], `select id from public.videos`)).toHaveLength(0);
      expect(await as(db, u[k], `select id from public.video_clips`)).toHaveLength(0);
      expect(await as(db, u[k], `select id from public.clip_players`)).toHaveLength(0);
    }
    expect(await tryAs(db, u.comm, `insert into public.videos (club_id, title, external_id) values ($1, 'Essai', 'bbbbbbbbbbb')`, [CLUB])).toMatch(/row-level security/);
  });

  it("suppression de la vidéo : séquences et liens joueuses supprimés avec elle", async () => {
    expect(await as(db, u.coach, `delete from public.videos where id = $1 returning id`, [video])).toHaveLength(1);
    expect((await one<{ c: number }>(`select count(*)::int c from public.clip_players where clip_id = $1`, [clip])).c).toBe(0);
  });
});
