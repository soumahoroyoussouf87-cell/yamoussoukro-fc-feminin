-- =============================================================================
-- Migration 018 — Phase 5 (livraison 1) : tests physiques (§38) et charges
-- d'entraînement.
--
-- Tests physiques : protocoles versionnés par qualité athlétique (unité, sens
-- « meilleur = plus bas / plus haut », nombre d'essais, barème facultatif),
-- séances de tests avec circuit de validation, résultats par essai. Chaque
-- résultat garde une copie du protocole utilisé : on ne compare que des
-- résultats obtenus avec la même version, et un changement de barème ne
-- réécrit jamais l'historique.
--
-- Charges : la charge des entraînements vient déjà des présences (minutes ×
-- RPE = sRPE, migration 009). `rpe_records` ajoute les autres activités
-- (matchs, séances complémentaires) pour une charge complète par joueuse.
--
-- Aucune donnée fictive : seuls des protocoles types sont proposés (conditions
-- modifiables par le staff, barèmes vides). Aucune donnée médicale ici.
-- =============================================================================

create table public.physical_test_protocols (
  id               uuid primary key default gen_random_uuid(),
  club_id          uuid not null references public.clubs(id) on delete cascade,
  code             text not null check (code ~ '^[a-z0-9_]{2,60}$'),
  name             text not null check (length(trim(name)) between 2 and 120),
  quality          text not null check (quality in ('endurance', 'vitesse', 'acceleration', 'deceleration', 'explosivite',
                                                    'agilite', 'coordination', 'puissance', 'repetition_efforts', 'recuperation')),
  objective        text check (length(objective) <= 500),
  setup            text not null check (length(trim(setup)) between 5 and 2000),
  unit             text not null check (unit in ('s', 'cm', 'm', 'km/h', 'palier', 'bpm', 'nombre')),
  better           text not null check (better in ('bas', 'haut')),
  trials           smallint not null default 1 check (trials between 1 and 10),
  -- Barème facultatif : ref_best = 100, ref_limit = 0 (dans le sens du protocole).
  ref_best         numeric(8,2),
  ref_limit        numeric(8,2),
  version_no       smallint not null default 1 check (version_no >= 1),
  active           boolean not null default true,
  sort_order       smallint not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (club_id, code),
  check ((ref_best is null) = (ref_limit is null)),
  check (ref_best is null or (better = 'bas' and ref_best < ref_limit) or (better = 'haut' and ref_best > ref_limit))
);

create table public.physical_test_sessions (
  id                   uuid primary key default gen_random_uuid(),
  club_id              uuid not null references public.clubs(id) on delete cascade,
  season_id            uuid references public.seasons(id) on delete set null,
  training_session_id  uuid references public.training_sessions(id) on delete set null,
  tested_on            date not null,
  title                text not null check (length(trim(title)) between 2 and 160),
  location             text check (length(location) <= 160),
  conditions           text check (length(conditions) <= 1000),
  notes                text check (length(notes) <= 2000),
  protocol_ids         uuid[] not null default '{}',
  player_ids           uuid[] not null default '{}',
  status               public.workflow_status not null default 'brouillon',
  validated_by         uuid references auth.users(id) on delete set null,
  validated_at         timestamptz,
  published_at         timestamptz,
  created_by           uuid references auth.users(id) on delete set null default auth.uid(),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (cardinality(protocol_ids) <= 15),
  check (cardinality(player_ids) <= 60)
);
create index physical_test_sessions_club_idx on public.physical_test_sessions(club_id, tested_on desc);

create table public.physical_test_results (
  id                uuid primary key default gen_random_uuid(),
  club_id           uuid not null references public.clubs(id) on delete cascade,
  test_session_id   uuid not null references public.physical_test_sessions(id) on delete cascade,
  protocol_id       uuid not null references public.physical_test_protocols(id) on delete restrict,
  player_id         uuid not null references public.players(id) on delete cascade,
  -- Valeurs mesurées, un élément par essai (vide = essai non réalisé).
  trial_values      numeric(8,2)[] not null default '{}',
  best_value        numeric(8,2),
  notes             text check (length(notes) <= 500),
  -- Copie du protocole au moment de la mesure (remplie par la base).
  protocol_version  smallint not null default 1,
  unit              text not null default 's',
  better            text not null default 'bas' check (better in ('bas', 'haut')),
  ref_best          numeric(8,2),
  ref_limit         numeric(8,2),
  index_value       numeric(5,1) check (index_value between 0 and 100),
  recorded_by       uuid references auth.users(id) on delete set null default auth.uid(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (test_session_id, protocol_id, player_id),
  check (cardinality(trial_values) <= 10)
);
create index physical_test_results_player_idx on public.physical_test_results(player_id, protocol_id);

-- Autres activités que les entraînements (dont la charge est saisie dans les présences).
create table public.rpe_records (
  id            uuid primary key default gen_random_uuid(),
  club_id       uuid not null references public.clubs(id) on delete cascade,
  player_id     uuid not null references public.players(id) on delete cascade,
  source        text not null check (source in ('match', 'complementaire', 'autre')),
  match_id      uuid references public.matches(id) on delete cascade,
  activity_on   date not null,
  label         text check (length(label) <= 160),
  minutes       smallint not null check (minutes between 1 and 300),
  rpe           smallint not null check (rpe between 0 and 10),
  srpe          integer generated always as (minutes * rpe) stored,
  notes         text check (length(notes) <= 300),
  recorded_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  -- Une ligne par joueuse et par match (les autres activités ont match_id nul, donc distinct).
  unique (match_id, player_id),
  check ((source = 'match') = (match_id is not null)),
  check (source = 'match' or coalesce(length(trim(label)), 0) >= 2)
);
create index rpe_records_player_idx on public.rpe_records(player_id, activity_on);
create index rpe_records_club_idx on public.rpe_records(club_id, activity_on);

-- ----------------------------------------------------------------- Gardes
create or replace function app.version_physical_protocol()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.code <> old.code or new.unit <> old.unit or new.better <> old.better then
    raise exception 'Le code, l''unité et le sens d''un protocole ne changent pas : créez un autre protocole.' using errcode = '23514';
  end if;
  if (new.setup, new.trials, new.ref_best, new.ref_limit)
     is distinct from (old.setup, old.trials, old.ref_best, old.ref_limit) then
    new.version_no := old.version_no + 1;
  else
    new.version_no := old.version_no;
  end if;
  return new;
end;
$$;

-- Copie du protocole, meilleure valeur et indice (0-100) de chaque résultat.
create or replace function app.compute_physical_result()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.physical_test_protocols;
  v_status text;
  v_session_club uuid;
begin
  select status::text, club_id into v_status, v_session_club from public.physical_test_sessions where id = new.test_session_id;
  select * into p from public.physical_test_protocols where id = new.protocol_id;
  if p.id is null or p.club_id <> new.club_id or v_session_club is distinct from new.club_id
     or not exists (select 1 from public.players pl where pl.id = new.player_id and pl.club_id = new.club_id) then
    raise exception 'Résultat incohérent (club).' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and (new.protocol_id <> old.protocol_id or new.player_id <> old.player_id or new.test_session_id <> old.test_session_id) then
    raise exception 'Protocole, joueuse et séance d''un résultat ne changent pas.' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.trial_values) v where v is not null and (v < 0 or v > 100000)) then
    raise exception 'Valeur mesurée invalide.' using errcode = '23514';
  end if;
  -- Tant que la séance n'est pas validée, le résultat suit la version courante du protocole.
  if tg_op = 'INSERT' or v_status in ('brouillon', 'soumis') then
    new.protocol_version := p.version_no;
    new.unit := p.unit;
    new.better := p.better;
    new.ref_best := p.ref_best;
    new.ref_limit := p.ref_limit;
  else
    new.protocol_version := old.protocol_version;
    new.unit := old.unit;
    new.better := old.better;
    new.ref_best := old.ref_best;
    new.ref_limit := old.ref_limit;
  end if;
  if cardinality(new.trial_values) > p.trials and (tg_op = 'INSERT' or v_status in ('brouillon', 'soumis')) then
    raise exception 'Plus d''essais que le protocole n''en prévoit (%).', p.trials using errcode = '23514';
  end if;
  select case when new.better = 'bas' then min(v) else max(v) end into new.best_value
  from unnest(new.trial_values) v where v is not null;
  new.index_value := case when new.best_value is not null and new.ref_best is not null
    then round(greatest(0, least(1, (new.best_value - new.ref_limit) / (new.ref_best - new.ref_limit))) * 100, 1) end;
  return new;
