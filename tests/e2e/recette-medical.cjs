/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Phase 5 · Livraison 3 » (Playwright) sur la pile Supabase LOCALE uniquement.
// Suivi médical (staff médical seul, sans diagnostic), disponibilité synchronisée sans détail médical,
// étapes du retour au jeu, questionnaire de récupération, droits, mobile.
// Prérequis : application sur http://localhost:3000 (next start). La base locale est réinitialisée.
// Usage : node tests/e2e/recette-medical.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-medical';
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
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test', 'prep.test@yfc.test', 'med.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true, user_metadata: { full_name: email.split('.')[0] } }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/phase2-setup.sql`, { stdio: 'inherit' });
  sql(`insert into public.user_roles (user_id, club_id, role_id) select u.id, '6f1d6a3e-0000-4000-8000-000000000001', r.id from auth.users u, public.roles r where u.email = 'prep.test@yfc.test' and r.code = 'fitness_coach'`);
  sql(`insert into public.user_roles (user_id, club_id, role_id) select u.id, '6f1d6a3e-0000-4000-8000-000000000001', r.id from auth.users u, public.roles r where u.email = 'med.test@yfc.test' and r.code = 'medical_staff'`);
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

const badge = async (page, name) => (await page.getByRole('row').filter({ hasText: name }).first().textContent()) || '';

(async () => {
  await setup();
  const yesterday = sql(`select (current_date - 1)::text`);
  const twoAgo = sql(`select (current_date - 2)::text`);
  const fiveAgo = sql(`select (current_date - 5)::text`);
  const inTen = sql(`select (current_date + 10)::text`);
  const today = sql(`select current_date::text`);
  const browser = await chromium.launch();
  try {
    const med = await login(browser, 'med.test@yfc.test');
    await med.goto(`${BASE}/medical`);
    await med.getByText('Aucune blessure en cours').waitFor();
    await med.locator('#i-player').selectOption({ label: '5. Joueuse5 Bamba' });
    await med.fill('#i-date', fiveAgo);
    await med.locator('#i-zone').selectOption('cuisse_arriere');
    await med.locator('#i-side').selectOption('droite');
    await med.locator('#i-context').selectOption('match');
    await med.locator('#i-mech').selectOption('sans_contact');
    await med.fill('#i-return', inTen);
    await med.fill('#i-notes', 'Glace et repos, suivi kiné');
    await med.getByRole('button', { name: 'Déclarer la blessure' }).click();
    await med.waitForURL(/\/medical\/[0-9a-f-]+\?nouvelle=1/);
    const id = med.url().match(/medical\/([0-9a-f-]+)/)[1];
    await med.getByText('Blessure déclarée').waitFor();
    must(sql(`select count(*) from medical.injuries`) === '1', 'blessure non enregistrée');
    must(sql(`select status || '|' || reason || '|' || coalesce(sporting_note, '') from public.player_current_availability a join public.players p on p.id = a.player_id where p.last_name = 'Bamba'`) === 'indisponible|blessure|', 'disponibilité');
    log('le staff médical déclare une blessure (zone, côté, contexte, sans diagnostic) ; disponibilité « indisponible · blessure »');

    const coach = await login(browser, 'coach.test@yfc.test');
    await coach.goto(`${BASE}/disponibilites`);
    const row = await badge(coach, 'Bamba');
    must(/Indisponible/.test(row) && /Blessure/i.test(row), `ligne disponibilité coach : ${row}`);
    must(!/cuisse|Glace|kiné/i.test(await coach.content()), 'détail médical visible par l\'entraîneur');
    await coach.goto(`${BASE}/medical`);
    await coach.waitForURL(/acces-refuse/);
    await coach.goto(`${BASE}/medical/${id}`);
    await coach.waitForURL(/acces-refuse/);
    await shot(coach, '02-disponibilites-entraineur');
    log('entraîneur principal : voit « indisponible · blessure », aucun détail, suivi médical refusé');

    await med.goto(`${BASE}/medical/${id}`);
    await med.fill('#s-date', twoAgo);
    await med.locator('#s-phase').selectOption('reathletisation');
    await med.fill('#s-note', 'Vélo et proprioception');
    await med.getByRole('button', { name: "Ajouter l'étape" }).click();
    await med.getByText('Vélo et proprioception').waitFor();
    await med.fill('#s-date', yesterday);
    await med.locator('#s-phase').selectOption('reprise_partielle');
    await med.getByText('Disponibilité affichée au staff : Restreinte').waitFor();
    await med.getByRole('button', { name: "Ajouter l'étape" }).click();
    await med.getByText('Reprise partielle avec le groupe ·').waitFor();
    must(sql(`select status from public.player_current_availability a join public.players p on p.id = a.player_id where p.last_name = 'Bamba'`) === 'restreinte', 'restreinte');
    await shot(med, '01-blessure-retour-au-jeu');
    await coach.goto(`${BASE}/disponibilites`);
    must(/Restreinte/.test(await badge(coach, 'Bamba')), 'coach ne voit pas restreinte');
    log('étapes du retour au jeu : réathlétisation puis reprise partielle → « restreinte » pour le staff');

    await med.fill('#s-date', today);
    await med.locator('#s-phase').selectOption('reprise_complete');
    await med.getByRole('button', { name: "Ajouter l'étape" }).click();
    await med.getByText('Retour complet').waitFor();
    must(sql(`select status from public.player_current_availability a join public.players p on p.id = a.player_id where p.last_name = 'Bamba'`) === 'disponible', 'disponible');
    await med.goto(`${BASE}/medical`);
    await med.getByRole('heading', { name: /Historique/ }).waitFor();
    await shot(med, '03-suivi-medical');
    log('reprise complète : joueuse disponible, blessure passée dans l\'historique (5 jours)');

    must(sql(`select count(*) from public.audit_logs where table_name in ('injuries','injury_steps') or new_data::text ilike '%Glace%'`) === '0', 'médical dans le journal général');
    must(Number(sql(`select count(*) from medical.audit_logs`)) >= 4, 'journal médical');
    log('journal médical séparé ; rien de médical dans le journal général');

    for (const email of ['prep.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test']) {
      const p = await login(browser, email);
      await p.goto(`${BASE}/medical`);
      await p.waitForURL(/acces-refuse/);
      await p.context().close();
    }
    log('préparateur, communication, team manager : suivi médical refusé');

    const prep = await login(browser, 'prep.test@yfc.test');
    await prep.goto(`${BASE}/sport-science/recuperation`);
    await prep.getByRole('heading', { name: 'Réponses du jour' }).waitFor();
    const fill = async (name, vals) => { for (const [k, v] of Object.entries(vals)) await prep.getByLabel(`${name} : ${k}`).fill(v); };
    await fill('Joueuse1 Kouassi', { 'Sommeil (h)': '7,5', 'Qualité du sommeil': '4', 'Fatigue': '2', 'Courbatures': '2', 'Stress': '1', 'Humeur': '5' });
    await fill('Joueuse2 Traoré', { 'Sommeil (h)': '5', 'Qualité du sommeil': '2', 'Fatigue': '4', 'Courbatures': '5' });
    await fill('Joueuse3 Koné', { 'Fatigue': '3' });
    await prep.getByLabel('Joueuse3 Koné : Stress').fill('7');
    await prep.getByText('Stress : entier de 1 à 5').waitFor();
    await prep.getByLabel('Joueuse3 Koné : Stress').fill('');
    await prep.getByText(/Enregistré/).first().waitFor({ timeout: 15000 });
    await prep.waitForTimeout(1500);
    must(sql(`select count(*) from public.wellness_records`) === '3', `réponses : ${sql('select count(*) from public.wellness_records')}`);
    must(sql(`select sleep_hours from public.wellness_records w join public.players p on p.id = w.player_id where p.last_name = 'Kouassi'`) === '7.5', 'virgule décimale');
    await prep.reload();
    await prep.getByRole('heading', { name: /Moyennes sur 7 jours/ }).waitFor();
    must((await prep.getByRole('row').filter({ hasText: 'Traoré' }).last().locator('.text-warning').count()) === 4, 'repères orange Traoré');
    await shot(prep, '04-recuperation');
    log('questionnaire de récupération : saisie automatique, virgule acceptée, valeur hors échelle refusée, repères en orange');

    const adj = await login(browser, 'adjoint.test@yfc.test');
    await adj.goto(`${BASE}/sport-science/recuperation`);
    must(await adj.getByLabel('Joueuse1 Kouassi : Fatigue').isDisabled(), 'adjoint peut saisir');
    must((await adj.getByLabel('Joueuse1 Kouassi : Fatigue').inputValue()) === '2', 'adjoint ne lit pas');
    const comm = await login(browser, 'comm.test@yfc.test');
    await comm.goto(`${BASE}/sport-science/recuperation`);
    await comm.waitForURL(/acces-refuse/);
    log('récupération : lecture seule pour l\'adjoint, refusée à la communication');

    const mob = await login(browser, 'med.test@yfc.test', { width: 390, height: 844 });
    await mob.goto(`${BASE}/medical/${id}`);
    await mob.getByRole('heading', { name: 'Retour au jeu' }).waitFor();
    await shot(mob, '05-mobile-blessure');
    log('mobile');

    await med.goto(`${BASE}/medical/${id}`);
    await med.getByRole('button', { name: 'Supprimer' }).click();
    await med.getByRole('button', { name: 'Confirmer la suppression' }).click();
    await med.waitForURL(/\/medical$/);
    must(sql(`select count(*) from medical.injuries`) === '0' && sql(`select count(*) from public.player_availability`) === '0', 'suppression');
    log('suppression de la blessure et de la disponibilité créée');
  } finally {
    await browser.close();
  }
  if (errors.length) { console.error('ERREURS :', errors); process.exit(1); }
  console.log(`\nRecette médical : ${n}/${n} étapes OK`);
})().catch((e) => { console.error('✘', e.message); console.error(errors); process.exit(1); });
