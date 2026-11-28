import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Worker pdf.js copié tel quel (fichier tiers minifié).
    "public/pdfjs/**",
    // Moteur de montage ffmpeg.wasm copié à la construction (fichiers tiers).
    "public/ffmpeg/**",
  ]),
]);

export default eslintConfig;
