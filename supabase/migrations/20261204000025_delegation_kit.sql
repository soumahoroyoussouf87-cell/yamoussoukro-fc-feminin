-- Délégation : tenue portée pour le match (domicile bleu/rose ou extérieur blanc/bleu ciel).
-- Les droits (RLS) de la table delegations s'appliquent tels quels.
alter table public.delegations
  add column if not exists kit text check (kit in ('domicile', 'exterieur'));

comment on column public.delegations.kit is 'Tenue du match : domicile (bleu/rose) ou exterieur (blanc/bleu ciel). Null = non choisie.';
