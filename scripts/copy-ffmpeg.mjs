// Copie le moteur de montage vidéo (ffmpeg.wasm) dans public/ffmpeg : servi par le site, aucun CDN externe.
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const out = join(process.cwd(), "public", "ffmpeg");
mkdirSync(out, { recursive: true });
const core = join(process.cwd(), "node_modules", "@ffmpeg", "core", "dist", "esm");
const lib = join(process.cwd(), "node_modules", "@ffmpeg", "ffmpeg", "dist", "esm");
for (const f of ["ffmpeg-core.js", "ffmpeg-core.wasm"]) copyFileSync(join(core, f), join(out, f));
for (const f of ["index.js", "classes.js", "utils.js", "types.js", "worker.js", "const.js", "errors.js"]) copyFileSync(join(lib, f), join(out, f));
console.log("ffmpeg.wasm copié dans public/ffmpeg");
