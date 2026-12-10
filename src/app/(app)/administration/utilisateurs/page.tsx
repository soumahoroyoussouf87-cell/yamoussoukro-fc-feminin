import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { AccessLinkButton, InviteForm, ResendInviteButton, RevokeButton } from "@/components/admin/forms";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/utils";
import { generateTempPassword } from "@/lib/accounts/temp-password";

export const metadata = { title: "Utilisateurs" };

export default async function UsersPage() {
  const ctx = await requirePermission("users.manage");
  const supabase = await createClient();
  const [{ data: grants }, { data: roles }, { data: players }] = await Promise.all([
    supabase.from("user_roles").select("id, user_id, granted_at, revoked_at, roles(label, code)").eq("club_id", ctx.clubId).order("granted_at", { ascending: false }),
    supabase.from("roles").select("id, code, label").order("sort_order"),
    supabase.from("players").select("id, first_name, last_name").eq("club_id", ctx.clubId).is("profile_id", null).is("archived_at", null).order("last_name"),
  ]);
  const ids = [...new Set((grants ?? []).map((g) => g.user_id))];
  const { data: profiles } = ids.length ? await supabase.from("profiles").select("id, full_name, email").in("id", ids) : { data: [] };
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const active = (grants ?? []).filter((g) => !g.revoked_at);

  // Comptes jamais connectés (invitation non acceptée) : lecture Auth côté serveur,
  // après vérification de « users.manage ». Sans clé service_role, on n'affiche rien.
  const pending = new Set<string>();
  // Comptes créés directement (mot de passe provisoire) : pas d'e-mail à renvoyer.
  const direct = new Set<string>();
  try {
    const admin = createAdminClient();
    const others = [...new Set(active.map((g) => g.user_id))].filter((id) => id !== ctx.userId);
    const users = await Promise.all(others.map((id) => admin.auth.admin.getUserById(id)));
    for (const { data } of users) {
      if (data.user && !data.user.last_sign_in_at) pending.add(data.user.id);
      if (data.user?.app_metadata?.must_change_password) direct.add(data.user.id);
    }
  } catch {
    // clé absente : bouton masqué
  }
  const revoked = (grants ?? []).filter((g) => g.revoked_at);
  // Un seul bouton « Renvoyer » par personne, même si elle a plusieurs rôles.
  const firstGrant = new Map<string, string>();
  for (const g of active) if (!firstGrant.has(g.user_id)) firstGrant.set(g.user_id, g.id);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Utilisateurs" description="Créez les comptes directement (identifiants envoyés par WhatsApp) ou par invitation e-mail. Les permissions découlent exclusivement des rôles attribués ici." />
      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">Ajouter un utilisateur ou attribuer un rôle</CardTitle>
          <CardDescription>Si l&apos;adresse correspond déjà à un compte, le rôle lui est simplement ajouté.</CardDescription>
        </CardHeader>
        <CardContent>
          <InviteForm initialPassword={generateTempPassword()} roles={roles ?? []} players={(players ?? []).map((p) => ({ id: p.id, name: `${p.first_name} ${p.last_name}` }))} />
        </CardContent>
      </Card>
      <Card className="p-4">
        <h2 className="mb-2 font-display text-lg font-semibold uppercase">Rôles actifs ({active.length})</h2>
        <Table>
          <THead><tr><TH>Utilisateur</TH><TH>Rôle</TH><TH>Depuis</TH><TH className="text-right">Action</TH></tr></THead>
          <TBody>
            {active.map((g) => {
              const p = byId.get(g.user_id);
              return (
                <TR key={g.id}>
                  <TD>
                    <p className="font-semibold">{p?.full_name || "—"}</p>
                    <p className="text-xs text-muted-foreground">{p?.email}</p>
                    {pending.has(g.user_id) ? (
                      <p className="mt-1 text-xs font-semibold text-warning">{direct.has(g.user_id) ? "Compte créé : jamais connecté(e)" : "Invitation en attente : jamais connecté(e)"}</p>
                    ) : direct.has(g.user_id) ? (
                      <p className="mt-1 text-xs text-muted-foreground">Mot de passe provisoire pas encore changé</p>
                    ) : null}
                  </TD>
                  <TD><Badge variant={g.roles?.code === "admin" ? "default" : "secondary"}>{g.roles?.label}</Badge></TD>
                  <TD className="text-muted-foreground">{formatDate(g.granted_at)}</TD>
                  <TD className="text-right">
                    {g.user_id === ctx.userId ? (
                      <span className="text-xs text-muted-foreground">Vous</span>
                    ) : (
                      <span className="inline-flex flex-wrap items-start justify-end gap-2">
                        {pending.has(g.user_id) && !direct.has(g.user_id) && firstGrant.get(g.user_id) === g.id ? <ResendInviteButton userId={g.user_id} /> : null}
                        {firstGrant.get(g.user_id) === g.id ? <AccessLinkButton userId={g.user_id} /> : null}
                        <RevokeButton id={g.id} />
                      </span>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        {revoked.length ? (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Historique des révocations ({revoked.length})</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {revoked.map((g) => <li key={g.id} className="text-muted-foreground">{byId.get(g.user_id)?.full_name || byId.get(g.user_id)?.email} — {g.roles?.label} — révoqué le {formatDate(g.revoked_at)}</li>)}
            </ul>
          </details>
        ) : null}
      </Card>
    </>
  );
}