end;
$$;

-- Résultats d'une séance validée : modifiables seulement par sportscience.write.
create or replace function app.guard_physical_results()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_club uuid;
begin
  select status::text, club_id into v_status, v_club from public.physical_test_sessions
  where id = coalesce(new.test_session_id, old.test_session_id);
  if (select auth.uid()) is not null and v_status in ('valide', 'publie', 'archive')
     and not app.has_permission(v_club, 'sportscience.write') then
    raise exception 'Séance de tests validée : modification réservée aux personnes autorisées.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create or replace function app.guard_physical_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from unnest(new.protocol_ids) x(id)
             where not exists (select 1 from public.physical_test_protocols p where p.id = x.id and p.club_id = new.club_id)) then
    raise exception 'Protocole d''un autre club.' using errcode = '23514';
  end if;
  if exists (select 1 from unnest(new.player_ids) x(id)
             where not exists (select 1 from public.players p where p.id = x.id and p.club_id = new.club_id)) then
    raise exception 'Joueuse d''un autre club.' using errcode = '23514';
  end if;
  if new.training_session_id is not null
     and not exists (select 1 from public.training_sessions t where t.id = new.training_session_id and t.club_id = new.club_id) then
    raise exception 'Séance d''un autre club.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create or replace function app.notify_physical_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'valide' and (tg_op = 'INSERT' or old.status is distinct from 'valide') then
    perform app.notify_staff(new.club_id, 'sport_science', 'Tests physiques validés', new.title,
                             '/sport-science/tests-physiques/' || new.id);
  end if;
  return new;
