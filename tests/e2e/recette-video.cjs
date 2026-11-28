/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Phase 4 · Livraison 2 » (Playwright) sur la pile Supabase LOCALE : vidéothèque.
// YouTube n'est pas joignable depuis l'environnement de test : les temps se saisissent à la main.
// Usage : node tests/e2e/recette-video.cjs <dossier-captures>
const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const BASE = 'http://localhost:3000';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const shots = process.argv[2] || '/tmp/recette-video';
fs.mkdirSync(shots, { recursive: true });
const PW = 'Recette-Phase2-2026';
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const errors = [];
const sql = (q) => execSync(`psql ${DB} -Atqc "${q}"`).toString().trim();

async function login(browser, email, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${email} PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|youtube|ytimg|ERR_/.test(m.text())) errors.push(`${email} CONSOLE ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${email} HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

(async () => {
  sql("delete from public.videos where title ilike '%recette%'");
  const [oppId, oppName] = sql("select id || '|' || name from public.opponents order by created_at limit 1").split('|');
  const browser = await chromium.launch();
  const coach = await login(browser, 'coach.test@yfc.test');
  log('connexion entraîneur principal');

  // 1. Ajout d'une vidéo adverse par lien YouTube
  await coach.goto(`${BASE}/video`);
  await coach.getByRole('button', { name: 'Ajouter une vidéo' }).click();
  await coach.locator('#v-url').fill('https://youtu.be/dQw4w9WgXcQ?t=1m30s');
  await coach.locator('#v-kind').selectOption('adversaire');
  await coach.locator('#v-title').fill('Analyse adverse recette');
  await coach.locator('#v-opp').selectOption(oppId);
  await coach.locator('#v-duration').fill('1:35:00');
  await shot(coach, '01-ajout-video');
  await coach.getByRole('button', { name: 'Ajouter à la vidéothèque' }).click();
  await coach.waitForURL(/\/video\/[0-9a-f-]{36}$/);
  const videoId = coach.url().split('/').pop();
  must(sql(`select external_id || '|' || duration_s from public.videos where id = '${videoId}'`) === 'dQw4w9WgXcQ|5700', 'identifiant ou durée mal enregistrés');
  log('vidéo ajoutée par lien (identifiant extrait, durée 1:35:00)');

  // 2. Doublon refusé
  await coach.goto(`${BASE}/video`);
  await coach.getByRole('button', { name: 'Ajouter une vidéo' }).click();
  await coach.locator('#v-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await coach.locator('#v-title').fill('Doublon recette');
  await coach.getByRole('button', { name: 'Ajouter à la vidéothèque' }).click();
  await coach.getByText('Cette vidéo est déjà dans la vidéothèque.').waitFor();
  log('doublon refusé avec message clair');

  // 3. Séquence individuelle, temps saisis à la main
  await coach.goto(`${BASE}/video/${videoId}`);
  const form = coach.getByRole('region', { name: 'Nouvelle séquence' });
  await form.locator('#c-start').fill('12:30');
  await form.locator('#c-end').fill('12:55');
  await form.getByText(/Durée 0?:?25|Durée 25/).first().waitFor();
  await form.locator('#c-title').fill('Pressing haut recette');
  await form.locator('#c-scope').selectOption('individuel');
  const chips = form.getByRole('group', { name: 'Joueuses concernées' }).getByRole('button');
  await chips.nth(0).click();
  await chips.nth(1).click();
  await form.getByRole('group', { name: 'Qualification' }).getByRole('button', { name: /corriger/i }).click();
  await form.locator('#c-fact').fill('Deux joueuses sortent ensemble, l\'axe reste ouvert.');
  await form.locator('#c-interp').fill('Coordination du pressing à retravailler.');
  await form.getByRole('button', { name: 'Créer la séquence' }).click();
  await coach.getByText('Séquence « Pressing haut recette » créée.').waitFor();
  const clip = sql("select c.id || '|' || c.start_s || '|' || c.end_s || '|' || count(cp.*) from public.video_clips c left join public.clip_players cp on cp.clip_id = c.id where c.title = 'Pressing haut recette' group by c.id");
  const [clipId, st, en, np] = clip.split('|');
  must(st === '750.0' && en === '775.0' && np === '2', `séquence mal enregistrée : ${clip}`);
  log('séquence individuelle 12:30 → 12:55 créée, 2 joueuses liées, fait / interprétation séparés');

  // 4. Séquence collective
  await form.locator('#c-start').fill('40:00');
  await form.locator('#c-end').fill('40:30');
  await form.locator('#c-title').fill('Bloc bas recette');
  await form.locator('#c-scope').selectOption('collectif');
  await form.getByRole('group', { name: 'Qualification' }).getByRole('button', { name: /positive/i }).click();
  await form.getByRole('button', { name: 'Créer la séquence' }).click();
  await coach.getByText('Séquence « Bloc bas recette » créée.').waitFor();
  await coach.getByRole('region', { name: 'Séquences' }).getByText('Bloc bas recette').waitFor();
  must(await coach.getByRole('region', { name: 'Séquences' }).getByText('Pressing haut recette').count() === 1, 'liste des séquences incomplète');
  await shot(coach, '02-poste-video');
  log('séquence collective créée ; frise et liste à jour');

  // 5. Séquence dépassant la durée refusée par la base
  await form.locator('#c-start').fill('1:40:00');
  await form.locator('#c-end').fill('1:40:20');
  await form.locator('#c-title').fill('Hors durée recette');
  await form.getByRole('button', { name: 'Créer la séquence' }).click();
  await coach.getByText('La séquence dépasse la durée de la vidéo.').waitFor();
  log('séquence au-delà de la durée de la vidéo refusée');

  // 6. Requalification d'une séquence
  await coach.getByLabel('Qualification de Bloc bas recette').selectOption('reference');
  await coach.waitForTimeout(1500);
  must(sql("select qualification from public.video_clips where title = 'Bloc bas recette'") === 'reference', 'requalification non enregistrée');
  log('séquence requalifiée en « référence »');

  // 7. Bibliothèque des séquences filtrée par joueuse
  const pid = sql(`select player_id from public.clip_players where clip_id = '${clipId}' limit 1`);
  await coach.goto(`${BASE}/video/sequences?portee=individuel&joueuse=${pid}`);
  await coach.getByRole('button', { name: 'Filtrer' }).waitFor();
  must(await coach.getByText('Pressing haut recette').count() >= 1, 'séquence absente du filtre joueuse');
  must(await coach.getByText('Bloc bas recette').count() === 0, 'séquence collective visible dans le filtre individuel');
  await shot(coach, '03-sequences-joueuse');
  await coach.goto(`${BASE}/video/sequences?portee=collectif`);
  must(await coach.getByText('Bloc bas recette').count() >= 1, 'séquence collective absente');
  log('bibliothèque de séquences : filtres portée et joueuse corrects');

  // 8. Fiche adversaire : section vidéos
  await coach.goto(`${BASE}/tactique/adversaires/${oppId}`);
  const sec = coach.getByRole('region', { name: "Vidéos de l'adversaire" });
  await sec.getByText('Analyse adverse recette').waitFor();
  await shot(coach, '04-fiche-adversaire');
  log(`fiche adversaire ${oppName} : vidéo listée`);

  // 9. Onglet « Analyse adverse »
  await coach.goto(`${BASE}/video?type=adversaire`);
  await coach.getByText('Analyse adverse recette').first().waitFor();
  await shot(coach, '05-videotheque');
  log('vidéothèque filtrée par type');

  // 10. Mobile 390 px
  const mob = await login(browser, 'coach.test@yfc.test', { width: 390, height: 844 });
  await mob.goto(`${BASE}/video/${videoId}`);
  await mob.getByRole('region', { name: 'Nouvelle séquence' }).waitFor();
  const over = await mob.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  must(over <= 1, `débordement horizontal mobile : ${over}px`);
  await shot(mob, '06-mobile');
  log('poste vidéo sur mobile sans débordement');

  // 11. Droits : la communication n'a pas accès
  const comm = await login(browser, 'comm.test@yfc.test');
  await comm.goto(`${BASE}/video/${videoId}`);
  const body = await comm.locator('body').innerText();
  must(!/Pressing haut recette/.test(body), 'la communication voit les séquences');
  await comm.goto(`${BASE}/tableau-de-bord`);
  must(await comm.getByRole('link', { name: 'Vidéothèque' }).count() === 0, 'menu vidéothèque visible pour la communication');
  log('communication : aucun accès à la vidéothèque');

  // 12. Retrait de la vidéo avec ses séquences
  await coach.goto(`${BASE}/video/${videoId}`);
  await coach.getByRole('button', { name: 'Retirer la vidéo de la vidéothèque' }).click();
  await coach.getByRole('button', { name: 'Retirer avec ses séquences' }).click();
  await coach.waitForURL(`${BASE}/video`);
  must(sql(`select count(*) from public.video_clips where video_id = '${videoId}'`) === '0', 'séquences orphelines');
  log('vidéo retirée avec ses séquences');

  await browser.close();
  if (errors.length) { console.log('ERREURS :\n' + errors.join('\n')); process.exit(1); }
  console.log(`\nRecette vidéothèque : ${n} étapes OK`);
})().catch((e) => { console.error('✘', e.message); console.log(errors.join('\n')); process.exit(1); });
