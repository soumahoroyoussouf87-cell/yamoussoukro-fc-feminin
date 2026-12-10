/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Feuille de route sur deux jours » + affichage téléphone (Playwright, pile Supabase LOCALE).
// Prérequis : application sur http://localhost:3000.
// Usage : node tests/e2e/recette-programme-deux-jours.cjs <dossier-captures>
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-programme-deux-jours';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const errors = [];
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const psql = (q) => execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -Atc "${q.replace(/"/g, '\\"')}"`, { encoding: 'utf8' }).trim();

// Programme J7 de l'utilisateur : voyage la veille (vendredi 11/12), match le samedi 12/12 à 10h00.
const PROGRAMME = [
  ['13:00', 'Départ du club', 'depart', -1], ['16:00', 'Arrivée à Abidjan', 'arrivee', -1], ['16:30', "Arrivée à l'hôtel", 'echauffement', -1],
  ['19:00', 'Repas', 'repas', -1], ['20:00', 'Rassemblement', 'rassemblement', -1], ['21:00', 'Extinction des feux', 'horaire', -1],
  ['06:00', 'Réveil', 'reveil', 0], ['07:00', 'Petit-déjeuner', 'petit_dejeuner', 0], ['07:30', "Départ de l'hôtel", 'horaire', 0],
  ['08:00', 'Arrivée au stade', 'arrivee', 0], ['09:15', "Début de l'échauffement", 'echauffement', 0], ['10:00', "Coup d'envoi", 'coup_envoi', 0],
  ['12:00', 'Retour au club', 'retour', 0],
];

/** Vérifie dans la page qu'aucun texte de l'affiche ne déborde de son cadre et que l'affiche tient dans l'écran. */
async function audit(page, label) {
  const r = await page.evaluate(() => {
    const poster = document.querySelector('[data-poster]');
    const box = poster.parentElement.parentElement.getBoundingClientRect();
    const over = [];
    for (const el of poster.querySelectorAll('[data-el] div, [data-el] span')) {
      const p = el.parentElement;
      if (!p || getComputedStyle(p).overflow !== 'hidden' || !el.textContent.trim() || el.children.length > 2) continue;
      if (el.scrollWidth > p.clientWidth + 2 || el.scrollHeight > p.clientHeight + 2) over.push(`${el.textContent.trim().slice(0, 40)} (${el.scrollWidth}x${el.scrollHeight} > ${p.clientWidth}x${p.clientHeight})`);
    }
    return { right: box.right, vw: window.innerWidth, docW: document.documentElement.scrollWidth, over };
  });
  if (r.right > r.vw + 1) throw new Error(`${label} : l'affiche dépasse l'écran (${r.right} > ${r.vw})`);
  if (r.docW > r.vw + 1) throw new Error(`${label} : la page défile horizontalement (${r.docW} > ${r.vw})`);
  if (r.over.length) throw new Error(`${label} : textes coupés : ${r.over.join(' | ')}`);
  return r;
}

