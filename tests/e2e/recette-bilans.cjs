/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Rapports bilan » (Playwright) sur la pile Supabase LOCALE uniquement.
// 7 bilans par domaine, commentaire du staff (brouillon / validé), impression, droits (médical réservé), mobile.
// Prérequis : application sur http://localhost:3000 (next start). La base locale est réinitialisée.
// Usage : node tests/e2e/recette-bilans.cjs <dossier-captures>
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-bilans';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const PW = 'Recette-Phase2-2026';
const CLUB = '6f1d6a3e-0000-4000-8000-000000000001';
let n = 0;
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const errors = [];
const sql = (q) => execSync(`psql "${env.DB_URL}" -Atqc "${q.replace(/"/g, '\\"')}"`).toString().trim();
const must = (cond, msg) => { if (!cond) throw new Error(msg); };

async function setup() {
  execSync('npx supabase db reset', { stdio: 'ignore' });
  for (const email of ['coach.test@yfc.test', 'adjoint.test@yfc.test', 'comm.test@yfc.test', 'tm.test@yfc.test', 'med.test@yfc.test']) {
    const r = await fetch(`${env.API_URL}/auth/v1/admin/users`, {
      method: 'POST', headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PW, email_confirm: true, user_metadata: { full_name: email.split('.')[0] } }),
    });
    if (!r.ok) throw new Error(`user ${email}: ${await r.text()}`);
  }
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/phase2-setup.sql`, { stdio: 'inherit' });
  execSync(`psql "${env.DB_URL}" -v ON_ERROR_STOP=1 -q -f tests/e2e/fixtures/bilans-setup.sql`, { stdio: 'inherit' });
  sql(`insert into public.user_roles (user_id, club_id, role_id) select u.id, '${CLUB}', r.id from auth.users u, public.roles r where u.email = 'med.test@yfc.test' and r.code = 'medical_staff'`);
  sql(`update public.profiles set full_name = 'Awa COACH' where email = 'coach.test@yfc.test'`);
}

async function login(browser, email, viewport = { width: 1440, height: 1000 }) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${email} PAGEERROR ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`${email} CONSOLE ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 500) errors.push(`${email} HTTP ${r.status()} ${r.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');
  return page;
}
const shot = async (page, name) => { await page.evaluate(() => window.scrollTo(0, 0)); await page.waitForTimeout(200); await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };

(async () => {
  await setup();
  const browser = await chromium.launch();
  try {
    // ------------------------------------------------------------ Entraîneur principal
    const coach = await login(browser, 'coach.test@yfc.test');
    await coach.getByRole('link', { name: 'Rapports bilan' }).first().click();
    await coach.waitForURL('**/rapports/bilans');
    must((await coach.getByRole('link', { name: 'Ouvrir et commenter' }).count()) === 7, '7 bilans à commenter attendus');
    must((await coach.getByRole('link', { name: 'Ouvrir', exact: true }).count()) === 1, 'bilan médical en lecture seule attendu');
    await shot(coach, '01-espace-rapports-bilan');
    log('Espace Rapports bilan : bilan général + 7 domaines, 7 à commenter et le médical en lecture pour l\'entraîneur');

    const month = sql(`select to_char(current_date, 'YYYY-MM')`);
    await coach.goto(`${BASE}/rapports/bilans/competition`);
    const doc = coach.locator('.print-sheet');
    must(/3 · 2 V, 1 N, 0 D/.test(await doc.textContent()), 'résultats faux');
    must(/5 marqué\(s\), 2 encaissé\(s\)/.test(await doc.textContent()), 'buts faux');
    must(/Points7/.test(await doc.textContent()), 'points faux');
    log('Bilan compétition (saison) : 2 V 1 N, 5-2, 7 points, buteuses et temps de jeu');

    await coach.fill('#r-summary', 'Deux victoires et un nul, défense solide.\nLa finition reste à travailler.');
    await coach.fill('#r-strengths', 'Bloc compact, 1 match sans but encaissé.');
    await coach.fill('#r-priorities', 'Finition dans la surface. Relance sous pression.');
    await coach.getByRole('button', { name: 'Enregistrer le brouillon' }).click();
    await coach.getByText('Brouillon enregistré.').waitFor();
    await coach.reload();
    must(await coach.locator('#r-summary').inputValue() === 'Deux victoires et un nul, défense solide.\nLa finition reste à travailler.', 'brouillon non relu');
    await coach.getByRole('button', { name: 'Valider le bilan' }).click();
    await coach.getByText('Bilan validé.').waitFor();
    await coach.reload();
    must(/Bilan validé le/.test(await doc.textContent()), 'validation absente du document');
    await shot(coach, '02-bilan-competition');
    log('Commentaire du staff : brouillon relu, puis validé (date et auteur sur le document)');

    for (const [d, re] of [['coach', /Séances programmées8/], ['performance', /Sessions importées1 · 16 relevé/], ['video', /Séquences codées9/], ['tactique', /4-3-3/], ['joueuses', /Tableau de l.effectif/]]) {
      await coach.goto(`${BASE}/rapports/bilans/${d}`);
      must(re.test(await doc.textContent()), `bilan ${d} incomplet`);
      if (d !== 'tactique') await shot(coach, `03-bilan-${d}`);
    }
    log('Bilans coach, performance, analyse vidéo, tactique et joueuses calculés');

    await coach.goto(`${BASE}/rapports/bilans/general`);
    const gen = await doc.textContent();
    must(/Bilan général de la saison/.test(gen), 'titre du bilan général');
    must(/Compétition3 match\(s\) · 2 V, 1 N, 0 D · 5-2 · 7 pts/.test(gen), 'chiffres clés compétition');
    must(/Meilleure buteuseJoueuse11 Touré \(3\)/.test(gen), 'meilleure buteuse');
    must(/CompétitionDeux victoires et un nul/.test(gen), 'synthèse compétition absente du bilan général');
    must(/MédicalNon commenté/.test(gen), 'ligne médicale attendue pour l\'entraîneur principal');
    await coach.fill('#r-summary', 'Saison réussie : invaincues, défense solide. Priorité : la finition.');
    await coach.getByRole('button', { name: 'Valider le bilan' }).click();
    await coach.getByText('Bilan validé.').waitFor();
    await shot(coach, '08-bilan-general');
    log('Bilan général de la saison : chiffres clés de chaque domaine, synthèses du staff reprises, commentaire validé');

    await coach.goto(`${BASE}/rapports/bilans/coach?periode=mois:${month}`);
    must(await coach.getByText(new RegExp(`Rapports bilan · .* ${month.slice(0, 4)}`)).isVisible(), 'période mensuelle absente');
    must(await coach.locator('#r-summary').inputValue() === '', 'commentaire mensuel devrait être vide');
    log('Période mensuelle : bilan indépendant de la saison');

    const adj = await login(browser, 'adjoint.test@yfc.test');
    await adj.goto(`${BASE}/rapports/bilans`);
    must(await adj.getByText("Réservé au staff médical et à l'entraîneur principal.").isVisible(), 'carte médicale non verrouillée pour l\'adjoint');
    await adj.goto(`${BASE}/rapports/bilans/medical`);
    await adj.waitForURL('**/acces-refuse**');
    log('Bilan médical refusé à l\'entraîneur adjoint (carte verrouillée, URL directe)');

    const season = sql(`select active_season_id from public.application_settings where club_id = '${CLUB}'`);
    await coach.goto(`${BASE}/impression/rapport-bilan/complet?periode=saison:${season}`);
    const titles = await coach.locator('.print-sheet h1').allTextContents();
    must(titles.length === 8 && /Bilan général/.test(titles[0]), `bilan complet : ${titles.join(', ')}`);
    await coach.goto(`${BASE}/impression/rapport-bilan/competition?periode=saison:${season}`);
    await shot(coach, '04-impression-competition');
    log('Impression : bilan complet de 8 pages (général en tête), document compétition prêt pour le PDF');

    // ------------------------------------------------------------ Staff médical
    const med = await login(browser, 'med.test@yfc.test');
    await med.goto(`${BASE}/rapports/bilans`);
    must((await med.getByRole('link', { name: 'Ouvrir et commenter' }).count()) === 1, 'le staff médical ne rédige que le médical');
    await med.goto(`${BASE}/rapports/bilans/medical`);
    const mdoc = med.locator('.print-sheet');
    must(/Nouvelles blessures2/.test(await mdoc.textContent()), 'blessures absentes');
    must(/Cheville \(droite\)/.test(await mdoc.textContent()), 'zone absente');
    await med.fill('#r-summary', 'Deux blessures sur la période, une revenue au jeu.');
    await med.getByRole('button', { name: 'Valider le bilan' }).click();
    await med.getByText('Bilan validé.').waitFor();
    await shot(med, '05-bilan-medical');
    log('Bilan médical : 2 blessures, jours d\'absence, commentaire validé par le staff médical');

    must(sql(`select count(*) from public.audit_logs where table_name = 'report_reviews' and new_data->>'domain' = 'medical'`) === '0', 'bilan médical dans le journal général');
    must(sql(`select count(*) from medical.audit_logs where table_name = 'report_reviews'`) === '1', 'journal médical absent');
    const coachId = sql(`select id from auth.users where email = 'coach.test@yfc.test'`);
    const seen = sql(`begin; set local role authenticated; set local request.jwt.claims = '{"sub":"${coachId}","role":"authenticated"}'; select count(*) from public.report_reviews; rollback;`);
    must(seen === '3', `l'entraîneur voit ${seen} bilan(s) (attendu : 3, dont le médical)`);
    await coach.goto(`${BASE}/rapports/bilans/medical`);
    const cdoc = await coach.locator('.print-sheet').textContent();
    must(/Nouvelles blessures2/.test(cdoc) && /Deux blessures sur la période/.test(cdoc), 'bilan médical incomplet pour l\'entraîneur');
    must((await coach.locator('#r-summary').count()) === 0 && await coach.getByText('Lecture seule').isVisible(), 'formulaire visible pour l\'entraîneur');
    await shot(coach, '07-bilan-medical-lecture-coach');
    await coach.goto(`${BASE}/medical`);
    await coach.waitForURL('**/acces-refuse**');
    const notes = sql(`begin; set local role authenticated; set local request.jwt.claims = '{"sub":"${coachId}","role":"authenticated"}'; select count(*) from jsonb_array_elements(public.medical_report_injuries('${CLUB}')) e where e ? 'care_notes' or e ? 'steps'; rollback;`);
    must(notes === '0', 'notes de soins exposées');
    let refused = false;
    try { sql(`begin; set local role authenticated; set local request.jwt.claims = '{"sub":"${coachId}","role":"authenticated"}'; insert into public.report_reviews (club_id, domain, period_key, period_label, period_from, period_to, summary) values ('${CLUB}', 'medical', 'mois:2026-01', 'Janvier 2026', '2026-01-01', '2026-01-31', 'x'); commit;`); } catch { refused = true; }
    must(refused, 'insertion médicale par l\'entraîneur acceptée');
    log('Entraîneur principal : bilan médical en lecture seule (sans notes de soins ni Suivi médical), modification refusée par la base ; journal médical séparé');

    // ------------------------------------------------------------ Communication : pas d'accès
    const comm = await login(browser, 'comm.test@yfc.test');
    await comm.goto(`${BASE}/rapports/bilans`);
    await comm.waitForURL('**/acces-refuse**');
    log('Responsable communication : accès refusé');

    // ------------------------------------------------------------ Mobile
    const mob = await login(browser, 'coach.test@yfc.test', { width: 390, height: 844 });
    await mob.goto(`${BASE}/rapports/bilans`);
    const overflow = await mob.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    must(!overflow, 'débordement horizontal sur mobile');
    await shot(mob, '06-mobile-bilans');
    log('Mobile 390 px sans débordement');
  } finally {
    await browser.close();
  }
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log(`\nRecette « Rapports bilan » : ${n} étapes réussies. Captures : ${shots}`);
})().catch((e) => { console.error('✘', e.message, '\n', errors.join('\n')); process.exit(1); });
