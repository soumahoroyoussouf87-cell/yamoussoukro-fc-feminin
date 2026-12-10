"use client";

import { useActionState, useState, useTransition } from "react";
import { activateCompetition, activateSeason, createAccessLink, createCompetition, createSeason, createUserDirect, inviteUser, resendInvitation, revokeRole, updateClub } from "@/app/(app)/administration/actions";
import type { FormState } from "@/app/(app)/effectif/actions";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { Field, Input, Select } from "@/components/ui/form";
import { credentialsMessage, generateTempPassword, normalizeWhatsapp, whatsappUrl } from "@/lib/accounts/temp-password";

function Result({ state }: { state: FormState }) {
  if (state.error) return <p role="alert" className="text-sm text-danger">{state.error}</p>;
  if (state.ok) return <p role="status" className="text-sm text-success">{state.ok}</p>;
  return null;
}

type RoleOpt = { id: string; code: string; label: string };
type PlayerOpt = { id: string; name: string };

/**
 * Deux façons d'ajouter quelqu'un :
 * - « Créer le compte directement » (par défaut) : mot de passe provisoire,
 *   aucun e-mail, identifiants envoyés par WhatsApp ;
 * - « Envoyer une invitation par e-mail » (fonctionnement d'origine).
 */
export function InviteForm({ roles, players, initialPassword }: { roles: RoleOpt[]; players: PlayerOpt[]; initialPassword: string }) {
  const [mode, setMode] = useState<"direct" | "invite">("direct");
  // Changer de clé remonte le formulaire : état de l'action remis à zéro.
  const [directKey, setDirectKey] = useState(0);
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold">Comment ajouter la personne ?</legend>
        {([
          ["direct", "Créer le compte directement", "Sans e-mail. Vous envoyez les identifiants par WhatsApp."],
          ["invite", "Envoyer une invitation par e-mail", "La personne reçoit un lien pour choisir son mot de passe."],
        ] as const).map(([value, title, hint]) => (
          <label key={value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${mode === value ? "border-primary bg-primary/10" : "border-border"}`}>
            <input type="radio" name="mode" value={value} checked={mode === value} onChange={() => setMode(value)} className="mt-1 accent-[var(--yfc-fuchsia)]" />
            <span>
              <span className="block font-semibold">{title}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {mode === "direct" ? <DirectCreateForm key={directKey} roles={roles} players={players} initialPassword={directKey === 0 ? initialPassword : null} onReset={() => setDirectKey((k) => k + 1)} /> : <EmailInviteForm roles={roles} players={players} />}
    </div>
  );
}

function IdentityFields({ roles, players, fe, prefix }: { roles: RoleOpt[]; players: PlayerOpt[]; fe: Record<string, string>; prefix: string }) {
  const [roleId, setRoleId] = useState("");
  const isPlayer = roles.find((r) => r.id === roleId)?.code === "player";
  return (
    <>
      <Field label="Nom complet" htmlFor={`${prefix}full_name`} error={fe.full_name}><Input id={`${prefix}full_name`} name="full_name" required /></Field>
      <Field label="E-mail" htmlFor={`${prefix}email`} error={fe.email} hint={prefix === "d_" ? "Sert d'identifiant de connexion. Aucun e-mail n'est envoyé." : undefined}>
        <Input id={`${prefix}email`} name="email" type="email" required autoCapitalize="none" />
      </Field>
      <Field label="Rôle" htmlFor={`${prefix}role_id`} error={fe.role_id}>
        <Select id={`${prefix}role_id`} name="role_id" required value={roleId} onChange={(e) => setRoleId(e.target.value)}>
          <option value="" disabled>Choisir…</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </Select>
      </Field>
      {isPlayer ? (
        <Field label="Fiche joueuse à relier" htmlFor={`${prefix}player_id`} error={fe.player_id}>
          <Select id={`${prefix}player_id`} name="player_id" required defaultValue="">
            <option value="" disabled>Choisir…</option>
            {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
      ) : <input type="hidden" name="player_id" value="" />}
    </>
  );
}

function EmailInviteForm({ roles, players }: { roles: RoleOpt[]; players: PlayerOpt[] }) {
  const [state, action, pending] = useActionState(inviteUser, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <IdentityFields roles={roles} players={players} fe={state.fieldErrors ?? {}} prefix="" />
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>{pending ? "Envoi…" : "Inviter / attribuer le rôle"}</Button>
        <Result state={state} />
      </div>
    </form>
  );
}

function DirectCreateForm({ roles, players, initialPassword, onReset }: { roles: RoleOpt[]; players: PlayerOpt[]; initialPassword: string | null; onReset: () => void }) {
  const [state, action, pending] = useActionState(createUserDirect, {});
  // Premier affichage : mot de passe proposé par le serveur (même valeur côté
  // serveur et navigateur) ; « Créer un autre compte » : nouveau tirage.
  const [password, setPassword] = useState(() => initialPassword ?? generateTempPassword());
  const fe = state.fieldErrors ?? {};

  if (state.credentials) return <CredentialsCard credentials={state.credentials} onNew={onReset} />;
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <IdentityFields roles={roles} players={players} fe={fe} prefix="d_" />
      <Field label="Mot de passe provisoire" htmlFor="d_password" error={fe.password} hint="Proposé automatiquement. La personne le changera à sa première connexion.">
        <span className="flex gap-2">
          <Input id="d_password" name="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={10} autoComplete="off" autoCapitalize="none" spellCheck={false} className="font-mono" />
          <Button type="button" variant="secondary" onClick={() => setPassword(generateTempPassword())}>Autre</Button>
        </span>
      </Field>
      <Field label="Numéro WhatsApp (facultatif)" htmlFor="d_phone" error={fe.phone} hint="Ex. 07 07 12 34 56. Laissez vide pour choisir le contact dans WhatsApp.">
        <Input id="d_phone" name="phone" type="tel" inputMode="tel" autoComplete="off" placeholder="07 07 12 34 56" />
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending || !password}>{pending ? "Création…" : "Créer le compte"}</Button>
        <Result state={{ error: state.error, ok: state.ok }} />
      </div>
    </form>
  );
}

function CredentialsCard({ credentials, onNew }: { credentials: { name: string; email: string; password: string; loginUrl: string; phone: string }; onNew: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = credentialsMessage(credentials);
  const phone = normalizeWhatsapp(credentials.phone);
  const wa = whatsappUrl(message, phone);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-success/50 bg-success/10 p-4" role="status">
      <p className="font-semibold text-success">✓ Compte créé pour {credentials.name}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Site</dt><dd className="break-all">{credentials.loginUrl}</dd>
        <dt className="text-muted-foreground">E-mail</dt><dd className="break-all">{credentials.email}</dd>
        <dt className="text-muted-foreground">Mot de passe</dt><dd className="font-mono font-semibold">{credentials.password}</dd>
      </dl>
      <p className="text-xs text-muted-foreground">Envoyez ces identifiants maintenant : le mot de passe provisoire ne sera plus affiché ensuite. Il devra être changé à la première connexion.</p>
      <div className="flex flex-wrap gap-2">
        <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-md bg-[#25D366] px-4 text-sm font-semibold text-[#0b1f12] hover:brightness-95">
          <WhatsappIcon /> {phone ? "Envoyer par WhatsApp" : "Envoyer par WhatsApp (choisir le contact)"}
        </a>
        <Button type="button" variant="secondary" onClick={copy}>{copied ? "Message copié ✓" : "Copier le message"}</Button>
        <Button type="button" variant="outline" onClick={onNew}>Créer un autre compte</Button>
      </div>
    </div>
  );
}

function WhatsappIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden fill="currentColor">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Zm-5.42 7.4h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.9-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.89 9.88Zm8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.33.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.33 11.89-11.89 0-3.18-1.24-6.16-3.48-8.41Z" />
    </svg>
  );
}

export function RevokeButton({ id }: { id: string }) {
  const [err, setErr] = useState<string>();
  return (
    <span className="inline-flex items-center gap-2">
      <ConfirmButton onConfirm={async () => setErr((await revokeRole(id)).error)} label="Révoquer" confirmLabel="Confirmer la révocation" />
      {err ? <span role="alert" className="text-xs text-danger">{err}</span> : null}
    </span>
  );
}

export function ResendInviteButton({ userId }: { userId: string }) {
  const [res, setRes] = useState<{ error?: string; ok?: string }>({});
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" size="sm" variant="secondary" disabled={pending || !!res.ok} onClick={() => start(async () => setRes(await resendInvitation(userId)))}>
        {pending ? "Envoi…" : res.ok ? "Invitation renvoyée" : "Renvoyer l'invitation"}
      </Button>
      {res.error ? <span role="alert" className="max-w-64 text-xs text-danger">{res.error}</span> : null}
      {res.ok ? <span role="status" className="text-xs text-success">{res.ok}</span> : null}
    </span>
  );
}

export function AccessLinkButton({ userId }: { userId: string }) {
  const [res, setRes] = useState<{ error?: string; link?: string }>({});
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  if (res.link) {
    const link = res.link;
    return (
      <span className="inline-flex w-full max-w-80 flex-col items-end gap-1 text-left">
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Lien de connexion" className="h-8 w-full rounded-md border border-input bg-card px-2 text-xs" />
        <span className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => copy(link)}>{copied ? "Lien copié ✓" : "Copier le lien"}</Button>
        </span>
        <span className="text-xs text-muted-foreground">À envoyer par WhatsApp. Valable 1 heure, une seule fois.</span>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await createAccessLink(userId); setRes(r); if (r.link) await copy(r.link); })}>
        {pending ? "Création…" : "Lien de connexion"}
      </Button>
      {res.error ? <span role="alert" className="max-w-64 text-xs text-danger">{res.error}</span> : null}
    </span>
  );
}

export function ClubForm({ club, minObs }: { club: { name: string; short_name: string | null; city: string | null }; minObs: number }) {
  const [state, action, pending] = useActionState(updateClub, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <Field label="Nom du club" htmlFor="name"><Input id="name" name="name" defaultValue={club.name} required /></Field>
      <Field label="Nom court" htmlFor="short_name"><Input id="short_name" name="short_name" defaultValue={club.short_name ?? ""} /></Field>
      <Field label="Ville" htmlFor="city"><Input id="city" name="city" defaultValue={club.city ?? ""} /></Field>
      <Field label="Observations minimales avant publication d'un indice" htmlFor="min_observations_for_index" hint="Seuil utilisé par le Performance Framework (Phase 3).">
        <Input id="min_observations_for_index" name="min_observations_for_index" type="number" min={1} max={50} defaultValue={minObs} />
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2"><Button type="submit" disabled={pending}>Enregistrer</Button><Result state={state} /></div>
    </form>
  );
}

export function SeasonForm() {
  const [state, action, pending] = useActionState(createSeason, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-3">
      <Field label="Saison" htmlFor="label"><Input id="label" name="label" placeholder="2026-2027" required pattern="\d{4}-\d{4}" /></Field>
      <Field label="Début" htmlFor="s_starts_on"><Input id="s_starts_on" name="starts_on" type="date" required /></Field>
      <Field label="Fin" htmlFor="s_ends_on"><Input id="s_ends_on" name="ends_on" type="date" required /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="activate" value="1" defaultChecked className="accent-[var(--yfc-fuchsia)]" />Définir comme saison active</label>
      <div className="flex items-center gap-3 sm:col-span-3"><Button type="submit" disabled={pending}>Créer la saison</Button><Result state={state} /></div>
    </form>
  );
}

export function CompetitionForm({ seasonId, teams }: { seasonId: string; teams: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState(createCompetition, {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="season_id" value={seasonId} />
      <Field label="Nom" htmlFor="c_name"><Input id="c_name" name="name" required placeholder="Intitulé officiel" /></Field>
      <Field label="Équipe" htmlFor="team_id">
        <Select id="team_id" name="team_id" required>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
      </Field>
      <Field label="Type" htmlFor="type">
        <Select id="type" name="type"><option value="championnat">Championnat</option><option value="coupe">Coupe</option><option value="amical">Amical</option><option value="tournoi">Tournoi</option><option value="autre">Autre</option></Select>
      </Field>
      <Field label="Joueuses convoquées (règlement)" htmlFor="squad_size_limit"><Input id="squad_size_limit" name="squad_size_limit" type="number" min={11} max={40} defaultValue={18} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="activate" value="1" defaultChecked className="accent-[var(--yfc-fuchsia)]" />Définir comme compétition active</label>
      <div className="flex items-center gap-3 sm:col-span-2"><Button type="submit" disabled={pending}>Créer la compétition</Button><Result state={state} /></div>
    </form>
  );
}

export function ActivateButton({ kind, id }: { kind: "season" | "competition"; id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => start(() => (kind === "season" ? activateSeason(id) : activateCompetition(id)))}>
      Activer
    </Button>
  );
}
