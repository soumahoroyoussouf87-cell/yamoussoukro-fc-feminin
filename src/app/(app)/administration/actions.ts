"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import type { FormState } from "@/app/(app)/effectif/actions";
import { PASSWORD_RULES } from "@/lib/accounts/temp-password";

const inviteSchema = z.object({
  email: z.email("E-mail invalide").transform((v) => v.toLowerCase().trim()),
  full_name: z.string().trim().min(2, "Nom requis").max(120),
  role_id: z.uuid("Rôle requis"),
  player_id: z.preprocess((v) => (v === "" ? null : v), z.uuid().nullable()),
});

/**
 * Invite (ou retrouve) un compte puis lui attribue un rôle.
 * La clé service_role n'est utilisée QUE pour l'appel d'invitation Auth, après
 * vérification de « users.manage ». L'attribution du rôle passe par le client
 * de l'administrateur : elle est donc contrôlée par la RLS et historisée.
 */
export async function inviteUser(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("users.manage");
  const parsed = inviteSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { error: "Certains champs sont invalides.", fieldErrors: fe };
  }
  const v = parsed.data;
  const supabase = await createClient();
  const { data: role } = await supabase.from("roles").select("code").eq("id", v.role_id).single();
  if (!role) return { error: "Rôle introuvable." };
  if (role.code === "player" && !v.player_id) return { error: "Choisissez la fiche joueuse à relier.", fieldErrors: { player_id: "Fiche requise" } };

  const admin = createAdminClient();
  let userId: string | null = null;
  const { data: existing } = await admin.from("profiles").select("id").eq("email", v.email).maybeSingle();
  if (existing) {
    userId = existing.id;
  } else {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(v.email, {
      data: { full_name: v.full_name },
      redirectTo: `${env.siteUrl}/auth/confirm?next=/definir-mot-de-passe`,
    });
    if (error || !data.user) return { error: "L'invitation n'a pas pu être envoyée (service e-mail ou adresse invalide)." };
    userId = data.user.id;
  }
  if (userId === ctx.userId) return { error: "Vous ne pouvez pas vous attribuer un rôle à vous-même." };

  const { error: roleErr } = await supabase.from("user_roles").insert({ user_id: userId, club_id: ctx.clubId, role_id: v.role_id });
  if (roleErr) return { error: roleErr.code === "23505" ? "Ce compte a déjà ce rôle." : "Attribution du rôle refusée." };

  if (role.code === "player" && v.player_id) {
    const { error } = await supabase.from("players").update({ profile_id: userId }).eq("id", v.player_id);
    if (error) return { error: "Rôle attribué, mais la fiche joueuse n'a pas pu être reliée (déjà reliée à un autre compte ?)." };
  }
  revalidatePath("/administration/utilisateurs");
  return { ok: existing ? "Rôle attribué au compte existant." : `Invitation envoyée à ${v.email}.` };
}

export type DirectCreateState = FormState & {
  /** Identifiants à transmettre (uniquement pour un compte NOUVELLEMENT créé). */
  credentials?: { name: string; email: string; password: string; loginUrl: string; phone: string };
};

/**
 * Crée un compte DIRECTEMENT, sans e-mail d'invitation : l'adresse est
 * confirmée d'office et le compte reçoit un mot de passe provisoire que
 * l'administrateur transmet lui-même (WhatsApp). Le drapeau
 * app_metadata.must_change_password oblige la personne à choisir son propre
 * mot de passe à la première connexion (contrôlé dans proxy.ts).
 * Si l'adresse correspond déjà à un compte, le rôle lui est simplement ajouté
 * et son mot de passe n'est PAS modifié.
 */
