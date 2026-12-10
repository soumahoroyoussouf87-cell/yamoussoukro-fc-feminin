"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

export type AuthState = { error?: string; message?: string };

const credentials = z.object({
  email: z.email("Adresse e-mail invalide."),
  password: z.string().min(1, "Mot de passe requis."),
});

function safeNext(value: FormDataEntryValue | null) {
  const v = typeof value === "string" ? value : "";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/tableau-de-bord";
}

export async function signIn(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = credentials.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  // Message volontairement générique : ne pas révéler si le compte existe.
  if (error) return { error: "Identifiants incorrects ou compte inactif." };
  if (data.user?.app_metadata?.must_change_password === true) redirect("/definir-mot-de-passe?premiere=1");
  redirect(safeNext(formData.get("suite")));
}

export async function requestPasswordReset(_: AuthState, formData: FormData): Promise<AuthState> {
  const email = z.email().safeParse(formData.get("email"));
  if (!email.success) return { error: "Adresse e-mail invalide." };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email.data, { redirectTo: `${env.siteUrl}/auth/confirm?next=/definir-mot-de-passe` });
  return { message: "Si un compte existe pour cette adresse, un lien de réinitialisation vient d'être envoyé." };
}

const newPassword = z
  .object({
    password: z
      .string()
      .min(10, "10 caractères minimum.")
      .regex(/[a-z]/, "Au moins une minuscule.")
      .regex(/[A-Z]/, "Au moins une majuscule.")
      .regex(/\d/, "Au moins un chiffre."),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Les deux mots de passe ne correspondent pas.", path: ["confirm"] });

export async function setPassword(_: AuthState, formData: FormData): Promise<AuthState> {
  const parsed = newPassword.safeParse({ password: formData.get("password"), confirm: formData.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { error: "Choisissez un mot de passe différent du mot de passe provisoire." };
    return { error: "Impossible d'enregistrer le mot de passe. Le lien a peut-être expiré." };
  }
  // Mot de passe provisoire remplacé : on lève l'obligation de changement
  // (app_metadata n'est modifiable qu'avec la clé service_role) puis on
  // rafraîchit la session pour que le jeton ne porte plus le drapeau.
  if (data.user?.app_metadata?.must_change_password) {
    const admin = createAdminClient();
    const { error: flagErr } = await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { must_change_password: false } });
    if (flagErr) return { error: "Mot de passe enregistré, mais l'accès n'a pas pu être débloqué. Réessayez." };
    await supabase.auth.refreshSession();
  }
  redirect("/tableau-de-bord");
}
