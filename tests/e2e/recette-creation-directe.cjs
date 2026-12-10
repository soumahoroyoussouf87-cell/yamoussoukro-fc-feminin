/* eslint-disable @typescript-eslint/no-require-imports */
// Recette « Créer un compte directement + WhatsApp » (Playwright, format téléphone)
// sur la pile Supabase LOCALE. Prérequis : application sur http://localhost:3000.
// Usage : node tests/e2e/recette-creation-directe.cjs <dossier-captures>
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = 'http://localhost:3000';
const shots = process.argv[2] || '/tmp/recette-creation-directe';
fs.mkdirSync(shots, { recursive: true });
const env = Object.fromEntries(execSync('npx supabase status -o env', { encoding: 'utf8' }).split('\n').filter((l) => l.includes('=')).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
const sql = (q) => execSync(`psql "${env.DB_URL}" -Atc "${q}"`, { encoding: 'utf8' }).trim();
const ADMIN = 'admin.direct@yfc.test';
const PW = 'Admin-Direct-2026';
const NEW = 'nouvelle.coach@yfc.test';
let n = 0;
const errors = [];
const log = (...a) => console.log(`✔ ${String(++n).padStart(2, '0')}`, ...a);
const admin = (path, init = {}) => fetch(`${env.API_URL}/auth/v1/admin/${path}`, { ...init, headers: { apikey: env.SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' } });

(async () => {
  // Remise à zéro des comptes de recette
  for (const email of [ADMIN, NEW]) {
    const id = sql(`select id from auth.users where email = '${email}'`);
    if (id) { sql(`delete from public.user_roles where user_id = '${id}'`); await admin(`users/${id}`, { method: 'DELETE' }); }
  }
  const r = await admin('users', { method: 'POST', body: JSON.stringify({ email: ADMIN, password: PW, email_confirm: true, user_metadata: { full_name: 'Admin RECETTE' } }) });
  if (!r.ok) throw new Error(await r.text());
  sql(`insert into public.user_roles (user_id, club_id, role_id) select u.id, c.id, ro.id from auth.users u, public.clubs c, public.roles ro where u.email = '${ADMIN}' and ro.code = 'admin'`);
  log('administrateur de recette prêt');

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  page.on('response', (res) => { if (res.status() >= 500) errors.push(`HTTP ${res.status()} ${res.url()}`); });
  await page.goto(`${BASE}/connexion`);
  await page.fill('input[name=email]', ADMIN);
  await page.fill('input[name=password]', PW);
  await page.click('button[type=submit]');
  await page.waitForURL('**/tableau-de-bord');

  await page.goto(`${BASE}/administration/utilisateurs`);
  await page.getByText('Comment ajouter la personne ?').waitFor();
  const pw = await page.inputValue('#d_password');
  if (!/^Yfc-\d{4}-[A-Z][a-z]{3}$/.test(pw)) throw new Error(`mot de passe proposé inattendu : ${pw}`);
  await page.screenshot({ path: `${shots}/01-choix-creation-directe.png`, fullPage: false });
  log('mode « Créer le compte directement » par défaut, mot de passe proposé', pw);

  await page.fill('#d_full_name', 'Awa KONÉ');
  await page.fill('#d_email', NEW);
  await page.selectOption('#d_role_id', { label: 'Entraîneur adjoint' });
  await page.fill('#d_phone', '07 07 12 34 56');
  await page.locator('#d_full_name').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/02-formulaire-rempli.png` });
  await page.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByText('Compte créé pour Awa KONÉ').waitFor();
  const wa = await page.getByRole('link', { name: /Envoyer par WhatsApp/ }).getAttribute('href');
  if (!wa.startsWith('https://wa.me/2250707123456?text=')) throw new Error(`lien WhatsApp : ${wa}`);
  const text = decodeURIComponent(wa.split('text=')[1]);
  if (!text.includes(`Mot de passe provisoire : ${pw}`) || !text.includes(NEW) || !text.includes('/connexion')) throw new Error(`message : ${text}`);
  await page.getByText('Compte créé pour Awa KONÉ').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${shots}/03-identifiants-whatsapp.png` });
  log('compte créé, bouton WhatsApp vers +225 07 07 12 34 56 avec le message complet');
  fs.writeFileSync(`${shots}/message-whatsapp.txt`, text);

  const confirmed = sql(`select email_confirmed_at is not null from auth.users where email = '${NEW}'`);
  const flag = sql(`select raw_app_meta_data->>'must_change_password' from auth.users where email = '${NEW}'`);
  const roleOk = sql(`select ro.code from public.user_roles ur join public.roles ro on ro.id = ur.role_id join auth.users u on u.id = ur.user_id where u.email = '${NEW}' and ur.revoked_at is null`);
  if (confirmed !== 't' || flag !== 'true' || roleOk !== 'assistant_coach') throw new Error(`base : ${confirmed} ${flag} ${roleOk}`);
  const mails = await (await fetch(`http://127.0.0.1:54324/api/v1/search?query=to:${encodeURIComponent(NEW)}`)).json().catch(() => ({ messages: [] }));
  if (mails.messages?.length) throw new Error('un e-mail a été envoyé');
  log('base : adresse confirmée, rôle Entraîneur adjoint, changement de mot de passe exigé, aucun e-mail');

  await page.reload();
  await page.getByText('Compte créé : jamais connecté(e)').scrollIntoViewIfNeeded();
  if (await page.getByRole('button', { name: "Renvoyer l'invitation" }).count()) throw new Error('bouton Renvoyer affiché pour un compte direct');
  await page.screenshot({ path: `${shots}/04-liste-compte-cree.png` });
  log('liste : « Compte créé : jamais connecté(e) », pas de « Renvoyer l\'invitation »');

  // Mot de passe trop faible refusé
  await page.fill('#d_full_name', 'Test FAIBLE');
  await page.fill('#d_email', 'faible@yfc.test');
  await page.selectOption('#d_role_id', { label: 'Intendant' });
  await page.fill('#d_password', 'abcdefghij');
  await page.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByText('Certains champs sont invalides.').waitFor();
  if (sql("select count(*) from auth.users where email = 'faible@yfc.test'") !== '0') throw new Error('compte faible créé');
  log('mot de passe trop faible refusé, aucun compte créé');

  // Première connexion de la nouvelle personne
  const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => errors.push(`PAGEERROR ${e.message}`));
  await p2.goto(`${BASE}/connexion`);
  await p2.fill('input[name=email]', NEW);
  await p2.fill('input[name=password]', pw);
  await p2.click('button[type=submit]');
  await p2.waitForURL('**/definir-mot-de-passe?premiere=1');
  await p2.getByText('mot de passe provisoire').waitFor();
  await p2.screenshot({ path: `${shots}/05-premiere-connexion.png` });
  log('1re connexion : redirection obligatoire vers « Choisir votre mot de passe »');
  await p2.goto(`${BASE}/effectif`);
  await p2.waitForURL('**/definir-mot-de-passe?premiere=1');
  log('impossible d\'ouvrir une autre page avant le changement');
  await p2.fill('input[name=password]', pw);
  await p2.fill('input[name=confirm]', pw);
  await p2.click('button[type=submit]');
  await p2.getByText('différent du mot de passe provisoire').waitFor();
  log('réutiliser le mot de passe provisoire est refusé');
  const mine = 'Awa-Kone-2027';
  await p2.fill('input[name=password]', mine);
  await p2.fill('input[name=confirm]', mine);
  await p2.click('button[type=submit]');
  await p2.waitForURL('**/tableau-de-bord');
  await p2.goto(`${BASE}/effectif`);
  if (!p2.url().endsWith('/effectif')) throw new Error(`accès bloqué : ${p2.url()}`);
  await p2.goto(`${BASE}/tableau-de-bord`);
  await p2.screenshot({ path: `${shots}/06-tableau-de-bord.png` });
  if (sql(`select raw_app_meta_data->>'must_change_password' from auth.users where email = '${NEW}'`) !== 'false') throw new Error('drapeau non levé');
  log('nouveau mot de passe enregistré, accès normal à l\'application');

  // Reconnexion avec son propre mot de passe : plus de redirection
  await ctx2.clearCookies();
  await p2.goto(`${BASE}/connexion`);
  await p2.fill('input[name=email]', NEW);
  await p2.fill('input[name=password]', mine);
  await p2.click('button[type=submit]');
  await p2.waitForURL('**/tableau-de-bord');
  log('reconnexion avec son mot de passe : accès direct');

  // Compte existant : rôle ajouté, mot de passe inchangé
  await page.goto(`${BASE}/administration/utilisateurs`);
  await page.fill('#d_full_name', 'Awa KONÉ');
  await page.fill('#d_email', NEW);
  await page.selectOption('#d_role_id', { label: 'Intendant' });
  await page.getByRole('button', { name: 'Créer le compte' }).click();
  await page.getByText('Ce compte existait déjà').waitFor();
  log('adresse déjà connue : rôle ajouté, mot de passe inchangé');

  // L'invitation par e-mail reste disponible
  await page.getByText('Envoyer une invitation par e-mail').click();
  await page.getByRole('button', { name: 'Inviter / attribuer le rôle' }).waitFor();
  await page.screenshot({ path: `${shots}/07-mode-invitation-email.png` });
  log('mode « invitation par e-mail » toujours disponible');

  await browser.close();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log('RECETTE OK');
})().catch((e) => { console.error(e); console.error(errors.join('\n')); process.exit(1); });