export async function createUserDirect(_: DirectCreateState, formData: FormData): Promise<DirectCreateState> {
  const ctx = await requirePermission("users.manage");
  const parsed = inviteSchema
    .extend({
      password: z.string().refine(PASSWORD_RULES.test, "10 caractères min., avec majuscule, minuscule et chiffre"),
      phone: z.string().trim().max(30).optional().default(""),
    })
    .safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { error: "Certains champs sont invalides.", fieldErrors: fe };
  }
  const v = parsed.data;
  const supabase = await createClient();
  const { data: role } = await supabase.from("roles").select("code").eq("id", v.role_id).single();
  if (!role) return { error: "Rôle introuvable." };
  if (role.code === "player" && !v.player_id) return { error: "Choisissez la fiche joueuse à relier.", fieldErrors: { player_id: "Fiche requise" } };

  const admin = createAdminClient();
  const { data: existing } = await admin.from("profiles").select("id").eq("email", v.email).maybeSingle();
  if (existing?.id === ctx.userId) return { error: "Vous ne pouvez pas vous attribuer un rôle à vous-même." };
  let userId = existing?.id ?? null;
  let created = false;
  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: v.email,
      password: v.password,
      email_confirm: true,
      user_metadata: { full_name: v.full_name },
      app_metadata: { must_change_password: true },
    });
    if (error || !data.user) {
      const weak = error?.code === "weak_password";
      return { error: weak ? "Mot de passe provisoire refusé : choisissez-en un autre." : "Le compte n'a pas pu être créé (adresse invalide ou déjà utilisée)." };
    }
    userId = data.user.id;
    created = true;
  }

  const { error: roleErr } = await supabase.from("user_roles").insert({ user_id: userId, club_id: ctx.clubId, role_id: v.role_id });
  if (roleErr) {
    // Pas de compte « orphelin » sans rôle si l'attribution échoue juste après la création.
    if (created) await admin.auth.admin.deleteUser(userId);
    return { error: roleErr.code === "23505" ? "Ce compte a déjà ce rôle." : "Attribution du rôle refusée." };
  }
  if (role.code === "player" && v.player_id) {
    const { error } = await supabase.from("players").update({ profile_id: userId }).eq("id", v.player_id);
    if (error) return { error: "Compte créé, mais la fiche joueuse n'a pas pu être reliée (déjà reliée à un autre compte ?)." };
  }
  revalidatePath("/administration/utilisateurs");
  if (!created) return { ok: "Ce compte existait déjà : le rôle lui a été ajouté. Son mot de passe actuel ne change pas." };
  return {
    ok: `Compte créé pour ${v.full_name}.`,
    credentials: { name: v.full_name, email: v.email, password: v.password, loginUrl: `${env.siteUrl}/connexion`, phone: v.phone },
  };
}

export async function revokeRole(userRoleId: string): Promise<{ error?: string }> {
  await requirePermission("users.manage");
  const supabase = await createClient();
  const { error } = await supabase.from("user_roles").update({ revoked_at: new Date().toISOString() }).eq("id", userRoleId);
  revalidatePath("/administration/utilisateurs");
  return error ? { error: error.message.includes("dernier administrateur") ? "Impossible de retirer le dernier administrateur." : "Révocation refusée." } : {};
}

/**
 * Renvoie le lien d'activation à un compte qui ne s'est jamais connecté.
 * - Compte jamais confirmé : nouvelle invitation (le lien précédent est remplacé).
 * - Compte confirmé mais sans connexion : lien « définir le mot de passe ».
 * Réservé aux comptes ayant un rôle actif dans le club de l'administrateur.
 */
export async function resendInvitation(userId: string): Promise<{ error?: string; ok?: string }> {
  const ctx = await requirePermission("users.manage");
  if (!z.uuid().safeParse(userId).success) return { error: "Compte invalide." };
  if (userId === ctx.userId) return { error: "Vous êtes déjà connecté avec ce compte." };

  const supabase = await createClient();
  const { data: grant } = await supabase.from("user_roles").select("id").eq("club_id", ctx.clubId).eq("user_id", userId).is("revoked_at", null).limit(1).maybeSingle();
  if (!grant) return { error: "Ce compte n'a pas de rôle actif dans le club." };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user?.email) return { error: "Compte introuvable." };
  const user = data.user;
  const email = data.user.email;
  if (user.last_sign_in_at) return { error: "Ce compte est déjà activé : la personne peut se connecter (ou utiliser « Mot de passe oublié »)." };

  const redirectTo = `${env.siteUrl}/auth/confirm?next=/definir-mot-de-passe`;
  const { error: sendErr } = user.email_confirmed_at
    ? await admin.auth.resetPasswordForEmail(email, { redirectTo })
    : await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: user.user_metadata?.full_name }, redirectTo });

  if (sendErr) {
    const limited = sendErr.status === 429 || /rate|limit|seconds/i.test(sendErr.message);
    return { error: limited ? "Limite d'envoi d'e-mails atteinte. Réessayez dans une heure." : "L'e-mail n'a pas pu être envoyé. Réessayez plus tard." };
  }
  return { ok: `Invitation renvoyée à ${email}.` };
}

/**
 * Crée un lien personnel de connexion SANS envoyer d'e-mail, pour que
 * l'administrateur le transmette lui-même (WhatsApp, SMS). Le lien mène à
 * « Choisir votre mot de passe ». Usage unique, durée de validité courte.
 * Le lien pointe vers /activer (page avec bouton) pour que les aperçus de
 * liens des messageries ne consomment pas le jeton.
 */
