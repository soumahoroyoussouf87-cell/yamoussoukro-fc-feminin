/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Importer un schéma dans le tableau tactique » (Playwright) sur la pile Supabase LOCALE.
// Prérequis : application sur http://localhost:3000 (next start).
// Usage : node tests/e2e/recette-import-schema.cjs <dossier-captures> <fiche.pdf>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-import-schema';
const pdfFile = process.argv[3] || path.join(__dirname, 'fixtures/doc.pdf');
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const C = '6f1d6a3e-0000-4000-8000-000000000001';
const errors = [];
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const sql = (q) => execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -At`, { input: q, encoding: "utf8" }).trim();

(async () => {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/phase2-setup.sql`, { stdio: 'inherit' });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`CONSOLE ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', 'coach.test@yfc.test');
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');

  // Séance du mardi avec deux exercices (sans schéma).
  const monday = sql(`select date_trunc('week', current_date + 7)::date`);
  const tuesday = sql(`select (date '${monday}' + 1)::text`);
  await page.goto(`${BASE}/entrainement/seances/nouvelle`);
  await page.fill('[name=date]', tuesday);
  await page.getByRole('button', { name: 'Créer la séance' }).click();
  await page.waitForURL(/\/entrainement\/seances\/[0-9a-f-]+\?etape=1/);
  const id = page.url().match(/seances\/([0-9a-f-]+)/)[1];
  sql(`with e1 as (insert into public.exercises (club_id, title, category, organisation) values ('${C}', 'Conserver pour trouver la profondeur', 'tactique_offensive', 'Terrain 35 x 30 m, 6 contre 6 + 2 jokers') returning id),
       e2 as (insert into public.exercises (club_id, title, category) values ('${C}', 'Jeu réduit avec finition', 'tactique_offensive') returning id),
       ph as (insert into public.session_phases (club_id, session_id, sort_order, title) values ('${C}', '${id}', 0, 'Partie principale') returning id)
       insert into public.session_exercises (club_id, session_id, exercise_id, phase_id, sort_order, duration_min, series)
       select '${C}'::uuid, '${id}'::uuid, e1.id, ph.id, 0, 20, 1 from e1, ph union all select '${C}'::uuid, '${id}'::uuid, e2.id, ph.id, 1, 15, 1 from e2, ph`);
  log('séance du mardi avec deux exercices sans schéma');

  await page.goto(`${BASE}/entrainement/seances/${id}?etape=4`);
  await page.getByText('Aucun schéma : dessine-le').waitFor();
  await page.getByRole('button', { name: 'Importer un schéma' }).first().click();
  await page.getByText("Page d'un PDF").waitFor();
  await page.screenshot({ path: `${shots}/01-choix-source.png` });
  log('fenêtre « Importer un schéma » : image, PDF, schéma existant, fichier de données');

  await page.setInputFiles('input[accept="application/pdf,.pdf"]', pdfFile);
  await page.getByText('Choisis la page du PDF').waitFor({ timeout: 30000 });
  await page.getByRole('button', { name: /Page 2/ }).waitFor();
  await page.screenshot({ path: `${shots}/02-pages-pdf.png` });
  await page.getByRole('button', { name: /Page 2/ }).click();
  await page.getByText('Recadre le schéma').waitFor({ timeout: 30000 });
  const crop = page.locator('img[alt="Image à recadrer"]');
  await crop.waitFor();
  const b = await crop.boundingBox();
  await page.mouse.move(b.x + b.width * 0.117, b.y + b.height * 0.084);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.779, b.y + b.height * 0.372, { steps: 8 });
  await page.mouse.up();
  await page.screenshot({ path: `${shots}/03-recadrage.png` });
  await page.getByRole('button', { name: 'Utiliser comme schéma' }).click();
  await page.getByText('Schéma importé en fond du tableau').waitFor({ timeout: 20000 });
  log('page 2 du PDF choisie et recadrée sur le schéma');

  // Dessin par-dessus : une joueuse YFC et une flèche de passe.
  const board = page.locator('svg[aria-label^="Schéma tactique"]');
  const bb = await board.boundingBox();
  await page.getByRole('button', { name: 'Équipe YFC' }).click();
  await page.mouse.click(bb.x + bb.width * 0.5, bb.y + bb.height * 0.55);
  await page.getByRole('button', { name: 'Flèche : Passe' }).click();
  await page.mouse.move(bb.x + bb.width * 0.5, bb.y + bb.height * 0.55);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width * 0.7, bb.y + bb.height * 0.3, { steps: 6 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Sélection' }).first().click();
  await page.getByLabel("Netteté de l'image importée").fill('80');
  await page.getByRole('button', { name: 'Enregistrer le schéma' }).click();
  await page.getByText('Schéma enregistré.').waitFor();
  await page.reload();
  await page.getByText("Schéma de l'exercice (bibliothèque).").waitFor();
  if (!(await page.locator('svg[aria-label^="Schéma tactique"] image').count())) throw new Error('image absente après rechargement');
  await page.locator('div.flex.flex-col.gap-3', { has: board }).last().scrollIntoViewIfNeeded();
  await page.getByText('Tableau tactique', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded")][1]').screenshot({ path: `${shots}/04-schema-importe-annote.png` });
  const size = sql(`select pg_column_size(data) from public.tactical_diagrams limit 1`);
  log(`schéma importé + joueuse + flèche enregistrés et rechargés (${Math.round(size / 1024)} Ko en base)`);

  // Reprendre ce schéma dans le 2e exercice.
  await page.getByRole('button', { name: /Jeu réduit avec finition/ }).click();
  await page.getByText('Aucun schéma : dessine-le').waitFor();
  await page.getByRole('button', { name: 'Importer un schéma' }).first().click();
  await page.getByRole('button', { name: /Schéma existant/ }).click();
  await page.getByText('Le schéma choisi est copié').waitFor();
  await page.getByRole('dialog').getByRole('button', { name: /Conserver pour trouver la profondeur/ }).waitFor();
  await page.screenshot({ path: `${shots}/05-schema-existant.png` });
  await page.getByRole('dialog').getByRole('button', { name: /Conserver pour trouver la profondeur/ }).click();
  await page.getByText(/repris : pense à l'enregistrer/).waitFor({ timeout: 15000 });
  await page.getByLabel('Titre du schéma').fill('Jeu réduit avec finition');
  await page.getByRole('button', { name: 'Enregistrer le schéma' }).click();
  await page.getByText('Schéma enregistré.').waitFor();
  const count = sql(`select count(*) from public.tactical_diagrams where data ? 'bg'`);
  if (count !== '2') throw new Error(`2 schémas avec image attendus, ${count}`);
  log('schéma repris dans le 2e exercice (copie indépendante)');

  // Image simple (PNG) + export PNG du tableau.
  await page.getByRole('button', { name: 'Importer un schéma' }).first().click();
  await page.setInputFiles('input[accept="image/png,image/jpeg,image/webp,image/*"]', path.join(shots, '02-pages-pdf.png'));
  await page.getByRole('button', { name: "Toute l'image" }).click();
  await page.getByRole('button', { name: 'Utiliser comme schéma' }).click();
  await page.getByText('Schéma importé en fond du tableau').waitFor({ timeout: 20000 });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PNG HD' }).click()]);
  await dl.saveAs(`${shots}/06-export-png.png`);
  await page.getByRole('button', { name: 'Annuler (Ctrl+Z)' }).click();
  log('image PNG importée, export PNG HD du tableau OK, annulation');

  // PDF de la fiche et de la semaine.
  await page.goto(`${BASE}/entrainement/seances/${id}?etape=8`);
  const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  await pdf.saveAs(`${shots}/07-fiche.pdf`);
  await page.goto(`${BASE}/planification/programme?semaine=${monday}`);
  const [wk] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.getByRole('button', { name: 'PDF de la semaine' }).click()]);
  await wk.saveAs(`${shots}/08-semaine.pdf`);
  log('PDF de la fiche et PDF de la semaine générés');

  // Téléphone.
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, storageState: await ctx.storageState() });
  const m = await mob.newPage();
  await m.goto(`${BASE}/entrainement/seances/${id}?etape=4`);
  await m.locator('svg[aria-label^="Schéma tactique"] image').first().waitFor();
  await m.getByRole('button', { name: 'Importer un schéma' }).first().click();
  await m.screenshot({ path: `${shots}/09-telephone.png` });
  log('téléphone : tableau et fenêtre d’import');

  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('RECETTE OK');
})().catch((e) => { console.error(e, errors.join('\n')); process.exit(1); });
