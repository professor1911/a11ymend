/**
 * Generates the raster icons from the same mark as app/icon.svg and the navbar logo:
 *   app/favicon.ico    16, 32 and 48 px, for browsers and bookmarks that don't use SVG
 *   app/apple-icon.png 180 px, for iOS home screens
 * Raster icons can't follow light/dark mode, so they use the dark theme: light bars and
 * a green tick on the dark background, as in the dark navbar.
 * Usage: node scripts/build-icons.ts   (re-run after changing the mark)
 */
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { chromium } from "playwright";

const BG = "#0d1117";
const FG = "#c9d1d9";
const ACCENT = "#7ee787";

const svg = (size: number, padding: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"
  viewBox="${-padding} ${-padding} ${24 + 2 * padding} ${24 + 2 * padding}">
  <rect x="${-padding}" y="${-padding}" width="${24 + 2 * padding}" height="${24 + 2 * padding}" fill="${BG}"/>
  <rect x="3" y="4" width="3" height="16" fill="${FG}"/>
  <rect x="9" y="4" width="3" height="16" fill="${FG}"/>
  <path d="M14.5 12.5 L17.5 15.5 L22 8.5" fill="none" stroke="${ACCENT}" stroke-width="3"
    stroke-linecap="square" stroke-linejoin="miter"/>
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();

/**
 * Draw the SVG on a canvas and read back raw RGBA pixels, then encode an RGBA PNG.
 * (Screenshots of an opaque image come out as RGB, which Next.js rejects inside .ico files.)
 */
async function png(size: number, padding: number): Promise<Buffer> {
  const rgba: number[] = await page.evaluate(
    async ({ markup, size }) => {
      const img = new Image(size, size);
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      ctx.drawImage(img, 0, 0, size, size);
      return Array.from(ctx.getImageData(0, 0, size, size).data);
    },
    { markup: svg(size, padding), size },
  );
  return encodePng(size, size, Buffer.from(rgba));
}

/** Minimal PNG encoder: 8-bit RGBA (colour type 6), no filtering. */
function encodePng(width: number, height: number, rgba: Buffer): Buffer {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8); // bit depth 8, RGBA, deflate, no filter, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** ICO container holding PNG images (supported by every current browser). */
function ico(images: { size: number; data: Buffer }[]): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); // colour planes
    e.writeUInt16LE(32, 6); // bits per pixel
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

const sizes = [16, 32, 48];
// One at a time: all sizes share one page, so rendering in parallel would mix them up.
const images: { size: number; data: Buffer }[] = [];
for (const size of sizes) images.push({ size, data: await png(size, 0) });
const favicon = ico(images);
writeFileSync(new URL("../app/favicon.ico", import.meta.url), favicon);
// iOS adds its own rounded mask, so give the mark some room.
writeFileSync(new URL("../app/apple-icon.png", import.meta.url), await png(180, 4));
await browser.close();
console.log(`wrote app/favicon.ico (${sizes.join("/")} px, ${favicon.length} bytes) and app/apple-icon.png (180 px)`);