end;
$$;

-- RPE hors entraînement : joueuse et match du club ; la date d'un match est celle du coup d'envoi.
create or replace function app.guard_rpe_record()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kick timestamptz;
begin
  if not exists (select 1 from public.players p where p.id = new.player_id and p.club_id = new.club_id) then
    raise exception 'Joueuse d''un autre club.' using errcode = '23514';
  end if;
  if new.match_id is not null then
    select kickoff_at into v_kick from public.matches m where m.id = new.match_id and m.club_id = new.club_id;
    if v_kick is null then
      raise exception 'Match d''un autre club.' using errcode = '23514';
    end if;
    new.activity_on := (v_kick at time zone 'Africa/Abidjan')::date;
  end if;
  if new.activity_on > (now() at time zone 'Africa/Abidjan')::date then
    raise exception 'On ne saisit pas la charge d''une activité future.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ----------------------------------------------------------------- Triggers, RLS
do $$
declare t text;
begin
  foreach t in array array['physical_test_protocols','physical_test_sessions','physical_test_results','rpe_records'] loop
    execute format('create trigger trg_%1$s_updated before update on public.%1$I
                      for each row execute function app.set_updated_at()', t);
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$I
                      for each row execute function app.audit_row()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format($f$create policy %1$s_select on public.%1$I for select to authenticated
      using (app.has_permission(club_id, 'sportscience.read'))$f$, t);
  end loop;
  foreach t in array array['physical_test_sessions','physical_test_results'] loop
    execute format($f$create policy %1$s_insert on public.%1$I for insert to authenticated
      with check (app.has_permission(club_id, 'sportscience.write'))$f$, t);
    execute format($f$create policy %1$s_update on public.%1$I for update to authenticated
      using (app.has_permission(club_id, 'sportscience.write')) with check (app.has_permission(club_id, 'sportscience.write'))$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$I for delete to authenticated
      using (app.has_permission(club_id, 'sportscience.write'))$f$, t);
  end loop;
end $$;

create policy physical_test_protocols_insert on public.physical_test_protocols for insert to authenticated
  with check (app.has_permission(club_id, 'sportscience.write'));
create policy physical_test_protocols_update on public.physical_test_protocols for update to authenticated
  using (app.has_permission(club_id, 'sportscience.write')) with check (app.has_permission(club_id, 'sportscience.write'));
-- Pas de suppression : un protocole se désactive (les résultats historiques en dépendent).

-- La charge d'un match ou d'une séance complémentaire se saisit comme le RPE des présences.
create policy rpe_records_insert on public.rpe_records for insert to authenticated
  with check (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'planning.write'));
create policy rpe_records_update on public.rpe_records for update to authenticated
  using (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'planning.write'))
  with check (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'planning.write'));
create policy rpe_records_delete on public.rpe_records for delete to authenticated
  using (app.has_permission(club_id, 'sportscience.write') or app.has_permission(club_id, 'planning.write'));

create trigger trg_physical_test_protocols_version before update on public.physical_test_protocols
  for each row execute function app.version_physical_protocol();
create trigger trg_physical_test_sessions_consistency before insert or update on public.physical_test_sessions
  for each row execute function app.guard_physical_session();
create trigger trg_physical_test_sessions_workflow before insert or update on public.physical_test_sessions
  for each row execute function app.guard_workflow('sportscience.write');
create trigger trg_physical_test_sessions_history after insert or update on public.physical_test_sessions
  for each row execute function app.track_status();
create trigger trg_physical_test_sessions_notify after insert or update on public.physical_test_sessions
  for each row execute function app.notify_physical_session();
create trigger trg_physical_test_results_lock before insert or update or delete on public.physical_test_results
  for each row execute function app.guard_physical_results();
create trigger trg_physical_test_results_compute before insert or update on public.physical_test_results
  for each row execute function app.compute_physical_result();
create trigger trg_rpe_records_guard before insert or update on public.rpe_records
  for each row execute function app.guard_rpe_record();

-- ----------------------------------------------------------------- Permissions
-- L'entraîneur principal saisit aussi les tests physiques et la charge (petits staffs).
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r, public.permissions p
where r.code = 'head_coach' and p.code = 'sportscience.write'
on conflict do nothing;