export async function createAccessLink(userId: string): Promise<{ error?: string; link?: string }> {
  const ctx = await requirePermission("users.manage");
  if (!z.uuid().safeParse(userId).success) return { error: "Compte invalide." };
  if (userId === ctx.userId) return { error: "Utilisez « Mot de passe oublié » pour votre propre compte." };

  const supabase = await createClient();
  const { data: grant } = await supabase.from("user_roles").select("id").eq("club_id", ctx.clubId).eq("user_id", userId).is("revoked_at", null).limit(1).maybeSingle();
  if (!grant) return { error: "Ce compte n'a pas de rôle actif dans le club." };

  const admin = createAdminClient();
  const { data: u, error: uErr } = await admin.auth.admin.getUserById(userId);
  if (uErr || !u.user?.email) return { error: "Compte introuvable." };
  const type = u.user.email_confirmed_at ? "recovery" : "invite";
  const { data, error } = await admin.auth.admin.generateLink({ type, email: u.user.email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) return { error: "Le lien n'a pas pu être créé. Réessayez." };

  const url = new URL("/activer", env.siteUrl);
  url.searchParams.set("token_hash", tokenHash);
  url.searchParams.set("type", type);
  return { link: url.toString() };
}

// ------------------------------------------------------------------ Paramètres
export async function updateClub(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("settings.manage");
  const schema = z.object({
    name: z.string().trim().min(2).max(120),
    short_name: z.string().trim().max(40),
    city: z.string().trim().max(80),
    min_observations_for_index: z.coerce.number().int().min(1).max(50),
  });
  const p = schema.safeParse(Object.fromEntries(formData.entries()));
  if (!p.success) return { error: "Valeurs invalides." };
  const supabase = await createClient();
  const { error } = await supabase.from("clubs").update({ name: p.data.name, short_name: p.data.short_name || null, city: p.data.city || null }).eq("id", ctx.clubId);
  const { error: e2 } = await supabase.from("application_settings").update({ min_observations_for_index: p.data.min_observations_for_index }).eq("club_id", ctx.clubId);
  revalidatePath("/", "layout");
  return error || e2 ? { error: "Enregistrement refusé." } : { ok: "Paramètres enregistrés." };
}

export async function createSeason(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("settings.manage");
  const p = z
    .object({ label: z.string().trim().regex(/^\d{4}-\d{4}$/, "Format attendu : 2026-2027"), starts_on: z.iso.date(), ends_on: z.iso.date(), activate: z.string().optional() })
    .refine((v) => v.ends_on > v.starts_on, { message: "La fin doit suivre le début", path: ["ends_on"] })
    .safeParse(Object.fromEntries(formData.entries()));
  if (!p.success) return { error: p.error.issues[0].message };
  const supabase = await createClient();
  const { data, error } = await supabase.from("seasons").insert({ club_id: ctx.clubId, label: p.data.label, starts_on: p.data.starts_on, ends_on: p.data.ends_on }).select("id").single();
  if (error || !data) return { error: error?.code === "23505" ? "Cette saison existe déjà." : "Création refusée." };
  if (p.data.activate) await activateSeason(data.id);
  revalidatePath("/", "layout");
  return { ok: "Saison créée." };
}

export async function activateSeason(seasonId: string) {
  const ctx = await requirePermission("settings.manage");
  const supabase = await createClient();
  await supabase.from("seasons").update({ is_active: false }).eq("club_id", ctx.clubId).eq("is_active", true);
  await supabase.from("seasons").update({ is_active: true }).eq("id", seasonId);
  await supabase.from("application_settings").update({ active_season_id: seasonId, active_competition_id: null }).eq("club_id", ctx.clubId);
  revalidatePath("/", "layout");
}

export async function createCompetition(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("settings.manage");
  const p = z
    .object({
      season_id: z.uuid("Saison requise"),
      team_id: z.uuid("Équipe requise"),
      name: z.string().trim().min(2, "Nom requis").max(120),
      type: z.enum(["championnat", "coupe", "amical", "tournoi", "autre"]),
      squad_size_limit: z.coerce.number().int().min(11).max(40),
      activate: z.string().optional(),
    })
    .safeParse(Object.fromEntries(formData.entries()));
  if (!p.success) return { error: p.error.issues[0].message };
  const { activate, ...row } = p.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("competitions").insert({ ...row, club_id: ctx.clubId, is_primary: !!activate }).select("id").single();
  if (error || !data) return { error: error?.code === "23505" ? "Cette compétition existe déjà pour la saison." : "Création refusée." };
  if (activate) await supabase.from("application_settings").update({ active_competition_id: data.id }).eq("club_id", ctx.clubId);
  revalidatePath("/", "layout");
  return { ok: "Compétition créée." };
}

export async function activateCompetition(competitionId: string) {
  const ctx = await requirePermission("settings.manage");
  const supabase = await createClient();
  await supabase.from("application_settings").update({ active_competition_id: competitionId }).eq("club_id", ctx.clubId);
  revalidatePath("/", "layout");
}
