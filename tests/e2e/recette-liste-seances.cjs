/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Liste des fiches de séance » : boutons Modifier / Supprimer sur chaque ligne.
// Prérequis : pile Supabase LOCALE + application sur http://localhost:3000 (next start).
// Usage : node tests/e2e/recette-liste-seances.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-liste-seances';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const psql = (sql) => execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -qtA -c "${sql.replace(/"/g, '\\"')}"`, { encoding: 'utf8' }).trim();
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const errors = [];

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

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', 'coach.test@yfc.test');
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');

  // Trois brouillons vides + un avec thème.
  for (let i = 0; i < 3; i++) {
    await page.goto(`${BASE}/entrainement/seances/nouvelle`);
    await page.fill('[name=date]', new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    await page.getByRole('button', { name: 'Créer la séance' }).click();
    await page.waitForURL(/\/entrainement\/seances\/[0-9a-f-]+\?etape=1/);
  }
  psql("update public.training_sessions set theme = 'Organisation défensive', intensity = 'faible' where number = 1");
  log('3 brouillons créés');

  await page.goto(`${BASE}/entrainement/seances`);
  const rows = page.locator('tbody tr');
  if ((await rows.count()) !== 3) throw new Error('3 lignes attendues');
  if ((await page.getByRole('link', { name: 'Modifier' }).count()) !== 3) throw new Error('bouton Modifier absent');
  await page.screenshot({ path: `${shots}/01-liste-boutons.png` });
  log('liste : un bouton Modifier et un bouton Supprimer par ligne');

  await page.getByRole('link', { name: 'Modifier' }).first().click();
  await page.waitForURL(/\/entrainement\/seances\/[0-9a-f-]+/);
  await page.getByRole('heading', { level: 2 }).first().waitFor();
  if (await page.getByText('Lecture seule').count()) throw new Error('fiche en lecture seule');
  await page.screenshot({ path: `${shots}/02-fiche-ouverte.png` });
  log('Modifier ouvre la fiche en modification');

  await page.goto(`${BASE}/entrainement/seances`);
  const last = rows.last();
  await last.getByRole('button', { name: /Supprimer/ }).click();
  await page.screenshot({ path: `${shots}/03-confirmation-suppression.png` });
  await last.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 2, null, { timeout: 15000 });
  await page.screenshot({ path: `${shots}/04-apres-suppression.png` });
  if (psql('select count(*) from public.training_sessions') !== '2') throw new Error('suppression non faite en base');
  log('Supprimer (deux clics) efface le brouillon');

  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Recette OK');
})().catch((e) => { console.error(e); process.exit(1); });
