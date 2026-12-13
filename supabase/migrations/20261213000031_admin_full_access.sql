-- =============================================================================
-- Migration 031 — L'Administrateur a accès à tout
-- Demande du club : le rôle « Administrateur » (super administrateur) doit voir
-- et faire tout ce que l'application permet, sans cumuler d'autres rôles :
-- médical (dossiers + bilan), compositions provisoires, vidéo, évaluations,
-- PDI, sport science, validation du planning et des délégations, projet de jeu…
--
-- 1. Toutes les permissions existantes sont données au rôle admin.
-- 2. Toute permission créée plus tard lui est donnée automatiquement (trigger).
-- Les contrôles restent ceux de app.has_permission : aucune politique RLS ni
-- fonction n'est modifiée, l'admin passe simplement tous les contrôles.
-- =============================================================================

update public.roles
set description = 'Super administrateur : accès complet à toute l''application (comptes, paramètres, sauvegardes, effectif, licences, médical, vidéo, performance, compétition, rapports).'
where code = 'admin';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code = 'admin'
on conflict do nothing;

create or replace function app.grant_new_permission_to_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.role_permissions (role_id, permission_id)
  select r.id, new.id from public.roles r where r.code = 'admin'
  on conflict do nothing;
  return new;
end;
$$;
revoke all on function app.grant_new_permission_to_admin() from public, anon, authenticated;

drop trigger if exists trg_permissions_grant_admin on public.permissions;
create trigger trg_permissions_grant_admin
  after insert on public.permissions
  for each row execute function app.grant_new_permission_to_admin();
