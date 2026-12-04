-- =============================================================================
-- Migration 024 — Bilan médical en lecture seule pour l'entraîneur principal,
-- et bilan général (synthèse de la saison ou du mois, tous domaines).
--
-- Nouvelle permission « medical.report.read » : voir le bilan médical (chiffres,
-- liste des blessures de la période, commentaire validé du staff médical) SANS
-- accéder au Suivi médical (notes de soins, étapes) et SANS rien pouvoir modifier.
-- Donnée à l'entraîneur principal et au staff médical. La rédaction du bilan
-- médical reste réservée à « medical.write ».
-- =============================================================================

insert into public.permissions (code, module, label, is_sensitive, phase)
values ('medical.report.read', 'medical', 'Consulter le bilan médical (lecture seule)', true, 5)
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.code in ('head_coach', 'medical_staff') and p.code = 'medical.report.read'
on conflict do nothing;

-- Nouveau domaine « general » : bilan général (reports.read / reports.write).
alter table public.report_reviews drop constraint report_reviews_domain_check;
alter table public.report_reviews add constraint report_reviews_domain_check
  check (domain in ('general', 'coach', 'performance', 'medical', 'video', 'competition', 'tactique', 'joueuses'));

-- Lecture du commentaire du bilan médical : medical.read ou medical.report.read ; écriture : medical.write.
create or replace function app.can_report_domain(p_club uuid, p_domain text, p_write boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.is_club_staff(p_club)
    and (p_domain = 'medical' or app.has_permission(p_club, 'reports.read'))
    and case p_domain
    when 'medical' then case when p_write then app.has_permission(p_club, 'medical.write')
                        else app.has_permission(p_club, 'medical.read') or app.has_permission(p_club, 'medical.report.read') end
    when 'coach' then app.has_permission(p_club, case when p_write then 'reports.write' else 'reports.read' end)
    when 'general' then app.has_permission(p_club, case when p_write then 'reports.write' else 'reports.read' end)
    when 'performance' then (app.has_permission(p_club, 'evaluations.read') or app.has_permission(p_club, 'sportscience.read'))
                            and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'video' then app.has_permission(p_club, 'video.read') and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'competition' then app.has_permission(p_club, 'matches.read') and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'tactique' then app.has_permission(p_club, 'evaluations.read') and (not p_write or app.has_permission(p_club, 'reports.write'))
    when 'joueuses' then app.has_permission(p_club, 'players.read') and app.has_permission(p_club, 'evaluations.read')
                         and (not p_write or app.has_permission(p_club, 'reports.write'))
    else false
  end;
$$;

-- Blessures pour le bilan : colonnes du bilan uniquement (ni notes de soins, ni étapes détaillées).
create or replace function public.medical_report_injuries(p_club uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (app.has_permission(p_club, 'medical.read') or app.has_permission(p_club, 'medical.report.read')) then
    raise exception 'Accès réservé au staff médical et à l''entraîneur principal.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', i.id, 'player_id', i.player_id, 'occurred_on', i.occurred_on, 'context', i.context, 'mechanism', i.mechanism,
             'body_zone', i.body_zone, 'side', i.side, 'phase', i.phase, 'expected_return_on', i.expected_return_on, 'returned_on', i.returned_on)
           order by i.occurred_on)
    from medical.injuries i where i.club_id = p_club
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.medical_report_injuries(uuid) from public, anon;
grant execute on function public.medical_report_injuries(uuid) to authenticated;
