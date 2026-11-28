/**
 * Phase 4 · livraison 3 — Codification, playlists, annotations (migration 017) sur les VRAIES migrations (PGlite).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { drawingSchema } from "@/lib/video/drawing";
import { as, CLUB, createLocalDb, makeUser, tryAs, type Db } from "./pg-harness";

let db: Db;
const u: Record<string, string> = {};
let player = "", foreign = "", club2 = "", video = "", clip = "", foreignClip = "", playlist = "";

const one = async <T,>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];

beforeAll(async () => {
  db = await createLocalDb();
  for (const [k, role] of [["coach", "head_coach"], ["analyst", "video_analyst"], ["comm", "communication"], ["player", "player"]] as const) {
    u[k] = await makeUser(db, k, role);
  }
  player = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Awa', 'CODE') returning id`, [CLUB])).id;
  club2 = (await one<{ id: string }>(`insert into public.clubs (name) values ('Autre club') returning id`)).id;
  foreign = (await one<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Hors', 'CLUB') returning id`, [club2])).id;
  video = (await one<{ id: string }>(`insert into public.videos (club_id, title, external_id, duration_s) values ($1, 'Match J4', 'dQw4w9WgXcQ', 5400) returning id`, [CLUB])).id;
  clip = (await one<{ id: string }>(`insert into public.video_clips (club_id, video_id, title, start_s, end_s) values ($1, $2, 'Bloc bas', 100, 130) returning id`, [CLUB, video])).id;
  const v2 = (await one<{ id: string }>(`insert into public.videos (club_id, title, external_id) values ($1, 'Autre', 'aaaaaaaaaaa') returning id`, [club2])).id;
  foreignClip = (await one<{ id: string }>(`insert into public.video_clips (club_id, video_id, title, start_s, end_s) values ($1, $2, 'Étrangère', 1, 5) returning id`, [club2, v2])).id;
}, 60_000);

describe("Codification", () => {
  it("boutons : touche unique, I et O réservées, marges bornées", async () => {
    await as(db, u.analyst, `insert into public.video_code_buttons (club_id, label, hotkey, qualification, pre_s, post_s) values ($1, 'Perte de balle', 'p', 'a_corriger', 5, 10)`, [CLUB]);
    expect(await tryAs(db, u.analyst, `insert into public.video_code_buttons (club_id, label, hotkey) values ($1, 'Pressing', 'p')`, [CLUB])).toMatch(/duplicate|unique/i);
    expect(await tryAs(db, u.analyst, `insert into public.video_code_buttons (club_id, label, hotkey) values ($1, 'Interdit', 'i')`, [CLUB])).toMatch(/check|contrainte/);
    expect(await tryAs(db, u.analyst, `insert into public.video_code_buttons (club_id, label, pre_s) values ($1, 'Trop long', 90)`, [CLUB])).toMatch(/check|contrainte/);
    expect(await tryAs(db, u.comm, `insert into public.video_code_buttons (club_id, label) values ($1, 'Comm')`, [CLUB])).toMatch(/row-level security/);
  });
});

describe("Playlists", () => {
  it("ordre de passage, séquence et joueuse du club uniquement, pas de doublon", async () => {
    playlist = (await as<{ id: string }>(db, u.coach, `insert into public.video_playlists (club_id, title, purpose, player_id) values ($1, 'Retour individuel', 'individuel', $2) returning id`, [CLUB, player]))[0].id;
    await as(db, u.coach, `insert into public.playlist_items (club_id, playlist_id, clip_id, sort_order, note) values ($1, $2, $3, 1, 'Regarde ta position')`, [CLUB, playlist, clip]);
    expect(await tryAs(db, u.coach, `insert into public.playlist_items (club_id, playlist_id, clip_id, sort_order) values ($1, $2, $3, 2)`, [CLUB, playlist, clip])).toMatch(/duplicate|unique/i);
    expect(await tryAs(db, u.coach, `insert into public.playlist_items (club_id, playlist_id, clip_id) values ($1, $2, $3)`, [CLUB, playlist, foreignClip])).toMatch(/autre club/);
    expect(await tryAs(db, u.coach, `insert into public.video_playlists (club_id, title, player_id) values ($1, 'Hors club', $2)`, [CLUB, foreign])).toMatch(/autre club/);
  });

  it("supprimer une séquence la retire des playlists ; la playlist reste", async () => {
    const tmp = (await as<{ id: string }>(db, u.coach, `insert into public.video_clips (club_id, video_id, title, start_s, end_s) values ($1, $2, 'Temporaire', 200, 210) returning id`, [CLUB, video]))[0].id;
    await as(db, u.coach, `insert into public.playlist_items (club_id, playlist_id, clip_id, sort_order) values ($1, $2, $3, 2)`, [CLUB, playlist, tmp]);
    await as(db, u.coach, `delete from public.video_clips where id = $1`, [tmp]);
    expect((await one<{ c: number }>(`select count(*)::int c from public.playlist_items where playlist_id = $1`, [playlist])).c).toBe(1);
  });
});

describe("Annotations", () => {
  it("dessin validé, instant dans la séquence, séquence non raccourcie sous une annotation", async () => {
    const drawing = drawingSchema.parse([{ t: "arrow", c: "#facc15", p: [[0.1, 0.2], [0.5, 0.6]] }, { t: "circle", c: "#ef4444", p: [[0.5, 0.5], [0.6, 0.6]] }]);
    await as(db, u.analyst, `insert into public.clip_annotations (club_id, clip_id, at_s, caption, drawing) values ($1, $2, 120, 'Fermer l''axe', $3::jsonb)`, [CLUB, clip, JSON.stringify(drawing)]);
    expect(await tryAs(db, u.analyst, `insert into public.clip_annotations (club_id, clip_id, at_s, caption) values ($1, $2, 150, 'Hors séquence')`, [CLUB, clip])).toMatch(/dans la séquence/);
    expect(await tryAs(db, u.analyst, `insert into public.clip_annotations (club_id, clip_id, at_s) values ($1, $2, 110)`, [CLUB, clip])).toMatch(/check|contrainte/);
    expect(await tryAs(db, u.analyst, `update public.video_clips set end_s = 115 where id = $1`, [clip])).toMatch(/annotations sortiraient/);
    expect(() => drawingSchema.parse([{ t: "arrow", c: "red", p: [[0, 0], [2, 1]] }])).toThrow();
    expect(() => drawingSchema.parse([{ t: "script", c: "#facc15", p: [] }])).toThrow();
  });

  it("confidentialité : communication et joueuses ne voient ni playlists, ni annotations, ni boutons", async () => {
    expect(await as(db, u.coach, `select id from public.clip_annotations`)).toHaveLength(1);
    for (const k of ["comm", "player"]) {
      for (const t of ["video_playlists", "playlist_items", "clip_annotations", "video_code_buttons"]) {
        expect(await as(db, u[k], `select id from public.${t}`)).toHaveLength(0);
      }
    }
  });
});
