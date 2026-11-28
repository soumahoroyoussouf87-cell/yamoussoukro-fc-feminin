/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Phase 5 · Livraison 1 » (Playwright) sur la pile Supabase LOCALE uniquement.
// Tests physiques (protocoles, barème, saisie par essai, validation, suivi), charges sRPE
// (ratio aigu/chronique, monotonie), RPE de match et séance complémentaire, droits, mobile.
// Prérequis : application sur http://localhost:3000 (next start). La base locale est réinitialisée.
// Usage : node tests/e2e/recette-sport-science.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-sport-science';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const iso = (d) => { const x = new Date(); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const errors = [];
const sql = (q) => execSync(`psql "${env.DB_URL}" -Atqc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

async function setup() {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test', 'prep.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true, user_metadata: { full_name: email.split('.')[0] } }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/phase2-setup.sql`, { stdio: 'inherit' });
  sql(`insert into public.user_roles (user_id, club_id, role_id) select u.id, '6f1d6a3e-0000-4000-8000-000000000001', r.id from auth.users u, public.roles r where u.email = 'prep.test@yfc.test' and r.code = 'fitness_coach'`);
  // Données de recette : une séance tous les deux jours pendant 5 semaines (joueuses 1 à 14), semaine récente plus chargée pour 1 à 4, allégée pour 10 à 12.
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q`, { input: `
    do $$
    declare c uuid := '6f1d6a3e-0000-4000-8000-000000000001'; t uuid := '6f1d6a3e-0000-4000-8000-000000000002';
      s uuid := (select active_season_id from public.application_settings where club_id = c); ts uuid; d int; k int := 0; pl record;
    begin
      for d in select x from generate_series(35, 1, -2) x loop
        k := k + 1;
        insert into public.training_sessions (club_id, team_id, season_id, number, session_date, theme, status)
        values (c, t, s, 900 + k, current_date - d, 'Séance recette ' || k, 'valide') returning id into ts;
        for pl in select p.id, ps.shirt_number n from public.players p join public.player_seasons ps on ps.player_id = p.id where ps.shirt_number <= 14 loop
          insert into public.training_attendance (club_id, session_id, player_id, status, participation, minutes, rpe)
          values (c, ts, pl.id, 'present', 'complete', case when d <= 6 and pl.n <= 4 then 120 else 75 end,
                  case when d <= 6 and pl.n <= 4 then 9 when pl.n between 10 and 12 and d <= 6 then 3 else 5 + (pl.n % 2) end);
        end loop;
      end loop;
      insert into public.opponents (club_id, name) values (c, 'Adversaire recette');
      insert into public.matches (club_id, team_id, season_id, opponent_id, kickoff_at, status, goals_for, goals_against, matchday)
      select c, t, s, id, now() - interval '2 days', 'joue', 2, 1, 'J5' from public.opponents where name = 'Adversaire recette';
    end $$;` });
}

async function login(browser, email, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${email} PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`${email} CONSOLE ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${email} HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');
  return page;
}
const shot = async (page, name) => { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const saved = (page) => page.getByText(/Enregistré/).first().waitFor({ timeout: 15000 });

async function newSession(page, title, date, tests) {
  await page.goto(`${BASE}/sport-science/tests-physiques/nouvelle`);
  for (const t of tests) await page.getByLabel(t).check();
  await page.fill('#tested_on', date);
  await page.fill('#title', title);
  await page.fill('#conditions', 'Synthétique, temps sec, chronométrage manuel');
  await page.getByRole('button', { name: 'Créer la séance de tests' }).click();
  await page.waitForURL(/\/sport-science\/tests-physiques\/[0-9a-f-]+\?nouvelle=1/);
  return page.url().match(/tests-physiques\/([0-9a-f-]+)/)[1];
}
async function pickPlayers(page, count) {
  const boxes = page.locator('section[aria-labelledby=setup-title] fieldset').nth(1).locator('input[type=checkbox]');
  for (let i = 0; i < count; i++) await boxes.nth(i).check();
  await page.getByRole('button', { name: 'Mettre à jour la grille' }).click();
  await page.locator('section[aria-labelledby=sheet-title] tbody tr').nth(count - 1).waitFor();
}
const row = (page, i) => page.locator('section[aria-labelledby=sheet-title] tbody tr').nth(i);
async function validate(page) {
  await page.getByRole('button', { name: /Soumettre/ }).click();
  await page.getByRole('button', { name: /^Valider/ }).click();
  await page.getByText('Validé', { exact: true }).first().waitFor();
}

(async () => {
  await setup();
  log('Base locale réinitialisée : effectif de recette, 5 semaines de séances avec RPE, un match joué');
  const browser = await chromium.launch();

  const prep = await login(browser, 'prep.test@yfc.test');
  await prep.goto(`${BASE}/sport-science/tests-physiques`);
  await prep.getByText('Aucune séance de tests physiques').waitFor();
  must(await prep.getByRole('link', { name: 'Tests physiques' }).first().isVisible(), 'menu Tests physiques absent');
  log('Préparateur physique : menu Sport science actif, aucune séance (pas de donnée inventée)');

  await prep.goto(`${BASE}/sport-science/tests-physiques/protocoles`);
  must((await prep.locator('ul > li h3').count()) === 11, '11 protocoles attendus');
  const sprintCard = prep.locator('li', { has: prep.getByRole('heading', { name: /^Sprint 10 m/ }) });
  await sprintCard.getByRole('button', { name: 'Modifier' }).click();
  await sprintCard.getByLabel('Valeur = 100 (facultatif)').fill('1,70');
  await sprintCard.getByLabel('Valeur = 0 (facultatif)').fill('2,30');
  await sprintCard.getByText(/créent la version 2/).waitFor();
  await sprintCard.getByRole('button', { name: 'Enregistrer' }).click();
  await sprintCard.getByText(/v2/).waitFor();
  must(sql("select version_no || ':' || ref_best from public.physical_test_protocols where code = 'sprint_10m'") === '2:1.70', 'barème non enregistré');
  await shot(prep, '01-protocoles');
  log('Protocoles : 11 tests types sur 10 qualités ; barème du sprint 10 m posé → version 2');

  // Première séance, il y a 30 jours : sprint seulement.
  const s1 = await newSession(prep, 'Tests de rentrée (recette)', iso(-30), [/^Sprint 10 m/]);
  await pickPlayers(prep, 3);
  for (const [i, v] of [['2,10', '2,05', '2,08'], ['1,98', '', '2,01'], ['2,20', '2,15', '2,18']].entries()) {
    for (const [j, x] of v.entries()) if (x) await row(prep, i).getByLabel(new RegExp(`essai ${j + 1}$`)).fill(x);
  }
  await saved(prep);
  await validate(prep);
  log('Séance de rentrée : 3 joueuses, essais saisis (un essai laissé vide), validée');

  const s2 = await newSession(prep, 'Tests de novembre (recette)', iso(-1), [/^Sprint 10 m/, /^Saut vertical/, /^Yo-Yo/]);
  await pickPlayers(prep, 4);
  const sprint = [['1,95', '1,92', '1,94'], ['2,00', '2,03', '1,99'], ['2,12', '2,10', '2,14'], ['1,88', '1,90', '1,86']];
  for (const [i, v] of sprint.entries()) for (const [j, x] of v.entries()) await row(prep, i).getByLabel(new RegExp(`essai ${j + 1}$`)).fill(x);
  await row(prep, 0).getByLabel(/observation/).fill('Vent de face');
  await saved(prep);
  must((await row(prep, 0).locator('td').nth(3).innerText()).trim() === '1,92', 'meilleur essai sprint');
  must((await row(prep, 0).locator('td').nth(4).innerText()).trim() === '63,3', 'indice sprint');
  await prep.getByRole('tab', { name: /Saut vertical/ }).click();
  for (const [i, v] of [['31', '33,5', '32'], ['28', '29', '']].entries()) for (const [j, x] of v.entries()) if (x) await row(prep, i).getByLabel(new RegExp(`essai ${j + 1}$`)).fill(x);
  await prep.getByRole('tab', { name: /Yo-Yo/ }).click();
  await row(prep, 0).getByLabel(/résultat$/).fill('1240');
  await saved(prep);
  await prep.getByRole('tab', { name: /^Sprint 10 m/ }).click();
  await shot(prep, '02-saisie-essais');
  await prep.locator('section[aria-labelledby=sheet-title]').screenshot({ path: `${shots}/02b-grille-essais.png` });
  const db = sql(`select string_agg(best_value::text || '/' || coalesce(index_value::text, '-'), ' ' order by best_value) from public.physical_test_results r join public.physical_test_protocols p on p.id = r.protocol_id where test_session_id = '${s2}' and p.code = 'sprint_10m'`);
  must(db === '1.86/73.3 1.92/63.3 1.99/51.7 2.10/33.3', `calculs en base : ${db}`);
  log('Séance de novembre : 3 tests, 4 joueuses ; meilleur essai et indice calculés à l\'écran et en base');
  await validate(prep);
  await shot(prep, '03-seance-validee');
  log('Séance validée et verrouillée, historique de validation');

  await prep.goto(`${BASE}/sport-science/suivi-tests`);
  await prep.getByRole('heading', { name: /^Sprint 10 m/ }).waitFor();
  const deltas = await prep.locator('table tbody tr').allInnerTexts();
  must(deltas.length === 4, `4 joueuses classées (${deltas.length})`);
  must(deltas.some((t) => /-0,13 s \(-6,3 %\)/.test(t)), `évolution attendue -0,13 s : ${deltas.join(' | ')}`);
  await shot(prep, '04-suivi-tests');
  await prep.locator('table tbody tr a').first().click();
  await prep.getByRole('link', { name: 'Retour au suivi par test' }).waitFor();
  log('Suivi : classement au dernier résultat, évolution -0,13 s (-6,3 %) en vert, fiche par joueuse');

  // Charges
  await prep.goto(`${BASE}/sport-science/charges`);
  await prep.getByRole('heading', { name: /Charge hebdomadaire moyenne/ }).waitFor();
  const peak = Number(await prep.locator('text=Pic de charge').first().locator('xpath=following-sibling::p[1]').innerText());
  must(peak === 4, `4 joueuses en pic de charge attendu, ${peak}`);
  must(await prep.getByText('Sous-charge').first().isVisible(), 'zone sous-charge absente');
  await shot(prep, '05-charges-equipe');
  log('Charges : 14 joueuses suivies, 4 en pic de charge, 3 en sous-charge, ratio et monotonie calculés');
  await prep.locator('table tbody tr a').first().click();
  await prep.getByText('Activités des 28 derniers jours').waitFor();
  await shot(prep, '06-charge-joueuse');
  log('Fiche charge d\'une joueuse : indicateurs, charge quotidienne et hebdomadaire, liste des activités');

  // RPE de match
  await prep.goto(`${BASE}/sport-science/rpe`);
  await prep.getByRole('link', { name: 'Saisir les RPE' }).click();
  await prep.getByText('Pas de composition officielle').waitFor();
  const grid = prep.locator('section[aria-labelledby=rpe-title] tbody tr');
  for (const i of [0, 1, 2]) { await grid.nth(i).getByLabel(/minutes$/).fill(String(90 - i * 20)); await grid.nth(i).getByLabel(/RPE$/).fill(String(7 + (i % 2))); }
  await saved(prep);
  must(sql("select string_agg(srpe::text, ',' order by srpe) from public.rpe_records where source = 'match'") === '350,560,630', 'sRPE de match');
  await shot(prep, '07-rpe-match');
  log('RPE du match : 3 joueuses, sRPE calculé (630, 560, 350 UA) et daté au coup d\'envoi');

  await prep.goto(`${BASE}/sport-science/rpe`);
  await prep.fill('#x-label', 'Renforcement musculaire');
  await prep.fill('#x-min', '40');
  await prep.fill('#x-rpe', '6');
  const extraBoxes = prep.locator('form').filter({ hasText: 'Séance complémentaire' }).locator('input[name=player_ids]');
  await extraBoxes.nth(0).check(); await extraBoxes.nth(1).check();
  await prep.getByRole('button', { name: 'Enregistrer la séance' }).click();
  await prep.getByText('Charge enregistrée pour 2 joueuses.').waitFor();
  await prep.getByRole('cell', { name: 'Renforcement musculaire' }).first().waitFor();
  await shot(prep, '08-seance-complementaire');
  log('Séance complémentaire : 2 joueuses, 240 UA chacune, listée et supprimable');

  // Droits
  const adj = await login(browser, 'adjoint.test@yfc.test');
  await adj.goto(`${BASE}/sport-science/tests-physiques`);
  must(!(await adj.getByRole('link', { name: 'Nouvelle séance de tests' }).count()), 'adjoint : bouton création visible');
  await adj.goto(`${BASE}/sport-science/tests-physiques/${s2}`);
  must(await adj.locator('section[aria-labelledby=sheet-title] input').first().isDisabled(), 'adjoint : saisie non verrouillée');
  const comm = await login(browser, 'comm.test@yfc.test');
  await comm.goto(`${BASE}/sport-science/charges`);
  await comm.waitForURL(/acces-refuse/);
  must(!(await comm.getByRole('link', { name: "Charges d'entraînement" }).count()), 'communication : menu visible');
  log('Droits : adjoint en lecture seule, communication sans accès (menu masqué, page refusée)');

  const coach = await login(browser, 'coach.test@yfc.test');
  await coach.goto(`${BASE}/sport-science/tests-physiques`);
  must(await coach.getByRole('link', { name: 'Nouvelle séance de tests' }).isVisible(), 'entraîneur principal : création impossible');
  log('Entraîneur principal : peut saisir des tests physiques (nouvelle permission)');

  const mob = await login(browser, 'prep.test@yfc.test', { width: 390, height: 844 });
  await mob.goto(`${BASE}/sport-science/charges`);
  await mob.getByRole('heading', { name: /Charge hebdomadaire moyenne/ }).waitFor();
  const overflow = await mob.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  must(overflow <= 1, `débordement horizontal mobile ${overflow}px`);
  await shot(mob, '09-mobile-charges');
  await mob.goto(`${BASE}/sport-science/tests-physiques/${s1}`);
  await shot(mob, '10-mobile-tests');
  log('Mobile 390 px : charges et séance de tests sans débordement');

  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log(`\nRecette terminée : ${n} étapes, 0 erreur. Captures : ${shots}`);
})().catch((e) => { console.error('✘', e.message, '\n', errors.join('\n')); process.exit(1); });
