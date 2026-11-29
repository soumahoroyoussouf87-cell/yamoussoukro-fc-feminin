/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Phase 5 · Livraison 4 » (Playwright) sur la pile Supabase LOCALE uniquement.
// Espace joueuse : programme publié, convocation, RPE de séance, récupération, tests, charge,
// plan et vidéos partagés par le staff (sans analyse ni interprétation), cloisonnement, mobile.
// Prérequis : application sur http://localhost:3000 (next start). La base locale est réinitialisée.
// Usage : node tests/e2e/recette-player-portal.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-joueuse';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const errors = [];
const sql = (q) => execSync(`psql "${env.DB_URL}" -Atqc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

async function setup() {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test', 'joueuse.test@yfc.test', 'joueuse2.test@yfc.test', 'joueuse3.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true, user_metadata: { full_name: email.split('.')[0] } }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/phase2-setup.sql`, { stdio: 'inherit' });
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/player-portal-setup.sql`, { stdio: 'inherit' });
}

async function login(browser, email, landing, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${email} PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|youtube|doubleclick|googlevideo/i.test(m.text())) errors.push(`${email} CONSOLE ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${email} HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL(`**${landing}`);
  return page;
}
const shot = async (page, name) => { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const text = async (page) => (await page.locator('main').textContent()) || '';

(async () => {
  await setup();
  const browser = await chromium.launch();
  try {
    const me = await login(browser, 'joueuse.test@yfc.test', '/espace-joueuse');
    await me.getByRole('heading', { name: 'Bonjour Joueuse10' }).waitFor();
    const prog = (await me.getByRole('region', { name: 'Mes 7 prochains jours' }).textContent()) || '';
    must(prog.includes('Finition'), `programme publié absent : ${prog}`);
    must(!prog.includes('brouillon cachée'), 'séance brouillon visible');
    let t = await text(me);
    must(t.includes('AS Recette') && t.includes('Convoquée'), 'convocation absente');
    must(!t.includes('confidentiel'), 'commentaire confidentiel visible');
    await shot(me, '01-ma-semaine');
    log('la joueuse arrive sur « Ma semaine » : séances publiées des 7 prochains jours, sa convocation (sans commentaire du staff)');

    await me.getByRole('radiogroup', { name: /Pressing haut/ }).getByRole('radio', { name: '7' }).click();
    await me.getByText('Enregistré : 7').waitFor();
    must(sql(`select a.rpe || '|' || a.minutes || '|' || a.srpe from public.training_attendance a join public.players p on p.id = a.player_id where p.last_name = 'Konan'`) === '7|90|630', 'RPE non enregistré');
    must(sql(`select count(*) from public.training_attendance where rpe is not null`) === '1', 'RPE écrit chez une autre joueuse');
    log('elle note l\'effort de la séance d\'hier (7) : RPE 7, 90 min reprises de l\'horaire, charge 630 UA');

    await me.getByLabel('Heures de sommeil').fill('7,5');
    await me.getByRole('button', { name: 'Fatigue 3', exact: true }).click();
    await me.getByRole('button', { name: 'Stress 2', exact: true }).click();
    await me.getByRole('button', { name: 'Enregistrer' }).click();
    await me.getByText('Merci, c\'est enregistré.').waitFor();
    must(sql(`select w.sleep_hours || '|' || w.fatigue || '|' || w.stress from public.wellness_records w join public.players p on p.id = w.player_id where p.last_name = 'Konan' and w.recorded_on = current_date`) === '7.5|3|2', 'récupération non enregistrée');
    await me.getByRole('button', { name: 'Hier' }).click();
    await me.getByRole('button', { name: 'Fatigue 4', exact: true }).click();
    await me.getByRole('button', { name: 'Enregistrer' }).click();
    await me.getByText('Merci, c\'est enregistré.').waitFor();
    must(sql(`select count(*) from public.wellness_records`) === '2', 'récupération d\'hier');
    await shot(me, '02-saisies');
    log('elle remplit son questionnaire de récupération pour aujourd\'hui puis pour hier');

    await me.getByRole('link', { name: 'Mes tests' }).click();
    await me.waitForURL('**/espace-joueuse/tests');
    t = await text(me);
    must(/1,88/.test(t), `meilleur sprint absent : ${t.slice(0, 300)}`);
    must(!/1,75/.test(t), 'résultat d\'une autre joueuse visible');
    await shot(me, '03-mes-tests');
    log('« Mes tests » : son meilleur essai validé (1,88 s), pas les résultats des autres');

    await me.getByRole('link', { name: 'Ma charge' }).click();
    await me.waitForURL('**/espace-joueuse/charge');
    t = await text(me);
    must(t.includes('630'), 'charge absente');
    await shot(me, '04-ma-charge');
    log('« Ma charge » : la séance d\'hier à 630 UA');

    await me.getByRole('link', { name: 'Mon plan' }).click();
    await me.getByText('pas encore partagé de plan').waitFor();
    await me.getByRole('link', { name: 'Mes vidéos' }).click();
    await me.getByText('pas encore partagé de séquence').waitFor();
    log('rien n\'apparaît dans « Mon plan » et « Mes vidéos » tant que le staff n\'a pas partagé');

    const coach = await login(browser, 'coach.test@yfc.test', '/tableau-de-bord');
    const planId = sql(`select id from public.development_plans limit 1`);
    await coach.goto(`${BASE}/developpement/${planId}`);
    await coach.getByRole('switch', { name: 'Partager le plan avec la joueuse' }).click();
    await coach.getByText('Visible par la joueuse').waitFor();
    must(sql(`select shared_with_player from public.development_plans`) === 't', 'partage du plan');
    await shot(coach, '05-staff-partage-plan');
    const clipId = sql(`select id from public.video_clips limit 1`);
    await coach.goto(`${BASE}/video/sequences/${clipId}`);
    await coach.getByRole('switch', { name: 'Partager avec Joueuse10 Konan' }).click();
    await coach.getByRole('switch', { name: 'Partager avec Joueuse10 Konan' }).and(coach.locator('[aria-checked=true]')).waitFor();
    must(sql(`select string_agg(p.last_name || '=' || cp.shared_with_player, ',' order by p.last_name) from public.clip_players cp join public.players p on p.id = cp.player_id`) === 'Konan=true,Touré=false', 'partage de la séquence');
    await shot(coach, '06-staff-partage-sequence');
    log('le coach partage le plan et la séquence avec Konan seulement (interrupteur « Partager avec la joueuse »)');

    await me.getByRole('link', { name: 'Mon plan' }).click();
    await me.getByText('Jeu de tête au ballon suspendu').waitFor();
    t = await text(me);
    must(t.includes('Duels aériens gagnés') && !t.includes('interne'), 'plan partagé incorrect');
    await shot(me, '07-mon-plan');
    await me.getByRole('link', { name: 'Mes vidéos' }).click();
    await me.getByText('Pressing réussi').waitFor();
    t = await text(me);
    must(t.includes('Récupération haute') && !t.includes('Interprétation interne'), 'vidéo partagée incorrecte');
    must((await me.locator('iframe[src*="youtube"]').getAttribute('src')).includes('start=12'), 'lecteur sans début de séquence');
    await shot(me, '08-mes-videos');
    log('la joueuse voit ses objectifs et exercices, et sa séquence au bon moment ; jamais l\'analyse ni l\'interprétation du staff');

    for (const path of ['/tableau-de-bord', '/medical', '/sport-science/recuperation', '/effectif']) {
      await me.goto(`${BASE}${path}`);
      await me.waitForURL('**/espace-joueuse');
    }
    log('les pages du staff (tableau de bord, médical, récupération, effectif) la ramènent à son espace');

    const other = await login(browser, 'joueuse2.test@yfc.test', '/espace-joueuse');
    t = await text(other);
    must(t.includes('Aucune convocation publiée'), 'convocation visible pour une autre joueuse');
    await other.goto(`${BASE}/espace-joueuse/plan`);
    await other.getByText('pas encore partagé de plan').waitFor();
    await other.goto(`${BASE}/espace-joueuse/videos`);
    await other.getByText('pas encore partagé de séquence').waitFor();
    log('une coéquipière ne voit ni la convocation, ni le plan, ni la séquence de Konan');

    const unlinked = await login(browser, 'joueuse3.test@yfc.test', '/espace-joueuse');
    await unlinked.getByText('pas encore relié à votre fiche joueuse').waitFor();
    log('un compte joueuse non relié à une fiche voit un message d\'attente, aucune donnée');

    const mobile = await login(browser, 'joueuse.test@yfc.test', '/espace-joueuse', { width: 390, height: 844 });
    must(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'débordement horizontal sur mobile');
    await shot(mobile, '09-mobile-ma-semaine');
    await mobile.goto(`${BASE}/espace-joueuse/videos`);
    must(await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'débordement horizontal (vidéos)');
    await shot(mobile, '10-mobile-videos');
    log('sur téléphone (390 px) : tout tient dans l\'écran');

    if (errors.length) throw new Error(`Erreurs navigateur :\n${errors.join('\n')}`);
    console.log(`\nRecette espace joueuse : ${n}/${n} étapes OK. Captures : ${shots}`);
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error('✘', e.message); console.error(errors.join('\n')); process.exit(1); });