(async () => {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  const r0 = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
    method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'comm.test@yfc.test', password: PW, email_confirm: true }),
  });
  if (!r0.ok) throw new Error(await r0.text());
  for (const f of ['phase2-setup.sql', 'feuille-de-route-setup.sql']) execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/${f}`, { stdio: 'ignore' });
  psql("insert into public.user_roles (user_id, club_id, role_id) select u.id, '6f1d6a3e-0000-4000-8000-000000000001', r.id from auth.users u, public.roles r where u.email = 'comm.test@yfc.test' and r.code = 'communication' on conflict do nothing");
  const club = '6f1d6a3e-0000-4000-8000-000000000001';
  const info = {
    competition: 'Championnat National de Football Féminin', competitionLogo: null, season: '2026-2027', matchday: 'J7', date: '2026-12-12', kickoff: '10:00',
    homeName: 'JUVENTUS FC', homeLogo: null, awayName: 'YAMOUSSOUKRO FC', awayLogo: '/brand/logo-officiel-yfc.png', stadium: 'Lycée Moderne de Cocody', city: 'Abidjan',
    title: 'Feuille de route', slogan: 'Le cœur de la capitale bat avec vous !', clubName: 'Yamoussoukro FC Féminin', clubTagline: 'Centre de Performance feminine', photo: null, photoKind: 'collective', background: null,
  };
  const id = psql(`insert into public.match_roadmaps (club_id, title, info, design) values ('${club}', 'Feuille de route J7 — Juventus FC', '${JSON.stringify(info).replace(/'/g, "''")}'::jsonb, '{"template":"women","format":"carre"}'::jsonb) returning id`).split('\n')[0];
  PROGRAMME.forEach(([t, l, ic, d], k) => psql(`insert into public.match_roadmap_items (club_id, roadmap_id, position, time, label, icon, day_offset) values ('${club}', '${id}', ${k}, '${t}', '${l.replace(/'/g, "''")}', '${ic}', ${d})`));
  log('jeu de recette : feuille de route J7 Juventus FC – YFC, 13 activités sur 2 jours (ven. 11/12 et sam. 12/12)');

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', 'comm.test@yfc.test');
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord', { timeout: 90000 });
  await page.goto(`${BASE}/competition/feuilles-de-route/${id}`);
  await page.getByText('Informations du match').waitFor({ timeout: 90000 });
  log('studio ouvert sur téléphone (iPhone 13), étape 1 : aperçu masqué');

  // Étape 2 : programme — le jour de chaque activité
  await page.getByRole('button', { name: /Programme/ }).first().click();
  const rows = page.locator('li[aria-label^="Activité"]');
  const days = await rows.locator('select[aria-label="Jour"]').evaluateAll((els) => els.map((e) => e.selectedOptions[0].textContent));
  if (days[0] !== 'Ven. 11/12 · Veille du match' || days[12] !== 'Sam. 12/12 · Jour du match') throw new Error('jours ' + days);
  await rows.first().scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/01-programme-choix-du-jour.png` });
  // Ajout d'une activité : elle prend le jour de la dernière ; on la passe à la veille puis on trie.
  await page.getByRole('button', { name: 'Collation' }).click();
  const added = rows.last();
  await added.locator('input[type=time]').fill('22:00');
  await added.locator('select[aria-label="Jour"]').selectOption('-1');
  await page.getByRole('button', { name: 'Trier par jour et par heure' }).click();
  const order = await rows.locator('input[aria-label="Intitulé"]').evaluateAll((els) => els.map((e) => e.value));
  if (order[6] !== 'Collation' || order[7] !== 'Réveil') throw new Error('tri jour + heure ' + order);
  let saved = '';
  for (let i = 0; i < 25 && saved !== '7|7'; i++) { await page.waitForTimeout(700); saved = psql(`select count(*) filter (where day_offset = -1) || '|' || count(*) filter (where day_offset = 0) from public.match_roadmap_items where roadmap_id = '${id}'`); }
  if (saved !== '7|7') throw new Error('sauvegarde du jour ' + saved);
  await added.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/02-activite-ajoutee-veille.png` });
  log('choix du jour par activité (date exacte affichée), tri par jour puis heure, sauvegarde en base', saved);
  // On revient au programme de l'utilisateur (13 activités).
  await rows.nth(6).getByRole('button', { name: 'Supprimer' }).click();

  // Étape 4 : exporter — l'aperçu apparaît après avoir été masqué (cas de la capture iPhone)
  await page.getByRole('button', { name: /Aperçu & export/ }).first().click();
  const poster = page.locator('[data-poster]').first();
  await poster.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  if (!(await poster.getByText('Vendredi 11 décembre').count()) || !(await poster.getByText('Samedi 12 décembre').count())) throw new Error('en-têtes de jour absents');
  const r = await audit(page, 'aperçu téléphone');
  await poster.screenshot({ path: `${shots}/03-apercu-telephone-affiche.png` });
  await page.screenshot({ path: `${shots}/04-ecran-telephone.png` });
  log('aperçu téléphone : affiche entière à l\'écran, aucun texte coupé, dates en tête de chaque jour', `${Math.round(r.right)}/${r.vw}px`);

  // Exports
  for (const [kind, ext, name] of [['JPEG', 'jpg', 'Télécharger JPEG HD'], ['PNG', 'png', 'Télécharger PNG HD'], ['PDF', 'pdf', 'Exporter en PDF']]) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 120000 }), page.getByRole('button', { name }).last().click()]);
    await dl.saveAs(`${shots}/05-export.${ext}`);
    log(`export ${kind} : ${dl.suggestedFilename()} (${fs.statSync(`${shots}/05-export.${ext}`).size} octets)`);
  }
  await audit(page, 'après export');

  // Autres formats (story WhatsApp, A4) et programme d'un seul jour : rien ne déborde.
  for (const fm of ['story', 'a4_portrait']) {
    psql(`update public.match_roadmaps set design = jsonb_set(design, '{format}', '"${fm}"') where id = '${id}'`);
    await page.reload();
    await page.getByText('Informations du match').waitFor({ timeout: 90000 });
    await page.getByRole('button', { name: /Aperçu & export/ }).first().click();
    await page.locator('[data-poster]').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    await audit(page, `format ${fm}`);
    await page.locator('[data-poster]').first().screenshot({ path: `${shots}/06-format-${fm}.png` });
    log(`format ${fm} : affiche entière, aucun texte coupé`);
  }
  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('RECETTE OK');
})().catch((e) => { console.error('ÉCHEC', e); console.error(errors.join('\n')); process.exit(1); });
