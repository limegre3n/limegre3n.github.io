/**
 * Printable QR code for the guest link (high error correction — survives small prints,
 * dim light and a monogram sticker over the middle).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import QRCode from 'qrcode';

/**
 * Render `url` as a PNG and/or SVG QR code (error correction H, 2-module margin).
 * @param {string} url
 * @param {{ pngPath?: string, svgPath?: string, size?: number }} opts  size = PNG width in px
 * @returns {Promise<{ pngPath: string|null, svgPath: string|null }>}
 */
export async function renderQr(url, { pngPath, svgPath, size = 1200 } = {}) {
  if (!pngPath && !svgPath) throw new Error('renderQr: give pngPath and/or svgPath');
  const opts = { errorCorrectionLevel: 'H', margin: 2 };
  if (pngPath) {
    await mkdir(dirname(pngPath), { recursive: true });
    await QRCode.toFile(pngPath, url, { ...opts, type: 'png', width: size });
  }
  if (svgPath) {
    await mkdir(dirname(svgPath), { recursive: true });
    await writeFile(svgPath, await QRCode.toString(url, { ...opts, type: 'svg' }));
  }
  return { pngPath: pngPath || null, svgPath: svgPath || null };
}
