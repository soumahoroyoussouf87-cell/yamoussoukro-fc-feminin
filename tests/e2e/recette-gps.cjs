/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Phase 5 · Livraison 2 » (Playwright) sur la pile Supabase LOCALE uniquement.
// Import d'un export CSV STATSports : colonnes reconnues, correspondance des noms, lignes écartées,
// valeurs conservées telles quelles, page de session, droits, suppression, mobile.
// Prérequis : application sur http://localhost:3000 (next start). La base locale est réinitialisée.
// Usage : node tests/e2e/recette-gps.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-gps';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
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
  sql(`insert into public.training_sessions (club_id, team_id, season_id, number, session_date, theme, status)
       select '6f1d6a3e-0000-4000-8000-000000000001', '6f1d6a3e-0000-4000-8000-000000000002', active_season_id, 950, current_date - 1, 'Séance GPS recette', 'valide'
       from public.application_settings where club_id = '6f1d6a3e-0000-4000-8000-000000000001'`);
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

(async () => {
  await setup();
  const yesterday = sql(`select to_char(current_date - 1, 'DD/MM/YYYY')`);
  const csv = path.join(shots, 'export-statsports.csv');
  fs.writeFileSync(csv, fs.readFileSync('tests/e2e/fixtures/gps-statsports-exemple.csv', 'utf8').replaceAll('DATE', yesterday));
  const browser = await chromium.launch();
  try {
    const prep = await login(browser, 'prep.test@yfc.test');
    await prep.goto(`${BASE}/sport-science/gps`);
    await prep.getByText('Aucune donnée GPS importée').waitFor();
    log('liste vide, bouton d\'import visible');

    await prep.goto(`${BASE}/sport-science/gps/import`);
    await prep.getByLabel('Fichier CSV').setInputFiles(csv);
    await prep.getByRole('heading', { name: '2. Colonnes' }).waitFor();
    must(await prep.getByText('en-tête ligne 2').isVisible(), 'ligne d\'en-tête non détectée');
    must((await prep.getByLabel('Colonne Max Speed (m/s)').inputValue()) === 'max_speed_kmh', 'vitesse non reconnue');
    must((await prep.getByLabel('Colonne Dynamic Stress Load').inputValue()) === 'player_load', 'DSL non reconnue');
    must((await prep.locator('#g-source').inputValue()) === 'statsports', 'capteur non détecté');
    log('en-tête après la ligne de titre, colonnes et capteur reconnus');

    must((await prep.getByLabel('Joueuse pour Joueuse1 KOUASSI').locator('option:checked').textContent()).includes('Kouassi'), 'Kouassi non reconnue');
    must((await prep.getByLabel('Joueuse pour TRAORE Joueuse2').locator('option:checked').textContent()).includes('Traoré'), 'Traoré (ordre inversé, sans accent) non reconnue');
    must((await prep.getByLabel('Joueuse pour Kone').locator('option:checked').textContent()).includes('Koné'), 'Koné (nom seul) non reconnue');
    must((await prep.getByLabel('Joueuse pour Joueuse Inconnue').inputValue()) === '', 'joueuse inconnue attribuée à tort');
    await shot(prep, '01-import-colonnes-joueuses');
    log('noms reconnus sans accents et dans les deux ordres ; inconnue laissée au staff');

    must(await prep.getByText('Joueuse non attribuée').isVisible(), 'ligne inconnue non écartée');
    must(await prep.getByText('Distance à haute intensité supérieure à la distance totale').isVisible(), 'incohérence non signalée');
    must(await prep.getByText('29,5').first().isVisible(), 'vitesse non convertie en km/h');
    await prep.getByRole('button', { name: 'Importer 4 ligne(s)' }).waitFor();
    log('vérification : 4 lignes retenues, 2 écartées (inconnue, incohérence), m/s → km/h');

    await prep.locator('#g-link').selectOption({ label: `${yesterday} · Séance n°950 · Séance GPS recette` });
    await prep.fill('#g-label', 'Séance GPS recette');
    await shot(prep, '02-import-verification');
    await prep.getByRole('button', { name: 'Importer 4 ligne(s)' }).click();
    await prep.waitForURL(/\/sport-science\/gps\/[0-9a-f-]+\?importe=4/);
    await prep.getByText('4 lignes importées').waitFor();
    const id = prep.url().match(/gps\/([0-9a-f-]+)/)[1];
    must(sql(`select count(*) from public.gps_metrics where gps_session_id = '${id}'`) === '4', 'nombre de mesures');
    must(sql(`select total_distance_m || '|' || max_speed_kmh from public.gps_metrics m join public.players p on p.id = m.player_id where gps_session_id = '${id}' and drill = '' and p.last_name = 'Kouassi'`) === '7812.4|29.5', 'valeurs Kouassi');
    must(sql(`select sprint_distance_m is null from public.gps_metrics m join public.players p on p.id = m.player_id where gps_session_id = '${id}' and p.last_name = 'Traoré'`) === 't', 'cellule vide inventée');
    must(sql(`select raw->>'Player Name' from public.gps_metrics m join public.players p on p.id = m.player_id where gps_session_id = '${id}' and p.last_name = 'Koné'`) === 'Kone', 'ligne d\'origine non conservée');
    must(sql(`select training_session_id is not null from public.gps_sessions where id = '${id}'`) === 't', 'lien séance');
    log('importation enregistrée : valeurs du fichier, cellule vide laissée vide, ligne d\'origine conservée, séance liée');

    await prep.getByRole('heading', { name: /Session entière/ }).waitFor();
    await prep.getByRole('heading', { name: /Jeu reduit 4c4/ }).waitFor();
    must(await prep.getByText('Moyenne du groupe').isVisible(), 'moyenne');
    await shot(prep, '03-session-gps');
    log('page de la session : session entière, exercice séparé, moyenne du groupe');

    await prep.goto(`${BASE}/sport-science/gps`);
    must(await prep.getByRole('link', { name: 'Séance GPS recette' }).isVisible(), 'liste');
    await shot(prep, '04-liste-gps');
    log('liste des importations');

    const adj = await login(browser, 'adjoint.test@yfc.test');
    await adj.goto(`${BASE}/sport-science/gps/${id}`);
    await adj.getByText('Moyenne du groupe').waitFor();
    must(!(await adj.getByRole('button', { name: 'Supprimer' }).count()), 'adjoint peut supprimer');
    const r = await adj.goto(`${BASE}/sport-science/gps/import`);
    must(!(await adj.getByLabel('Fichier CSV').count()), 'adjoint peut importer');
    log('entraîneur adjoint : lecture seule, pas d\'import', r?.status());

    const comm = await login(browser, 'comm.test@yfc.test');
    await comm.goto(`${BASE}/sport-science/gps/${id}`);
    must(!(await comm.getByText('Moyenne du groupe').count()), 'communication lit les GPS');
    log('communication : aucun accès');

    const mob = await login(browser, 'prep.test@yfc.test', { width: 390, height: 844 });
    await mob.goto(`${BASE}/sport-science/gps/${id}`);
    await mob.getByText('Moyenne du groupe').waitFor();
    await shot(mob, '05-mobile-session');
    log('mobile');

    await prep.goto(`${BASE}/sport-science/gps/${id}`);
    await prep.getByRole('button', { name: 'Supprimer' }).click();
    await prep.getByRole('button', { name: 'Confirmer la suppression' }).click();
    await prep.waitForURL(/\/sport-science\/gps$/);
    must(sql(`select count(*) from public.gps_metrics`) === '0', 'mesures non supprimées');
    log('suppression de l\'importation et de ses mesures');
  } finally {
    await browser.close();
  }
  if (errors.length) { console.error('ERREURS :', errors); process.exit(1); }
  console.log(`\nRecette GPS : ${n}/${n} étapes OK`);
})().catch((e) => { console.error('✘', e.message); console.error(errors); process.exit(1); });
