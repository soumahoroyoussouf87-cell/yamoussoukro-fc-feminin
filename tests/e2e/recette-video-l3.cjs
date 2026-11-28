/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Phase 4 · Livraison 3 » (Playwright) sur la pile Supabase LOCALE : codification, playlists, annotations, comparaison.
// YouTube n'est pas joignable depuis l'environnement de test : les temps se saisissent à la main.
// Usage : node tests/e2e/recette-video-l3.cjs <dossier-captures>
const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const BASE = 'http://localhost:3000';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const shots = process.argv[2] || '/tmp/recette-video-l3';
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
  sql("delete from public.video_playlists where title ilike '%recette%'");
  sql("delete from public.video_code_buttons");
  const browser = await chromium.launch();
  const coach = await login(browser, 'coach.test@yfc.test');
  log('connexion entraîneur principal');

  // 1. Boutons de codification
  await coach.goto(`${BASE}/video/codification`);
  await coach.getByRole('button', { name: 'Installer le jeu de départ' }).click();
  await coach.getByRole('list', { name: 'Boutons de codification' }).getByText('Récupération haute').waitFor();
  must(sql('select count(*) from public.video_code_buttons') === '9', 'jeu de départ incomplet');
  const nb = coach.getByRole('region', { name: 'Nouveau bouton' });
  await nb.locator('#b-label').fill('Centre réussi');
  await nb.locator('#b-key').fill('p');
  await nb.getByRole('button', { name: 'Ajouter le bouton' }).click();
  await coach.getByText('Ce nom ou cette touche est déjà utilisé par un autre bouton.').waitFor();
  await nb.locator('#b-key').fill('k');
  await nb.locator('#b-qual').selectOption('positive');
  await nb.getByRole('button', { name: 'Ajouter le bouton' }).click();
  await coach.getByText('Bouton « Centre réussi » ajouté.').waitFor();
  await shot(coach, '01-codification');
  log('jeu de départ installé (9 boutons) ; bouton personnel ajouté ; touche en double refusée');

  // 2. Vidéo de travail
  await coach.goto(`${BASE}/video`);
  await coach.getByRole('button', { name: 'Ajouter une vidéo' }).click();
  await coach.locator('#v-url').fill('https://youtu.be/dQw4w9WgXcQ');
  await coach.locator('#v-title').fill('Match codage recette');
  await coach.locator('#v-duration').fill('1:30:00');
  await coach.getByRole('button', { name: 'Ajouter à la vidéothèque' }).click();
  await coach.waitForURL(/\/video\/[0-9a-f-]{36}$/);
  const videoId = coach.url().split('/').pop();
  log('vidéo ajoutée');

  // 3. Codification en un clic, puis à la touche
  const panel = coach.getByRole('region', { name: 'Codification' });
  await panel.locator('#code-time').fill('12:30');
  const pid = await panel.locator('#code-player option').nth(1).getAttribute('value');
  await panel.locator('#code-player').selectOption(pid);
  await panel.getByRole('button', { name: /^Coder Perte de balle/ }).click();
  await panel.getByText('Perte de balle codé à 12:30 (12:25 → 12:40).').waitFor();
  await panel.locator('#code-player').selectOption('');
  await panel.locator('#code-time').fill('20:00');
  await coach.locator('h1').click();
  await coach.keyboard.press('r');
  await panel.getByText(/Récupération haute codé à 20:00/).waitFor();
  await coach.getByRole('region', { name: 'Séquences' }).getByText('Récupération haute').waitFor();
  const rows = sql(`select c.title || '|' || c.scope || '|' || c.start_s || '|' || c.end_s || '|' || (select count(*) from clip_players cp where cp.clip_id = c.id) from video_clips c where c.video_id = '${videoId}' order by c.start_s`).split('\n');
  must(rows[0] === 'Perte de balle|individuel|745.0|760.0|1' && rows[1] === 'Récupération haute|collectif|1195.0|1210.0|0', `séquences codées incorrectes : ${rows}`);
  await shot(coach, '02-codification-poste');
  log('codage au clic (joueuse liée, 12:25 → 12:40) et à la touche R (collectif)');

  // 4. Playlist créée depuis une séquence
  const clipA = sql(`select id from video_clips where video_id = '${videoId}' and title = 'Perte de balle'`);
  const clipB = sql(`select id from video_clips where video_id = '${videoId}' and title = 'Récupération haute'`);
  await coach.getByRole('region', { name: 'Séquences' }).getByRole('listitem').filter({ hasText: 'Perte de balle' }).getByLabel('Ajouter à une playlist').selectOption('__new');
  await coach.waitForURL(/\/video\/playlists\?nouvelle=1/);
  await coach.locator('#pl-title').fill('Séance vidéo recette');
  await coach.getByRole('button', { name: 'Créer la playlist' }).click();
  await coach.waitForURL(/\/video\/playlists\/[0-9a-f-]{36}$/);
  const plId = coach.url().split('/').pop();
  await coach.getByRole('region', { name: 'Ordre de passage' }).getByText('Perte de balle').waitFor();
  await coach.goto(`${BASE}/video/${videoId}`);
  await coach.getByRole('region', { name: 'Séquences' }).getByRole('listitem').filter({ hasText: 'Récupération haute' }).getByLabel('Ajouter à une playlist').selectOption(plId);
  await coach.getByText('Ajoutée à « Séance vidéo recette ».').waitFor();
  log('playlist créée depuis une séquence, seconde séquence ajoutée');

  // 5. Ordre de passage et message
  await coach.goto(`${BASE}/video/playlists/${plId}`);
  await coach.getByRole('button', { name: 'Monter Récupération haute' }).click();
  await coach.waitForTimeout(1200);
  must(sql(`select string_agg(c.title, ',' order by i.sort_order) from playlist_items i join video_clips c on c.id = i.clip_id where i.playlist_id = '${plId}'`) === 'Récupération haute,Perte de balle', 'ordre non modifié');
  await coach.getByLabel('Message pour Perte de balle').fill('Regarde ta distance avec la 6');
  await coach.locator('h1').click();
  await coach.waitForTimeout(1200);
  must(sql(`select note from playlist_items where playlist_id = '${plId}' and clip_id = '${clipA}'`) === 'Regarde ta distance avec la 6', 'message non enregistré');
  await coach.reload();
  await coach.getByRole('button', { name: 'Séquence suivante' }).click();
  await coach.getByRole('region', { name: 'Séquence en cours' }).getByText('Regarde ta distance avec la 6').waitFor();
  await shot(coach, '03-playlist');
  log('ordre de passage modifié, message par séquence affiché à la lecture');

  // 6. Annotation dessinée
  await coach.goto(`${BASE}/video/sequences/${clipA}`);
  await coach.getByRole('button', { name: 'Annoter cette image' }).click();
  await coach.locator('#an-at').fill('12:32');
  await coach.locator('#an-caption').fill('Fermer l\'axe');
  const zone = coach.getByLabel('Zone de dessin');
  const bx = await zone.boundingBox();
  await coach.mouse.move(bx.x + bx.width * 0.2, bx.y + bx.height * 0.7);
  await coach.mouse.down();
  await coach.mouse.move(bx.x + bx.width * 0.4, bx.y + bx.height * 0.5, { steps: 5 });
  await coach.mouse.move(bx.x + bx.width * 0.6, bx.y + bx.height * 0.3, { steps: 5 });
  await coach.mouse.up();
  await coach.getByText('1 forme').waitFor();
  await coach.getByRole('button', { name: 'Rouge' }).click();
  await coach.getByRole('button', { name: 'Cercle', exact: true }).click();
  await coach.mouse.move(bx.x + bx.width * 0.7, bx.y + bx.height * 0.4);
  await coach.mouse.down();
  await coach.mouse.move(bx.x + bx.width * 0.78, bx.y + bx.height * 0.52, { steps: 4 });
  await coach.mouse.up();
  await coach.getByText('2 formes').waitFor();
  await shot(coach, '04-annotation-dessin');
  await coach.getByRole('button', { name: 'Enregistrer l\'annotation' }).click();
  await coach.getByText('Annotation enregistrée à 12:32.').waitFor();
  must(sql(`select jsonb_array_length(drawing) || '|' || at_s from clip_annotations where clip_id = '${clipA}'`) === '2|752.0', 'annotation mal enregistrée');
  await coach.getByRole('button', { name: 'Voir l\'annotation de 12:32' }).click();
  await coach.getByText('Fermer l\'axe').last().waitFor();
  await shot(coach, '05-annotation-vue');
  await coach.getByRole('button', { name: 'Annoter cette image' }).click();
  await coach.locator('#an-at').fill('15:00');
  await coach.locator('#an-caption').fill('Hors séquence');
  await coach.getByRole('button', { name: 'Enregistrer l\'annotation' }).click();
  await coach.getByText('L\'annotation doit se situer dans la séquence.').waitFor();
  log('annotation dessinée (flèche + cercle) et texte enregistrés ; annotation hors séquence refusée');

  // 7. Comparaison
  await coach.goto(`${BASE}/video/comparaison?a=${clipA}`);
  await coach.getByLabel('Choisir la séquence de droite').selectOption(clipB);
  await coach.waitForURL(new RegExp(`b=${clipB}`));
  await coach.getByRole('region', { name: 'Séquence de droite' }).locator('p', { hasText: 'Récupération haute' }).first().waitFor();
  must(await coach.getByRole('button', { name: 'Lancer les deux' }).isEnabled(), 'lancement simultané indisponible');
  await shot(coach, '06-comparaison');
  log('comparaison de deux séquences côte à côte');

  // 8. Bibliothèque tactique
  await coach.goto(`${BASE}/video/${videoId}`);
  await coach.getByLabel('Qualification de Récupération haute').selectOption('reference');
  await coach.waitForTimeout(1200);
  await coach.goto(`${BASE}/video/bibliotheque`);
  await coach.getByRole('region', { name: 'Transition offensive' }).getByText('Récupération haute').first().waitFor();
  must(await coach.getByText('Perte de balle').count() === 0, 'séquence « à corriger » dans la bibliothèque');
  await shot(coach, '07-bibliotheque');
  log('bibliothèque tactique : séquences de référence rangées par moment');

  // 9. Mobile 390 px
  const mob = await login(browser, 'coach.test@yfc.test', { width: 390, height: 844 });
  for (const path of [`/video/playlists/${plId}`, `/video/sequences/${clipA}`, `/video/${videoId}`, '/video/codification']) {
    await mob.goto(`${BASE}${path}`);
    await mob.locator('h1').waitFor();
    const over = await mob.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    must(over <= 1, `débordement horizontal mobile sur ${path} : ${over}px`);
  }
  await mob.goto(`${BASE}/video/playlists/${plId}`);
  await shot(mob, '08-mobile-playlist');
  log('playlist, séquence, poste vidéo et codification sans débordement sur mobile');

  // 10. Droits
  const comm = await login(browser, 'comm.test@yfc.test');
  for (const name of ['Playlists', 'Codification', 'Comparaison vidéo', 'Bibliothèque tactique', 'Séances vidéo']) {
    must(await comm.getByRole('link', { name }).count() === 0, `menu « ${name} » visible pour la communication`);
  }
  await comm.goto(`${BASE}/video/playlists/${plId}`);
  must(!/Séance vidéo recette/.test(await comm.locator('body').innerText()), 'la communication voit la playlist');
  log('communication : aucun accès');

  // 11. Nettoyage : suppression de la playlist puis de la vidéo
  await coach.goto(`${BASE}/video/playlists/${plId}`);
  await coach.getByRole('button', { name: 'Supprimer la playlist' }).click();
  await coach.getByRole('button', { name: 'Supprimer (les séquences restent)' }).click();
  await coach.waitForURL(`${BASE}/video/playlists`);
  must(sql(`select count(*) from video_clips where video_id = '${videoId}'`) === '2', 'séquences supprimées avec la playlist');
  sql(`delete from public.videos where id = '${videoId}'`);
  log('playlist supprimée, séquences conservées');

  await browser.close();
  if (errors.length) { console.log('ERREURS :\n' + errors.join('\n')); process.exit(1); }
  console.log(`\nRecette livraison 3 : ${n} étapes OK`);
})().catch((e) => { console.error('✘', e.message); console.log(errors.join('\n')); process.exit(1); });