-- ----------------------------------------------------------------- Protocoles types (§38)
create or replace function app.seed_physical_tests(p_club uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.physical_test_protocols (club_id, code, name, quality, objective, setup, unit, better, trials, sort_order)
  select p_club, t.code, t.name, t.quality, t.objective, t.setup, t.unit, t.better, t.trials, t.ord
  from (values
    (1, 'sprint_10m', 'Sprint 10 m', 'acceleration', 'Capacité d''accélération sur les premiers appuis.',
     'Conditions types à adapter : départ arrêté, pied avant 50 cm derrière la ligne, chronométrage manuel ou cellules ; 3 essais, 2 min de récupération. On retient le meilleur temps.',
     's', 'bas', 3),
    (2, 'sprint_30m', 'Sprint 30 m', 'vitesse', 'Vitesse sur distance de match.',
     'Conditions types à adapter : départ arrêté, 30 m en ligne droite sur surface habituelle ; 3 essais, 3 min de récupération. On retient le meilleur temps.',
     's', 'bas', 3),
    (3, 'cmj', 'Saut vertical (CMJ)', 'explosivite', 'Explosivité des membres inférieurs.',
     'Conditions types à adapter : saut avec contre-mouvement, mains sur les hanches, mesure sur tapis, application ou toise ; 3 essais. On retient la meilleure hauteur.',
     'cm', 'haut', 3),
    (4, 'saut_longueur', 'Saut en longueur sans élan', 'puissance', 'Puissance horizontale.',
     'Conditions types à adapter : pieds joints derrière la ligne, réception stable sur deux pieds, mesure au talon le plus proche ; 3 essais. On retient la meilleure distance.',
     'cm', 'haut', 3),
    (5, 't_test', 'T-test', 'agilite', 'Agilité et changements de direction.',
     'Conditions types à adapter : parcours en T (10 m en avant, 5 m de chaque côté, retour), pas chassés latéraux, toucher chaque plot ; 2 essais. On retient le meilleur temps.',
     's', 'bas', 2),
    (6, 'test_505', 'Test 505', 'deceleration', 'Freinage et demi-tour à pleine vitesse.',
     'Conditions types à adapter : élan de 10 m, chronométrage sur 5 m aller et 5 m retour après un demi-tour sur la ligne ; 2 essais par côté si souhaité (noter le côté en observation). On retient le meilleur temps.',
     's', 'bas', 2),
    (7, 'yoyo_ir1', 'Yo-Yo intermittent récupération niveau 1', 'repetition_efforts', 'Capacité à répéter des efforts intenses.',
     'Conditions types à adapter : navettes 2 × 20 m au bip, 10 s de récupération active ; arrêt après deux échecs. Résultat = distance totale parcourue.',
     'm', 'haut', 1),
    (8, 'vameval', 'VAMEVAL', 'endurance', 'Vitesse aérobie maximale (endurance).',
     'Conditions types à adapter : piste balisée tous les 20 m, départ 8 km/h puis +0,5 km/h par minute ; arrêt quand la joueuse ne tient plus l''allure. Résultat = vitesse du dernier palier complété.',
     'km/h', 'haut', 1),
    (9, 'rsa_6x30', 'Répétition de sprints 6 × 30 m', 'repetition_efforts', 'Maintien de la vitesse sur des sprints répétés.',
     'Conditions types à adapter : 6 sprints de 30 m, départ toutes les 30 s. Résultat = temps moyen des 6 sprints (noter le meilleur et le plus lent en observation).',
     's', 'bas', 1),
    (10, 'echelle_rythme', 'Échelle de rythme', 'coordination', 'Coordination et fréquence d''appuis.',
     'Conditions types à adapter : échelle de 10 cases, un appui dans chaque case, aller simple ; faute d''appui = essai à refaire ; 2 essais. On retient le meilleur temps.',
     's', 'bas', 2),
    (11, 'recuperation_fc', 'Récupération cardiaque', 'recuperation', 'Capacité de récupération après un effort (donnée facultative).',
     'Conditions types à adapter : à l''issue d''un effort maximal (fin de Yo-Yo ou de VAMEVAL), baisse de la fréquence cardiaque en 1 minute, mesurée au cardiofréquencemètre. Donnée facultative, avec l''accord de la joueuse.',
     'bpm', 'haut', 1)
  ) as t(ord, code, name, quality, objective, setup, unit, better, trials)
  on conflict (club_id, code) do nothing;
$$;
revoke all on function app.seed_physical_tests(uuid) from public, authenticated;

create or replace function app.on_club_created_seed_physical()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.seed_physical_tests(new.id);
  return new;
end;
$$;
create trigger trg_clubs_seed_physical after insert on public.clubs
  for each row execute function app.on_club_created_seed_physical();

select app.seed_physical_tests(id) from public.clubs;
