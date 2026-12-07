/**
 * Fiche de séance sur une seule page.
 * react-pdf ne sait pas « réduire pour tenir » : on met la fiche en page sur une feuille
 * virtuelle plus grande (1/fit) jusqu'à ce qu'elle tienne sur une page, puis pdf-lib ramène
 * chaque page au format réel (A4/A3). Le PDF reste vectoriel (texte sélectionnable).
 */
import { PDFDocument } from "pdf-lib";

/** Réductions essayées, de la plus lisible à la plus serrée. */
export const FIT_STEPS = [1, 0.94, 0.88, 0.82, 0.77, 0.72, 0.67, 0.62, 0.58, 0.54, 0.5, 0.46, 0.42, 0.38, 0.34, 0.3];

export async function countPages(blob: Blob) {
  const doc = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });
  return doc.getPageCount();
}

/** Plus grande réduction (la plus lisible) qui fait tenir le document sur une page. */
export async function findFit(render: (fit: number) => Promise<Blob>): Promise<{ fit: number; blob: Blob }> {
  const first = await render(1);
  if ((await countPages(first)) <= 1) return { fit: 1, blob: first };
  // Recherche dichotomique dans FIT_STEPS (indice 0 = 1, déjà trop long).
  let lo = 1;
  let hi = FIT_STEPS.length - 1;
  let best: { fit: number; blob: Blob } | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const blob = await render(FIT_STEPS[mid]);
    if ((await countPages(blob)) <= 1) { best = { fit: FIT_STEPS[mid], blob }; hi = mid - 1; }
    else lo = mid + 1;
  }
  if (best) return best;
  const fit = FIT_STEPS[FIT_STEPS.length - 1];
  return { fit, blob: await render(fit) };
}

/** Ramène chaque page au format papier réel (A4/A3, portrait ou paysage selon la page). */
export async function toPaper(blob: Blob, size: "A4" | "A3", title?: string): Promise<Blob> {
  const src = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });
  const [pw, ph] = size === "A3" ? [842, 1191] : [595, 842];
  const pages = src.getPages();
  const oversized = pages.some((p) => { const { width, height } = p.getSize(); return Math.round(Math.min(width, height)) > pw + 1; });
  if (!oversized) return blob;
  const out = await PDFDocument.create();
  out.setTitle(title ?? src.getTitle() ?? "Fiche de séance");
  out.setAuthor(src.getAuthor() ?? "Yamoussoukro FC Féminin");
  out.setCreator("YFC Centre de Haute Performance");
  out.setProducer("YFC Centre de Haute Performance");
  out.setLanguage("fr-FR");
  const embedded = await out.embedPages(pages);
  pages.forEach((p, i) => {
    const { width, height } = p.getSize();
    const landscape = width > height;
    const [W, H] = landscape ? [ph, pw] : [pw, ph];
    const k = Math.min(W / width, H / height);
    const page = out.addPage([W, H]);
    page.drawPage(embedded[i], { x: 0, y: H - height * k, width: width * k, height: height * k });
  });
  return new Blob([(await out.save()) as BlobPart], { type: "application/pdf" });
}
