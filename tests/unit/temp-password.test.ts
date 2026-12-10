import { describe, expect, it } from "vitest";
import { credentialsMessage, generateTempPassword, normalizeWhatsapp, PASSWORD_RULES, whatsappUrl } from "@/lib/accounts/temp-password";

describe("mot de passe provisoire", () => {
  it("respecte les règles et varie", () => {
    const set = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const p = generateTempPassword();
      expect(PASSWORD_RULES.test(p)).toBe(true);
      expect(p).toMatch(/^Yfc-\d{4}-[A-Z][a-z]{3}$/);
      set.add(p);
    }
    expect(set.size).toBeGreaterThan(190);
  });
});

describe("numéro WhatsApp", () => {
  it("ajoute l'indicatif ivoirien aux numéros à 10 chiffres", () => {
    expect(normalizeWhatsapp("07 07 12 34 56")).toBe("2250707123456");
    expect(normalizeWhatsapp("+225 05 44 33 22 11")).toBe("2250544332211");
    expect(normalizeWhatsapp("00336 12 34 56 78")).toBe("33612345678");
  });
  it("ignore les saisies vides ou invalides", () => {
    expect(normalizeWhatsapp("")).toBeNull();
    expect(normalizeWhatsapp("12")).toBeNull();
  });
  it("prépare le message et le lien", () => {
    const m = credentialsMessage({ name: "Amah KAKOU", email: "a@b.ci", password: "Yfc-2345-Abcd", loginUrl: "https://x/connexion" });
    expect(m).toContain("Bonjour Amah,");
    expect(m).toContain("Mot de passe provisoire : Yfc-2345-Abcd");
    expect(whatsappUrl("a b", null)).toBe("https://wa.me/?text=a%20b");
    expect(whatsappUrl("a", "225070")).toBe("https://wa.me/225070?text=a");
  });
});
