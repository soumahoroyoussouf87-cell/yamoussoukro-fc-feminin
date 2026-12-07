/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Fiche de séance sur une page » (Playwright) sur la pile Supabase LOCALE.
// Prérequis : application sur http://localhost:3000 (next start) et séances de la semaine
// chargées en local. Usage : node tests/e2e/recette-fiche-une-page.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-fiche-une-page';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
// pdfinfo (poppler) : nombre de pages et format de chaque page.
const info = (file) => execSync(`pdfinfo -f 1 -l 999 "${file}"`, { encoding: 'utf8' });
const pages = (file) => Number(info(file).match(/^Pages:\s+(\d+)/m)[1]);
const sizes = (file) => [...new Set([...info(file).matchAll(/size:\s+([\d.]+ x [\d.]+ pts)/g)].map((m) => m[1]))];

(async () => {
  const rows = execSync(`psql "${env.DB_URL}" -Atc "select number || '|' || id from public.training_sessions order by number"`, { encoding: 'utf8' }).trim().split('\n').map((l) => l.split('|'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', 'coach.test@yfc.test');
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');
  for (const [num, id] of rows) {
    await page.goto(`${BASE}/entrainement/seances/${id}?etape=8`);
    await page.getByRole('button', { name: 'PDF', exact: true }).waitFor();
    const t0 = Date.now();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
    const file = `${shots}/seance-${num}-fiche-complete.pdf`;
    await dl.saveAs(file);
        console.log(`séance ${num} : ${pages(file)} page(s), ${sizes(file).join(' / ')}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    if (pages(file) !== 1) throw new Error(`séance ${num} : ${pages(file)} pages`);
    await page.getByRole('button', { name: 'Aperçu' }).click();
    await page.getByText('Aperçu · 1 page(s)').waitFor({ timeout: 120000 });
  }
  await page.screenshot({ path: `${shots}/apercu-une-page.png`, fullPage: true });
  await page.goto(`${BASE}/planification/programme?semaine=2026-12-07`);
  const t1 = Date.now();
  const [wk] = await Promise.all([page.waitForEvent('download', { timeout: 300000 }), page.getByRole('button', { name: 'PDF de la semaine' }).click()]);
  await wk.saveAs(`${shots}/rapport-semaine.pdf`);
  const wfile = `${shots}/rapport-semaine.pdf`;
  console.log(`PDF de la semaine : ${pages(wfile)} page(s) pour ${rows.length} séances, ${sizes(wfile).join(' / ')}, ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  if (pages(wfile) !== rows.length + 1) throw new Error('PDF de la semaine : une page par séance attendue');
  if (errors.length) throw new Error(errors.join('\n'));
  await browser.close();
  console.log('Recette OK');
})().catch((e) => { console.error(e); process.exit(1); });
