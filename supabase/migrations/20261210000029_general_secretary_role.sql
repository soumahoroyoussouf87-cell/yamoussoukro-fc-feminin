-- =============================================================================
-- Migration 029 — Rôle « Secrétaire générale féminine »
-- Administration de la section féminine : effectif et licences, documents
-- officiels, délégations, rencontres, calendrier et rapports en lecture.
-- Sans accès au médical, aux compositions provisoires, à la vidéo, aux
-- évaluations ni à la gestion des comptes.
-- =============================================================================

insert into public.roles (code, label, description, is_staff, sort_order) values
  ('general_secretary', 'Secrétaire générale féminine',
   'Administration de la section féminine : licences et documents, délégations, rencontres, calendrier, affiches officielles ; rapports en lecture. Aucun accès médical.',
   true, 95)
on conflict (code) do update
  set label = excluded.label, description = excluded.description,
      is_staff = excluded.is_staff, sort_order = excluded.sort_order;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'dashboard.read',
  'players.read', 'players.write',
  'players.documents.read', 'players.documents.write',
  'availability.read',
  'staff.read', 'staff.write',
  'matches.read', 'matches.write',
  'planning.read', 'planning.export',
  'delegations.write',
  'roadmaps.write',
  'reports.read')
where r.code = 'general_secretary'
on conflict do nothing;
