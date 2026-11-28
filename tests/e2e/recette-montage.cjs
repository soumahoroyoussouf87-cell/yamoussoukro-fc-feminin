/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Montage MP4 » (Playwright) sur la pile Supabase LOCALE : export d'une playlist en MP4 dans le navigateur.
// YouTube n'est pas joignable depuis l'environnement de test : les temps se saisissent à la main.
// Usage : node tests/e2e/recette-montage.cjs <dossier-captures> <fichier-mp4-de-test>
const { chromium } = require('playwright');
const fs = require('fs');
const { execSync } = require('child_process');
const BASE = 'http://localhost:3000';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const shots = process.argv[2] || '/tmp/recette-montage';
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
  const testFile = process.argv[3];
  must(testFile && fs.existsSync(testFile), 'fichier MP4 de test manquant (2e argument)');
  sql("delete from public.videos where title ilike '%recette%'");
  sql("delete from public.video_playlists where title ilike '%recette%'");
  const club = sql("select club_id from public.players limit 1");
  const video = sql(`insert into public.videos (club_id, title, external_id, duration_s) values ('${club}', 'Montage recette', 'dQw4w9WgXcQ', 60) returning id`).split('\n')[0];
  const c1 = sql(`insert into public.video_clips (club_id, video_id, title, start_s, end_s, qualification) values ('${club}', '${video}', 'Pressing recette', 10, 15, 'positive') returning id`).split('\n')[0];
  const c2 = sql(`insert into public.video_clips (club_id, video_id, title, start_s, end_s, qualification, fact) values ('${club}', '${video}', 'Bloc bas recette', 20, 26, 'a_corriger', 'Ligne trop basse') returning id`).split('\n')[0];
  sql(`insert into public.clip_annotations (club_id, clip_id, at_s, caption, drawing) values ('${club}', '${c2}', 22, 'Monter le bloc', '[{\\"t\\":\\"arrow\\",\\"c\\":\\"#facc15\\",\\"p\\":[[0.2,0.7],[0.6,0.3]]}]'::jsonb)`);
  const pl = sql(`insert into public.video_playlists (club_id, title, description) values ('${club}', 'Causerie recette', 'Avant J5 : pressing et bloc') returning id`).split('\n')[0];
  sql(`insert into public.playlist_items (club_id, playlist_id, clip_id, sort_order, note) values ('${club}', '${pl}', '${c1}', 1, 'Bonne coordination'), ('${club}', '${pl}', '${c2}', 2, 'On recule trop')`);

  const browser = await chromium.launch();
  const coach = await login(browser, 'coach.test@yfc.test');
  log('connexion ; playlist de 2 séquences dont une annotée');

  await coach.goto(`${BASE}/video/playlists/${pl}`);
  await coach.getByRole('button', { name: 'Exporter le montage en MP4' }).click();
  const box = coach.getByRole('region', { name: 'Montage MP4' });
  must(await box.getByRole('button', { name: 'Fabriquer le MP4' }).isDisabled(), 'montage possible sans fichier');
  await box.getByText('Durée du montage : 0:27').waitFor();
  log('aperçu : 0:27 (ouverture 4 s, 2 cartons, 5 s + 6 s de séquences, arrêt sur image 4 s)');

  await box.locator('#mf-0').setInputFiles(testFile);
  await box.getByText('Arrêts sur image avec les annotations (1)').waitFor();
  await shot(coach, '01-export-options');
  const t0 = Date.now();
  await box.getByRole('button', { name: 'Fabriquer le MP4' }).click();
  await box.getByRole('status').filter({ hasText: /Étape|Chargement/ }).first().waitFor();
  await shot(coach, '02-export-progression');
  await box.getByText(/Montage prêt/).waitFor({ timeout: 600000 });
  const secs = Math.round((Date.now() - t0) / 1000);
  await shot(coach, '03-export-pret');
  log(`montage fabriqué dans le navigateur en ${secs} s`);

  const [dl] = await Promise.all([coach.waitForEvent('download'), box.getByRole('link', { name: 'Télécharger le MP4' }).click()]);
  must(dl.suggestedFilename() === 'causerie-recette.mp4', `nom de fichier inattendu : ${dl.suggestedFilename()}`);
  const out = `${shots}/causerie-recette.mp4`;
  await dl.saveAs(out);
  const probe = execSync(`ffprobe -v error -show_entries format=duration:stream=codec_type,codec_name,width,height -of json "${out}"`).toString();
  const j = JSON.parse(probe);
  const dur = Number(j.format.duration);
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  must(v && v.codec_name === 'h264' && v.width === 1280 && v.height === 720, `vidéo inattendue : ${probe}`);
  must(a && a.codec_name === 'aac', 'piste son absente');
  must(Math.abs(dur - 27) < 1.5, `durée inattendue : ${dur}`);
  for (const [t, name] of [[2, 'ouverture'], [11, 'carton-2'], [19.5, 'arret-sur-image']]) execSync(`ffmpeg -v error -y -ss ${t} -i "${out}" -frames:v 1 "${shots}/image-${name}.png"`);
  log(`MP4 téléchargé : H.264 1280×720 + AAC, ${dur.toFixed(1)} s`);

  sql(`delete from public.videos where id = '${video}'`);
  sql(`delete from public.video_playlists where id = '${pl}'`);
  await browser.close();
  if (errors.length) { console.log('ERREURS :\n' + errors.join('\n')); process.exit(1); }
  console.log(`\nRecette montage MP4 : ${n} étapes OK`);
})().catch((e) => { console.error('✘', e.message); console.log(errors.join('\n')); process.exit(1); });
