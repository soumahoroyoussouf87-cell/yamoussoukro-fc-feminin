/**
 * Fiche de séance sur une seule page.
 * react-pdf ne sait pas « réduire pour tenir » : on met la fiche en page sur une feuille
 * virtuelle de taille 1/fit (plus grande pour réduire, plus petite pour agrandir et remplir
 * la page) jusqu'à ce qu'elle tienne sur une page, puis pdf-lib ramène
 * chaque page au format réel (A4/A3). Le PDF reste vectoriel (texte sélectionnable).
 */
import { PDFDocument } from "pdf-lib";

/**
 * Échelles essayées, de la plus grande à la plus petite. Au-dessus de 1, la fiche est
 * agrandie pour remplir la page ; en dessous, elle est réduite pour tenir sur une page
 * (choix du club : toujours une seule page).
 */
export const FIT_STEPS = [1.3, 1.24, 1.18, 1.12, 1.06, 1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6, 0.55, 0.5, 0.45, 0.4, 0.35, 0.3];

export async function countPages(blob: Blob) {
  const doc = await PDFDocument.load(await blob.arrayBuffer(), { updateMetadata: false });
  return doc.getPageCount();
}

/** Plus grande échelle qui fait tenir la fiche sur une page (recherche dichotomique). */
export async function findFit(render: (fit: number) => Promise<Blob>): Promise<{ fit: number; blob: Blob }> {
  let lo = 0;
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
  const offSize = pages.some((p) => { const { width, height } = p.getSize(); return Math.abs(Math.round(Math.min(width, height)) - pw) > 1; });
  if (!offSize) return blob;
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
