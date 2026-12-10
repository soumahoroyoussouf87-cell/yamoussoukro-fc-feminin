/**
 * Rôle « Secrétaire générale féminine » (migration 029) sur les VRAIES migrations (PGlite).
 * Administration (licences, délégations, rencontres) sans médical, vidéo, évaluations ni comptes.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { as, CLUB, createLocalDb, makeUser, type Db } from "./pg-harness";

let db: Db;
let sg = "";

const perms = async () =>
  (await db.query<{ code: string }>(
    `select p.code from public.role_permissions rp join public.roles r on r.id = rp.role_id
     join public.permissions p on p.id = rp.permission_id where r.code = 'general_secretary' order by 1`)).rows.map((r) => r.code);

beforeAll(async () => {
  db = await createLocalDb();
  sg = await makeUser(db, "sg", "general_secretary");
}, 60_000);

describe("Secrétaire générale féminine", () => {
  it("existe dans la liste des rôles du staff", async () => {
    const r = (await db.query<{ label: string; is_staff: boolean }>(`select label, is_staff from public.roles where code = 'general_secretary'`)).rows[0];
    expect(r).toEqual({ label: "Secrétaire générale féminine", is_staff: true });
  });

  it("gère licences, documents, délégations et rencontres", async () => {
    const p = await perms();
    for (const c of ["players.documents.read", "players.documents.write", "delegations.write", "matches.write", "planning.read", "reports.read", "roadmaps.write"]) {
      expect(p).toContain(c);
    }
  });

  it("n'a aucun accès médical, vidéo, évaluations, compositions provisoires ni comptes", async () => {
    const p = await perms();
    for (const c of ["medical.read", "medical.write", "medical.report.read", "video.read", "evaluations.read", "lineups.read_draft", "users.manage", "audit.read", "backups.manage"]) {
      expect(p).not.toContain(c);
    }
    const [r] = await as<{ lic: boolean; med: boolean }>(db, sg,
      `select app.has_permission($1, 'players.documents.read') lic, app.has_permission($1, 'medical.read') med`, [CLUB]);
    expect(r).toEqual({ lic: true, med: false });
  });
});
