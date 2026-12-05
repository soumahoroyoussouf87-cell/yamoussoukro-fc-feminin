/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Rapport complet du match » (Playwright) sur la pile Supabase LOCALE.
// Prérequis : application sur http://localhost:3000 (next start).
// Usage : node tests/e2e/recette-rapport-match.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-rapport-match';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const errors = [];
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);

(async () => {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  for (const f of ['phase2-setup.sql', 'rapport-match-setup.sql']) execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/${f}`, { stdio: 'inherit' });
  const matchId = execSync(`psql "${env.DB_URL}" -Atc "select id from public.matches where matchday = 'Journée 6'"`, { encoding: 'utf8' }).trim();
  log('jeu de recette : match joué J6 complet', matchId);

  const browser = await chromium.launch();
  async function login(email, viewport = { width: 1440, height: 1000 }) {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${email} PAGEERROR ${e.message}`));
    page.on('response', (r) => { if (r.status() >= 500) errors.push(`${email} HTTP ${r.status()} ${r.url()}`); });
    await page.goto(`${BASE}/connexion`);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', PW);
    await page.click('button[type=submit]');
    await page.waitForURL('**/tableau-de-bord');
    return page;
  }
  const coach = await login('coach.test@yfc.test');
  await coach.goto(`${BASE}/competition/rencontres/${matchId}`);
  await coach.getByText('Rapport complet du match').first().waitFor();
  await coach.screenshot({ path: `${shots}/01-match-center-bouton.png` });
  log('Match Center : carte « Rapport complet du match »');

  const [report] = await Promise.all([coach.context().waitForEvent('page'), coach.getByRole('link', { name: 'Ouvrir le rapport complet' }).click()]);
  await report.waitForLoadState('networkidle');
  for (const t of ['RAPPORT COMPLET DU MATCH', 'Victoire', 'Buts YFC', 'Fiche du match', 'Avant-match', 'Composition et statistiques individuelles', 'Chronologie du match', 'Données GPS', "Analyse d'après-match", 'Gestion des temps faibles', 'Domicile (Bleu / rose)', 'sRPE total']) {
    await report.getByText(t, { exact: false }).first().waitFor({ timeout: 10000 });
  }
  await report.screenshot({ path: `${shots}/02-rapport-complet.png`, fullPage: true });
  if ((await report.locator("svg[role=img]").count()) < 10) throw new Error("icônes des événements absentes");
  log('rapport complet : toutes les sections présentes');

  const [dl] = await Promise.all([report.waitForEvent('download'), report.getByRole('button', { name: 'Exporter en JPEG' }).click()]);
  await dl.saveAs(`${shots}/03-export-rapport.jpg`);
  log('export JPEG :', dl.suggestedFilename());
  await report.emulateMedia({ media: 'print' });
  await report.pdf({ path: `${shots}/04-impression.pdf`, format: 'A4', printBackground: true });
  log('impression PDF A4');

  await coach.goto(`${BASE}/competition/rencontres/${matchId}/direct`);
  await coach.getByText('Chronologie').first().waitFor();
  await coach.screenshot({ path: `${shots}/06-pendant-le-match.png`, fullPage: true });
  await coach.goto(`${BASE}/competition/rencontres/${matchId}/rapport`);
  await coach.getByRole('link', { name: 'Rapport complet du match' }).waitFor();
  await coach.goto(`${BASE}/rapports/matchs`);
  await coach.getByRole('link', { name: 'Ouvrir' }).first().waitFor();
  log('liens : onglet Après-match et Rapports › Rapports de match');

  const comm = await login('comm.test@yfc.test');
  await comm.goto(`${BASE}/impression/rapport-match/${matchId}`);
  const body = await comm.locator('body').innerText();
  if (/Données GPS|sRPE/.test(body)) throw new Error('communication voit des données de sport science');
  log('rôle communication : sans GPS ni RPE (', body.includes('RAPPORT COMPLET') ? 'rapport visible' : 'accès refusé', ')');

  const mobile = await login('coach.test@yfc.test', { width: 390, height: 844 });
  await mobile.goto(`${BASE}/competition/rencontres/${matchId}`);
  await mobile.getByText('Rapport complet du match').first().waitFor();
  await mobile.screenshot({ path: `${shots}/05-mobile.png` });
  log('téléphone');

  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Recette rapport complet du match : OK');
})().catch((e) => { console.error(e); process.exit(1); });
