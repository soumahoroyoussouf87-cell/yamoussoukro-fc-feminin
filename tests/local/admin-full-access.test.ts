/**
 * Migration 031 : l'Administrateur (super admin) a toutes les permissions,
 * y compris celles créées plus tard, sans cumuler d'autres rôles.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, type Db } from "./pg-harness";

let db: Db;
let admin = "";
let player = "";

const missing = async () =>
  (await db.query<{ code: string }>(
    `select p.code from public.permissions p
     where not exists (select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
                       where r.code = 'admin' and rp.permission_id = p.id) order by 1`)).rows.map((r) => r.code);

beforeAll(async () => {
  db = await createLocalDb();
  admin = await makeUser(db, "superadmin", "admin");
  player = (await db.query<{ id: string }>(`insert into public.players (club_id, first_name, last_name) values ($1, 'Test', 'ADMIN') returning id`, [CLUB])).rows[0].id;
}, 60_000);

describe("Administrateur = accès complet", () => {
  it("possède toutes les permissions existantes", async () => {
    expect(await missing()).toEqual([]);
    const perms = (await as<{ c: string }>(db, admin, `select public.my_permissions($1) c`, [CLUB])).map((r) => r.c);
    for (const c of ["medical.read", "medical.write", "medical.report.read", "lineups.read_draft", "lineups.validate", "video.read",
      "evaluations.validate", "frameworks.manage", "sportscience.write", "planning.validate", "delegations.validate", "players.documents.write", "users.manage"]) {
      expect(perms).toContain(c);
    }
  });

  it("reçoit automatiquement une permission créée plus tard", async () => {
    await db.query(`insert into public.permissions (code, module, label) values ('futur.module', 'test', 'Futur')`);
    expect(await missing()).toEqual([]);
    const [r] = await as<{ ok: boolean }>(db, admin, `select app.has_permission($1, 'futur.module') ok`, [CLUB]);
    expect(r.ok).toBe(true);
  });

  it("gère le dossier médical sans le rôle Staff médical", async () => {
    const [r] = await as<{ id: string }>(db, admin,
      `select public.medical_save_injury($1, null, $2, '2026-12-01', 'entrainement', 'sans_contact', 'cheville', 'gauche', null, 'Repos') id`, [CLUB, player]);
    expect(r.id).toBeTruthy();
    const [l] = await as<{ j: unknown[] }>(db, admin, `select public.medical_injuries($1) j`, [CLUB]);
    expect(l.j).toHaveLength(1);
  });
});
