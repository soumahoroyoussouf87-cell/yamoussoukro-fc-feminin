/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Événements du match modifiables » (Playwright) sur la pile Supabase LOCALE.
// Prérequis : application sur http://localhost:3000 (next start).
// Usage : node tests/e2e/recette-evenements-modifiables.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-evenements';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const errors = [];
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const sql = (q) => execSync(`psql "${env.DB_URL}" -Atc "${q}"`, { encoding: 'utf8' }).trim();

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
  const matchId = sql("select id from public.matches where matchday = 'Journée 6'");
  const goalId = sql(`select id from public.match_events where match_id = '${matchId}' and minute = 23`);
  log('jeu de recette : match J6 avec 10 événements');

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', 'coach.test@yfc.test');
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');

  await page.goto(`${BASE}/competition/rencontres/${matchId}/direct`);
  if ((await page.getByLabel('Modifier').count()) !== 10) throw new Error('crayon absent');
  await page.screenshot({ path: `${shots}/01-crayon-modifier.png` });
  log('chronologie : un crayon « Modifier » par événement');

  await page.locator(`a[href*="modifier=${goalId}"]`).click();
  await page.getByText("Modifier l'événement").waitFor();
  if ((await page.inputValue('input[name=minute]')) !== '23') throw new Error('minute non pré-remplie');
  const passeuseAvant = await page.inputValue('select[name=related_player_id]');
  if (!passeuseAvant) throw new Error('passeuse non pré-remplie');
  await page.screenshot({ path: `${shots}/02-formulaire-pre-rempli.png` });
  log('formulaire pré-rempli (minute 23, buteuse, passeuse, observation)');

  // Erreur : remplacement sans joueuse entrante
  await page.selectOption('select[name=type]', 'remplacement');
  await page.selectOption('select[name=related_player_id]', '');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.getByText('Joueuse entrante requise').waitFor();
  log('contrôle : remplacement sans entrante refusé');

  await page.selectOption('select[name=type]', 'but');
  await page.fill('input[name=minute]', '27');
  const opts = await page.locator('select[name=related_player_id] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
  const nouvelle = opts.find((v) => v !== passeuseAvant && v !== '');
  await page.selectOption('select[name=related_player_id]', nouvelle);
  await page.fill('textarea[name=note]', 'Frappe croisée (minute corrigée)');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForURL((u) => !u.search.includes('modifier'));
  await page.getByText('Ajouter un événement').waitFor();
  await page.getByText('Frappe croisée (minute corrigée)').waitFor();
  const row = sql(`select minute || '|' || related_player_id from public.match_events where id = '${goalId}'`);
  if (row !== `27|${nouvelle}`) throw new Error(`base non mise à jour : ${row}`);
  await page.screenshot({ path: `${shots}/03-evenement-modifie.png` });
  log('enregistré : 27e minute, nouvelle passeuse, retour au formulaire d’ajout');

  await page.goto(`${BASE}/competition/rencontres/${matchId}/direct?modifier=${goalId}`);
  await page.getByRole('link', { name: 'Annuler' }).click();
  await page.getByText('Ajouter un événement').waitFor();
  log('bouton Annuler');

  await page.goto(`${BASE}/impression/rapport-match/${matchId}`);
  await page.getByText('Frappe croisée (minute corrigée)').first().waitFor();
  await page.getByText("27'").first().waitFor();
  await page.screenshot({ path: `${shots}/04-rapport-a-jour.png`, fullPage: true });
  log('rapport complet du match à jour');

  // Liens vidéo des buts : séquence de la vidéothèque + lien direct
  const clubId = sql(`select club_id from public.matches where id = '${matchId}'`);
  sql(`insert into public.videos (club_id, title, kind, external_id, match_id) values ('${clubId}', 'Match J6 complet', 'match', 'dQw4w9WgXcQ', '${matchId}')`);
  sql(`insert into public.video_clips (club_id, video_id, title, start_s, end_s) select '${clubId}', id, 'But de la 78e', 4712, 4730 from public.videos where external_id = 'dQw4w9WgXcQ'`);
  const goal2 = sql(`select id from public.match_events where match_id = '${matchId}' and minute = 78`);
  await page.goto(`${BASE}/competition/rencontres/${matchId}/direct?modifier=${goal2}`);
  const clipOpt = await page.locator('select[name=clip_id] option', { hasText: 'But de la 78e' }).getAttribute('value');
  await page.selectOption('select[name=clip_id]', clipOpt);
  await page.screenshot({ path: `${shots}/05-choix-sequence.png` });
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForURL((u) => !u.search.includes('modifier'));
  await page.goto(`${BASE}/competition/rencontres/${matchId}/direct?modifier=${goalId}`);
  await page.fill('input[name=video_url]', 'pas un lien');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForTimeout(800);
  if (!page.url().includes('modifier')) throw new Error('lien invalide accepté');
  await page.fill('input[name=video_url]', 'https://youtu.be/dQw4w9WgXcQ?t=1395');
  await page.getByRole('button', { name: 'Enregistrer les modifications' }).click();
  await page.waitForURL((u) => !u.search.includes('modifier'));
  if ((await page.getByText('Voir la séquence vidéo').count()) !== 2) throw new Error('liens vidéo absents de la chronologie');
  await page.screenshot({ path: `${shots}/06-chronologie-liens-video.png` });
  log('liens vidéo : séquence de la vidéothèque (78e) + lien direct (27e)');

  await page.goto(`${BASE}/impression/rapport-match/${matchId}`);
  const hrefs = await page.locator('a', { hasText: 'Vidéo du but' }).evaluateAll((as) => as.map((a) => a.href));
  if (hrefs.length !== 2 || !hrefs.includes('https://youtu.be/dQw4w9WgXcQ?t=1395') || !hrefs.includes('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=4712s')) throw new Error(`liens du rapport : ${hrefs}`);
  await page.getByText('Chronologie du match').scrollIntoViewIfNeeded();
  await page.locator('table', { hasText: 'Vidéo du but' }).screenshot({ path: `${shots}/07-rapport-qr-codes.png` });
  log('rapport complet : 2 liens « Vidéo du but » avec QR code');

  // Un profil en lecture seule ne voit pas le crayon
  const ro = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const p2 = await ro.newPage();
  await p2.goto(`${BASE}/connexion`);
  await p2.fill('input[name=email]', 'comm.test@yfc.test');
  await p2.fill('input[name=password]', PW);
  await p2.click('button[type=submit]');
  await p2.waitForURL('**/tableau-de-bord');
  const resp = await p2.goto(`${BASE}/competition/rencontres/${matchId}/direct?modifier=${goalId}`);
  if (resp.status() < 400 && (await p2.getByLabel('Modifier').count()) > 0) throw new Error('crayon visible sans droit');
  log('sans droit d’écriture : pas de crayon');

  await browser.close();
  if (errors.length) { console.error(errors); process.exit(1); }
  console.log('RECETTE OK');
})().catch((e) => { console.error(e); process.exit(1); });
