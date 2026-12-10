/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Feuille de route » (Playwright) sur la pile Supabase LOCALE.
// Prérequis : application sur http://localhost:3000.
// Usage : node tests/e2e/recette-feuille-de-route.cjs <dossier-captures> [--rapide]
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-feuille-de-route';
const quick = process.argv.includes('--rapide');
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const errors = [];
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const psql = (q) => execSync(`psql "${env.DB_URL}" -Atc "${q}"`, { encoding: 'utf8' }).trim();

(async () => {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test', 'kit.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  for (const f of ['phase2-setup.sql', 'feuille-de-route-setup.sql']) execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/${f}`, { stdio: 'inherit' });
  // Responsable du matériel : lecture seule (pas de roadmaps.write).
  psql("insert into public.user_roles (user_id, club_id, role_id) select u.id, '6f1d6a3e-0000-4000-8000-000000000001', r.id from auth.users u, public.roles r where u.email = 'kit.test@yfc.test' and r.code = 'kit_manager'");
  const matchId = psql("select id from public.matches where matchday = 'Journée 6'");
  log('jeu de recette : J6 YFC – JOC, 05/12/2026 10h00', matchId);

  const browser = await chromium.launch();
  async function login(email, viewport = { width: 1500, height: 1000 }, extra = {}) {
    const ctx = await browser.newContext({ viewport, acceptDownloads: true, deviceScaleFactor: 1, ...extra });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(`${email} PAGEERROR ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource.*404|caret-color/.test(m.text())) errors.push(`${email} CONSOLE ${m.text()}`); });
    page.on('response', (r) => { if (r.status() >= 500) errors.push(`${email} HTTP ${r.status()} ${r.url()}`); });
    await page.goto(`${BASE}/connexion`);
    await page.fill('input[name=email]', email);
    await page.fill('input[name=password]', PW);
    await page.click('button[type=submit]');
    await page.waitForURL('**/tableau-de-bord', { timeout: 60000 });
    return page;
  }
  const comm = await login('comm.test@yfc.test');
  await comm.goto(`${BASE}/competition/rencontres/${matchId}/feuille-de-route`);
  await comm.getByRole('link', { name: 'Feuille de route' }).first().waitFor();
  await comm.screenshot({ path: `${shots}/01-onglet-match.png` });
  log('Avant-match › onglet « Feuille de route » dans le match');
  await comm.getByRole('button', { name: 'Nouvelle feuille de route' }).click();
  await comm.waitForURL(/feuilles-de-route\/[0-9a-f-]{36}$/, { timeout: 60000 });
  await comm.getByText('Informations du match').waitFor();
  const studioUrl = comm.url();
  const roadmapId = studioUrl.split('/').pop();
  const field = (label) => comm.locator('label').filter({ has: comm.locator(':scope > span', { hasText: new RegExp('^' + label) }) }).locator('input, select').first();
  const got = { date: await field('Date du match').inputValue(), heure: await field("Heure du coup d'envoi").inputValue(), stade: await field('Stade').inputValue(), saison: await field('Saison').inputValue(), journee: await field('Journée').inputValue() };
  if (got.date !== '2026-12-05' || got.heure !== '10:00' || got.stade !== 'Stade de Yamoussoukro' || got.saison !== '2026-2027' || got.journee !== 'Journée 6') throw new Error('pré-remplissage incorrect ' + JSON.stringify(got));
  await comm.getByLabel('Nom — Équipe adverse').fill('JOC');
  await comm.waitForTimeout(1800);
  await comm.screenshot({ path: `${shots}/02-formulaire-pre-rempli.png` });
  log('création : formulaire pré-rempli depuis le calendrier', JSON.stringify(got));
  const poster = comm.locator('[data-poster]').first();
  if (!(await poster.getByText('JOC', { exact: true }).count())) throw new Error("l'aperçu ne suit pas la saisie");
  log('aperçu en temps réel : « JOC » sur l\'affiche');

  // Programme
  await comm.getByRole('button', { name: /Programme/ }).first().click();
  const times = await comm.locator('li[aria-label^="Activité"] input[type=time]').evaluateAll((els) => els.map((e) => e.value));
  if (times.join(',') !== '07:30,08:00,09:15,10:00') throw new Error('programme par défaut ' + times);
  await comm.getByRole('button', { name: 'Séance vidéo' }).click();
  const last = comm.locator('li[aria-label^="Activité"]').last();
  await last.locator('input[type=time]').fill('06:45');
  await last.getByLabel('Description').fill('Salle vidéo du centre');
  await comm.getByRole('button', { name: 'Trier par jour et par heure' }).click();
  const sorted = await comm.locator('li[aria-label^="Activité"] input[aria-label="Intitulé"]').evaluateAll((els) => els.map((e) => e.value));
  if (sorted[0] !== 'Séance vidéo') throw new Error('tri ' + sorted);
  // glisser-déposer : la 1re activité après la 2e
  const items = comm.locator('li[aria-label^="Activité"]');
  await items.nth(0).dragTo(items.nth(1));
  const afterDrag = await comm.locator('li[aria-label^="Activité"] input[aria-label="Intitulé"]').evaluateAll((els) => els.map((e) => e.value));
  if (afterDrag[1] !== 'Séance vidéo') throw new Error('glisser-déposer ' + afterDrag);
  await items.nth(1).getByRole('button', { name: 'Dupliquer' }).click();
  if ((await items.count()) !== 6) throw new Error('dupliquer activité');
  await items.nth(2).getByRole('button', { name: 'Supprimer' }).click();
  await items.nth(1).getByRole('button', { name: 'Supprimer' }).click();
  if ((await items.count()) !== 4) throw new Error('supprimer activité');
  const finalLabels = await comm.locator('li[aria-label^="Activité"] input[aria-label="Intitulé"]').evaluateAll((els) => els.map((e) => e.value));
  if (finalLabels.join('|') !== "Départ du club|Arrivée au stade|Début de l'échauffement|Coup d'envoi") throw new Error('programme final ' + finalLabels);
  await comm.screenshot({ path: `${shots}/03-programme.png` });
  log('programme : ajout depuis la bibliothèque, tri, glisser-déposer, dupliquer, supprimer');

  // Médias
  await comm.getByRole('button', { name: /Médias/ }).first().click();
  const [chooser] = await Promise.all([comm.waitForEvent('filechooser'), comm.getByRole('button', { name: 'Importer' }).first().click()]);
  await chooser.setFiles('tests/e2e/fixtures/photo-equipe-test.jpg');
  await poster.locator('img[alt^="Photo"]').first().waitFor({ timeout: 30000 });
  await comm.locator('label', { hasText: 'Zoom' }).locator('input[type=range]').first().fill('120');
  await comm.locator('label', { hasText: 'Luminosité' }).locator('input[type=range]').first().fill('108');
  await comm.waitForTimeout(800);
  await comm.screenshot({ path: `${shots}/04-medias-design.png` });
  if (psql(`select count(*) from public.roadmap_media`) !== '1') throw new Error('photo non enregistrée en médiathèque');
  log('photo importée (stockage privé + médiathèque), zoom et luminosité réglés');

  // Sauvegarde automatique
  let saved = '';
  for (let i = 0; i < 20 && saved !== 'JOC|1.2|4'; i++) { await comm.waitForTimeout(700); saved = psql(`select info->>'awayName' || '|' || (design->'photo'->>'zoom') || '|' || (select count(*) from public.match_roadmap_items where roadmap_id = '${roadmapId}') from public.match_roadmaps where id = '${roadmapId}'`); }
  if (saved !== 'JOC|1.2|4') throw new Error('sauvegarde automatique ' + saved);
  log('sauvegarde automatique : infos, design et programme en base', saved);

  // Générer l'affiche → éditeur
  await comm.getByRole('button', { name: /Générer l.affiche/ }).click();
  await comm.locator('[data-hit=title]').waitFor();
  await comm.screenshot({ path: `${shots}/05-editeur.png` });
  log('« Générer l\'affiche » : éditeur graphique');
  const hit = comm.locator('[data-hit=season]');
  const b0 = await hit.boundingBox();
  await comm.mouse.move(b0.x + b0.width / 2, b0.y + b0.height / 2);
  await comm.mouse.down();
  await comm.mouse.move(b0.x + b0.width / 2 - 40, b0.y + b0.height / 2 + 30, { steps: 6 });
  await comm.mouse.up();
  const b1 = await hit.boundingBox();
  if (Math.abs(b1.x - b0.x) < 20) throw new Error('déplacement');
  log('déplacement d\'un élément à la souris');
  await comm.getByRole('button', { name: 'Annuler' }).click();
  const b2 = await hit.boundingBox();
  if (Math.abs(b2.x - b0.x) > 2) throw new Error('annuler');
  await comm.getByRole('button', { name: 'Rétablir' }).click();
  if (Math.abs((await hit.boundingBox()).x - b1.x) > 2) throw new Error('rétablir');
  await comm.getByRole('button', { name: 'Annuler' }).click();
  log('annuler / rétablir');
  await comm.locator('[data-hit=title]').dblclick();
  const ta = comm.getByLabel('Modifier le texte');
  await ta.fill('Feuille de route J6');
  await ta.press('Enter');
  if (!(await poster.getByText('Feuille de route J6').count())) throw new Error('édition directe');
  log('modification directe du texte sur l\'affiche (titre lié aux informations)');
  await comm.locator('[data-hit=slogan]').click();
  await comm.getByRole('tab', { name: /Propriétés/ }).click();
  await comm.getByLabel('Police').selectOption('oswald');
  await comm.locator('aside label', { hasText: 'Taille maximale' }).locator('input').fill('60');
  await comm.locator('aside input[type=color]').first().fill('#ff8500');
  await comm.getByRole('button', { name: 'Verrouiller' }).first().click();
  if (!(await comm.getByText('Verrouillé').count())) throw new Error('verrouillage');
  log('police, taille, couleur, verrouillage');
  await comm.getByRole('button', { name: 'Texte', exact: true }).click();
  await comm.getByRole('tab', { name: /Calques/ }).click();
  await comm.getByRole('button', { name: 'Masquer Texture' }).click();
  await comm.getByRole('button', { name: 'Afficher Texture' }).click();
  await comm.getByRole('button', { name: /^Monter Texte ajouté/ }).isDisabled();
  await comm.getByRole('button', { name: 'Descendre Texte ajouté' }).click();
  await comm.screenshot({ path: `${shots}/06-calques.png` });
  log('calques : ajout d\'un texte, ordre, masquer/afficher');
  await comm.getByRole('tab', { name: /Propriétés/ }).click();
  await comm.locator('aside').getByRole('button', { name: 'Centrer horizontalement' }).click();
  await comm.locator('aside').getByRole('button', { name: "Supprimer l'élément" }).click();
  log('alignement automatique et suppression de l\'élément ajouté');

  // Exports
  await comm.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  const dl = async (name, file) => {
    const [d] = await Promise.all([comm.waitForEvent('download', { timeout: 90000 }), comm.getByRole('button', { name }).first().click()]);
    await d.saveAs(`${shots}/${file}`);
    return fs.readFileSync(`${shots}/${file}`);
  };
  const png = await dl('Télécharger PNG HD', '07-export.png');
  if (png.readUInt32BE(16) !== 2160 || png.readUInt32BE(20) !== 2700) throw new Error(`PNG ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  const jpg = await dl('Télécharger JPEG HD', '08-export.jpg');
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('JPEG');
  const pdf = await dl('Exporter en PDF', '09-export.pdf');
  if (!pdf.slice(0, 5).toString().startsWith('%PDF')) throw new Error('PDF');
  await dl('Partager', '10-partage.jpg');
  await comm.getByRole('button', { name: 'Imprimer' }).first().click();
  await comm.waitForFunction(() => window.__printed === 1, null, { timeout: 60000 });
  log('exports : PNG HD 2160×2700, JPEG HD, PDF, partage (téléchargement), impression');

  // Modèles × formats : vérification de mise en page (aucun texte coupé, rien hors cadre)
  const check = () => comm.evaluate(() => {
    const p = document.querySelector('[data-poster]');
    const pr = { w: p.offsetWidth, h: p.offsetHeight };
    const bad = [];
    for (const el of p.querySelectorAll('[data-el]')) {
      const id = el.getAttribute('data-el');
      const x = parseFloat(el.style.left), y = parseFloat(el.style.top), w = parseFloat(el.style.width), h = parseFloat(el.style.height);
      if (!/^(deco|bg|photo-frame|photo-coin|match-band|title-band|title-accent|program-tab)/.test(id) && (x < -1 || y < -1 || x + w > pr.w + 1 || y + h > pr.h + 1)) bad.push(`${id} hors cadre`);
      const t = el.querySelector(':scope > div > div');
      if (t && t.scrollWidth > t.parentElement.clientWidth + 2) bad.push(`${id} déborde (${t.scrollWidth}>${t.parentElement.clientWidth})`);
      if (t && t.scrollHeight > t.parentElement.clientHeight + 2) bad.push(`${id} déborde en hauteur`);
    }
    const rows = [...p.querySelectorAll('[data-el=timeline] > div > div > div[style*="position: absolute"]')];
    return { bad, rows: rows.length };
  });
  const tplSel = comm.getByLabel('Changer de modèle');
  const fmtSel = comm.getByLabel('Format').first();
  for (const tpl of ['elite', 'institutional', 'performance', 'women']) {
    for (const fm of ['portrait', 'carre', 'story', 'paysage', 'a4_portrait', 'a4_paysage']) {
      await tplSel.selectOption(tpl);
      await fmtSel.selectOption(fm);
      await comm.waitForTimeout(350);
      const r = await check();
      if (r.bad.length) throw new Error(`${tpl}/${fm} : ${r.bad.join(', ')}`);
      if (fm === 'portrait' || tpl === 'elite') {
        const [d] = await Promise.all([comm.waitForEvent('download', { timeout: 90000 }), comm.getByRole('button', { name: 'Télécharger JPEG HD' }).first().click()]);
        await d.saveAs(`${shots}/11-${tpl}-${fm}.jpg`);
      }
    }
  }
  log('4 modèles × 6 formats : mise en page vérifiée (aucun débordement), exports JPEG');
  if (psql(`select info->>'awayName' from public.match_roadmaps where id = '${roadmapId}'`) !== 'JOC') throw new Error('données perdues au changement de modèle');
  log('changement de modèle et de format sans perte des informations');

  // Programme long (17 activités)
  await tplSel.selectOption('elite');
  await fmtSel.selectOption('portrait');
  await comm.getByRole('button', { name: 'Modifier les informations' }).click();
  await comm.getByRole('button', { name: /Programme/ }).first().click();
  for (const label of ['Réveil', 'Petit-déjeuner', 'Réunion technique', 'Séance vidéo', 'Collation', 'Rassemblement', "Causerie d'avant-match", 'Passage aux vestiaires', 'Retour aux vestiaires', 'Entrée sur le terrain', 'Fin du match', 'Retour au club', 'Repas']) {
    await comm.getByRole('button', { name: label, exact: true }).click();
  }
  await comm.getByRole('button', { name: 'Trier par jour et par heure' }).click();
  await comm.getByRole('button', { name: /Générer l.affiche/ }).click();
  for (const fm of ['portrait', 'paysage', 'story', 'carre']) {
    await fmtSel.selectOption(fm);
    await comm.waitForTimeout(400);
    const r = await check();
    if (r.bad.length) throw new Error(`programme long ${fm} : ${r.bad.join(', ')}`);
    const overlap = await comm.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-poster] [data-el=timeline] > div > div > div')].filter((d) => d.style.position === 'absolute' && d.style.top);
      const rects = rows.map((d) => d.getBoundingClientRect());
      for (let i = 1; i < rects.length; i++) if (rects[i].left === rects[i - 1].left && rects[i].top < rects[i - 1].bottom - 1) return true;
      return false;
    });
    if (overlap) throw new Error('chevauchement programme long ' + fm);
    const [d] = await Promise.all([comm.waitForEvent('download', { timeout: 90000 }), comm.getByRole('button', { name: 'Télécharger JPEG HD' }).first().click()]);
    await d.saveAs(`${shots}/12-programme-long-${fm}.jpg`);
  }
  log('programme long (17 activités) : aucun chevauchement, deux colonnes si nécessaire');
  await comm.getByRole('button', { name: 'Modifier les informations' }).click();
  await comm.getByRole('button', { name: /Programme/ }).first().click();
  while ((await comm.locator('li[aria-label^="Activité"]').count()) > 4) await comm.locator('li[aria-label^="Activité"]').first().getByRole('button', { name: 'Supprimer' }).click();
  await fmtSel.selectOption('portrait').catch(() => {});

  // Enregistrer, valider, bibliothèque, dupliquer
  await comm.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await comm.getByText('Feuille de route enregistrée.').waitFor({ timeout: 30000 });
  if (!psql(`select left(thumbnail, 23) from public.match_roadmaps where id = '${roadmapId}'`).startsWith('data:image/jpeg')) throw new Error('miniature');
  await comm.getByRole('button', { name: 'Valider' }).click();
  await comm.getByText('Feuille de route validée.').waitFor({ timeout: 30000 });
  log('enregistrer (miniature) et valider');
  await comm.reload();
  await comm.getByText('Informations du match').waitFor();
  if ((await comm.getByLabel('Nom — Équipe adverse').inputValue()) !== 'JOC') throw new Error('persistance');
  log('rechargement : tout est conservé');
  await comm.goto(`${BASE}/competition/feuilles-de-route`);
  await comm.getByRole('img', { name: /Miniature/ }).first().waitFor();
  await comm.screenshot({ path: `${shots}/13-bibliotheque.png` });
  await comm.getByRole('button', { name: 'Dupliquer' }).first().click();
  await comm.waitForURL((u) => /feuilles-de-route\/[0-9a-f-]{36}$/.test(u.toString()) && !u.toString().endsWith(roadmapId), { timeout: 60000 });
  if (psql(`select count(*) from public.match_roadmaps where match_id = '${matchId}'`) !== '2') throw new Error('duplication');
  log('bibliothèque (miniature, statut, auteur, dates) et duplication');

  // Lecture seule
  const kit = await login('kit.test@yfc.test');
  await kit.goto(`${BASE}/competition/feuilles-de-route/${roadmapId}`);
  await kit.getByText('Lecture seule').waitFor();
  if (await kit.getByRole('button', { name: 'Valider' }).count()) throw new Error('droits : lecture seule');
  if (!(await kit.getByLabel('Nom — Équipe adverse').isDisabled())) throw new Error('champ modifiable en lecture seule');
  await kit.goto(`${BASE}/competition/feuilles-de-route`);
  if (await kit.getByRole('button', { name: 'Nouvelle feuille de route' }).count()) throw new Error('création autorisée en lecture seule');
  const kitId = psql("select id from auth.users where email = 'kit.test@yfc.test'");
  const forbidden = psql(`select set_config('request.jwt.claims', json_build_object('sub', '${kitId}', 'role', 'authenticated')::text, true); set local role authenticated; update public.match_roadmaps set title = 'pirate' where id = '${roadmapId}' returning id;`);
  if (forbidden.includes(roadmapId)) throw new Error('RLS : modification sans droit');
  log('droits : responsable matériel en lecture seule (écran et base)');

  // Téléphone
  const mob = await login('comm.test@yfc.test', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await mob.goto(`${BASE}/competition/feuilles-de-route/${roadmapId}`);
  await mob.getByText('Informations du match').waitFor();
  await mob.screenshot({ path: `${shots}/14-mobile-formulaire.png` });
  await mob.getByRole('button', { name: /Aperçu/ }).first().click();
  await mob.waitForTimeout(800);
  await mob.screenshot({ path: `${shots}/15-mobile-apercu.png`, fullPage: true });
  await mob.getByRole('button', { name: /Générer l.affiche/ }).click();
  await mob.locator('[data-hit=title]').waitFor();
  await mob.screenshot({ path: `${shots}/16-mobile-editeur.png` });
  log('téléphone : formulaire, aperçu et éditeur');

  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('Recette OK, aucune erreur.');
})().catch((e) => { console.error(e); console.error(errors.join('\n')); process.exit(1); });
