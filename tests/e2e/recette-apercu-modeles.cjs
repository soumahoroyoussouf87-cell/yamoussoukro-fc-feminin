/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Aperçu des modèles de séance » : vignette du schéma sur chaque carte, page d'aperçu, utilisation du modèle.
// Prérequis : pile Supabase LOCALE + application sur http://localhost:3000 (next start).
// Usage : node tests/e2e/recette-apercu-modeles.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-apercu-modeles';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const psql = (sql) => execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -qtA -c "${sql.replace(/"/g, '\\"')}"`, { encoding: 'utf8' }).trim();
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const errors = [];
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true, user_metadata: { full_name: email.split('.')[0] } }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/phase2-setup.sql`, { stdio: 'inherit' });
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/modeles-apercu.sql`, { stdio: 'inherit' });

  const browser = await chromium.launch();
  const login = async (email, viewport) => {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
    await page.goto(`${BASE}/connexion`);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', PW);
    await page.click('button[type=submit]');
    await page.waitForURL('**/tableau-de-bord');
    return page;
  };
  const page = await login('coach.test@yfc.test', { width: 1440, height: 900 });

  await page.goto(`${BASE}/entrainement/modeles`);
  expect((await page.locator('[role=img] svg').count()) === 1, 'une vignette de schéma attendue (modèle avec schéma)');
  expect((await page.getByRole('link', { name: 'Aperçu', exact: true }).count()) === 2, 'un bouton Aperçu par modèle');
  await page.screenshot({ path: `${shots}/01-liste-vignettes.png` });
  log('liste : vignette du schéma + bouton Aperçu sur chaque carte');

  await page.getByRole('link', { name: 'Aperçu', exact: true }).first().click();
  await page.waitForURL(/\/entrainement\/modeles\/[0-9a-f-]+$/);
  await page.getByRole('heading', { name: /Conservation \(recette\)/ }).waitFor();
  for (const txt of ['Conserver puis finir.', 'Prendre l\'information', '06h30 – 08h30', '20 × Ballons', '1. Échauffement', '2. Retour au calme', '2 × 10 min · récup. 60 s', 'Deux touches puis une.', '5 à 8 passes avant la cible.', '31 min de travail'])
    expect(await page.getByText(txt, { exact: false }).first().isVisible(), `aperçu : « ${txt} » absent`);
  expect((await page.locator('[role=img] svg').count()) === 1, 'schéma de l\'exercice absent de l\'aperçu');
  await page.screenshot({ path: `${shots}/02-apercu.png`, fullPage: true });
  log('aperçu : objectifs, horaires, matériel, phases, dosage, consignes et schéma');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${shots}/02b-apercu-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('link', { name: 'Utiliser ce modèle' }).first().click();
  await page.waitForURL(/\/entrainement\/seances\/nouvelle\?modele=/);
  await page.fill('[name=date]', new Date(Date.now() + 86400000).toISOString().slice(0, 10));
  await page.getByRole('button', { name: 'Créer la séance' }).click();
  await page.waitForURL(/\/entrainement\/seances\/[0-9a-f-]+\?etape=1/);
  expect(psql('select count(*) from public.session_exercises') === '2', 'la séance créée depuis le modèle doit avoir 2 exercices');
  log('« Utiliser ce modèle » crée la fiche avec ses exercices');

  // Modèle sans schéma : emplacement neutre, aperçu sans erreur.
  await page.goto(`${BASE}/entrainement/modeles`);
  await page.getByRole('link', { name: 'Aperçu du modèle Modèle sans schéma (recette)' }).click();
  await page.getByRole('heading', { name: /sans schéma/ }).waitFor();
  expect((await page.locator('[role=img] svg').count()) === 0, 'aucun schéma attendu');
  log('modèle sans schéma : aperçu sans erreur');

  // Rôle en lecture seule (communication) : aperçu visible, pas de bouton Utiliser.
  const ro = await login('comm.test@yfc.test', { width: 390, height: 844 });
  await ro.goto(`${BASE}/entrainement/modeles`);
  if (await ro.getByRole('link', { name: 'Aperçu', exact: true }).count()) {
    await ro.getByRole('link', { name: 'Aperçu', exact: true }).first().click();
    await ro.waitForURL(/\/entrainement\/modeles\/[0-9a-f-]+$/);
    expect((await ro.getByRole('link', { name: 'Utiliser ce modèle' }).count()) === 0, 'lecture seule : pas de bouton Utiliser');
    await ro.screenshot({ path: `${shots}/03-apercu-mobile.png`, fullPage: true });
    log('lecture seule (mobile) : aperçu sans bouton Utiliser');
  } else {
    log('rôle communication sans accès aux modèles (planning.read absent) : rien à vérifier');
  }

  await browser.close();
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`Recette OK (${n} étapes)`);
})().catch((e) => { console.error('✘', e.message); process.exit(1); });
