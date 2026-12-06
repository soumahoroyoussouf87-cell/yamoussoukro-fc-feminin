import QRCode from "qrcode";

/** Lien vidéo d'une action : lien cliquable à l'écran + QR code (lisible à l'impression et sur l'export JPEG). */
export async function VideoQr({ url, label = "Voir la vidéo", size = 64 }: { url: string; label?: string; size?: number }) {
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1a3a", light: "#ffffff" } });
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-[10px] font-semibold text-[#0b3d91] underline" title={url}>
      <span aria-hidden className="block shrink-0 bg-white p-0.5" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg.replace("<svg", `<svg width="${size - 4}" height="${size - 4}"`) }} />
      <span>{label}</span>
    </a>
  );
}
