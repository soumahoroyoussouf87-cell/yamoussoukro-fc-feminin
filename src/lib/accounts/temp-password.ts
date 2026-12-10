/**
 * Mot de passe provisoire facile à dicter / taper sur téléphone, conforme aux
 * règles de l'application (10 caractères min., majuscule, minuscule, chiffre).
 * Exemple : « Yfc-4827-Kpmt ». Sans caractères ambigus (l, I, O, 0, 1).
 */
const UPPER = "ABCDEFGHJKMNPQRSTUVWXYZ";
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";

function pick(chars: string, n: number, rnd: Uint32Array, offset: number) {
  let out = "";
  for (let i = 0; i < n; i++) out += chars[rnd[offset + i] % chars.length];
  return out;
}

export function generateTempPassword(): string {
  const rnd = new Uint32Array(8);
  globalThis.crypto.getRandomValues(rnd);
  return `Yfc-${pick(DIGITS, 4, rnd, 0)}-${pick(UPPER, 1, rnd, 4)}${pick(LOWER, 3, rnd, 5)}`;
}

export const PASSWORD_RULES = {
  min: 10,
  test(v: string) {
    return v.length >= 10 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v);
  },
};

/**
 * Numéro WhatsApp au format international (chiffres seuls) pour wa.me.
 * 10 chiffres sans indicatif = numéro ivoirien → préfixe 225.
 * Renvoie null si le numéro est vide ou invalide.
 */
export function normalizeWhatsapp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.trim().replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (/^\d{10}$/.test(d)) d = `225${d}`;
  d = d.replace(/\D/g, "");
  return d.length >= 8 && d.length <= 15 ? d : null;
}

export function credentialsMessage(c: { name: string; email: string; password: string; loginUrl: string }) {
  const first = c.name.trim().split(/\s+/)[0] ?? "";
  return [
    `Bonjour ${first},`,
    "",
    "Votre compte YAMOUSSOUKRO FC FÉMININ — High Performance Center est prêt.",
    "",
    `Site : ${c.loginUrl}`,
    `E-mail : ${c.email}`,
    `Mot de passe provisoire : ${c.password}`,
    "",
    "À la première connexion, vous choisirez votre propre mot de passe.",
  ].join("\n");
}

export function whatsappUrl(message: string, phone: string | null) {
  return `https://wa.me/${phone ?? ""}?text=${encodeURIComponent(message)}`;
}
