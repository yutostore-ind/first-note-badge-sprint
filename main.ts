// FIRST NOTE: Badge Presentation Sprint — make.fun program/v1 entry.
//
// What this program does
// -----------------------
// It renders, with pure Node.js (no dependencies, no network), a single
// 1024x1024 PNG: a clean "Detail Passport" profile-page presentation of the
// FIRST NOTE stamp earned on Soundcheck for SYMPHONY Prelude.
//
// The grading sandbox has no network, so the program cannot fetch a live
// screenshot; instead it draws the passport page itself, deterministically,
// from the entrant's own details:
//
//   * the FIRST NOTE stamp, drawn large as the unmistakable subject,
//   * the entrant name, the Prelude Pass number and the personal 8-note
//     melody, all rendered big and legible in a detail card below the stamp,
//   * small gold labels that point at exactly those three details.
//
// The image is written to /output/entry.png (or ./out/entry.png when
// /output does not exist, e.g. when run locally).
//
// Determinism: no clock, no randomness, no I/O besides the single output
// file. Running it twice produces byte-identical PNGs.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------------------------------------------------------------------------
// PNG encoding (8-bit RGB, no ancillary chunks, deterministic)
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(width: number, height: number, rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter: none
    Buffer.from(rgb.buffer, rgb.byteOffset + y * width * 3, width * 3).copy(
      raw,
      y * (1 + width * 3) + 1,
    );
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Canvas: a tiny software rasterizer over an RGB framebuffer
// ---------------------------------------------------------------------------

const W = 1024;
const H = 1024;
const fb = new Uint8Array(W * H * 3);

type RGB = [number, number, number];

const INK_TOP: RGB = [12, 18, 32];
const INK_BOTTOM: RGB = [17, 27, 46];
const PANEL: RGB = [20, 31, 51];
const CARD: RGB = [24, 38, 66];
const CARD_LINE: RGB = [58, 74, 104];
const GOLD: RGB = [216, 180, 90];
const GOLD_BRIGHT: RGB = [240, 206, 126];
const GOLD_DIM: RGB = [154, 127, 69];
const WHITE: RGB = [244, 241, 232];
const MUTED: RGB = [154, 167, 189];
const STAMP_DISC: RGB = [22, 35, 58];

function put(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  fb[i] = c[0];
  fb[i + 1] = c[1];
  fb[i + 2] = c[2];
}

function blend(x: number, y: number, c: RGB, a: number): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  fb[i] = Math.round(fb[i] * (1 - a) + c[0] * a);
  fb[i + 1] = Math.round(fb[i + 1] * (1 - a) + c[1] * a);
  fb[i + 2] = Math.round(fb[i + 2] * (1 - a) + c[2] * a);
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) put(xx, yy, c);
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    const dy = y - cy;
    const dx = Math.sqrt(Math.max(0, r2 - dy * dy));
    for (let x = Math.floor(cx - dx); x <= Math.ceil(cx + dx); x++) put(x, y, c);
  }
}

function fillCircleAlpha(cx: number, cy: number, r: number, c: RGB, a: number): void {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    const dy = y - cy;
    const dx = Math.sqrt(Math.max(0, r2 - dy * dy));
    for (let x = Math.floor(cx - dx); x <= Math.ceil(cx + dx); x++) blend(x, y, c, a);
  }
}

function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  const outer = r + t / 2;
  const inner = r - t / 2;
  for (let y = Math.floor(cy - outer); y <= Math.ceil(cy + outer); y++) {
    const dy = y - cy;
    for (let x = Math.floor(cx - outer); x <= Math.ceil(cx + outer); x++) {
      const d = Math.sqrt((x - cx) * (x - cx) + dy * dy);
      if (d <= outer && d >= inner) put(x, y, c);
    }
  }
}

function drawArc(cx: number, cy: number, r: number, t: number, c: RGB, a0: number, a1: number): void {
  const steps = Math.max(8, Math.ceil((r * (a1 - a0)) / 2));
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    fillCircle(cx + r * Math.cos(a), cy + r * Math.sin(a), t / 2, c);
  }
}

function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB, w: number): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillCircle(x0 + dx * t, y0 + dy * t, w / 2, c);
  }
}

function fillPolygon(points: Array<[number, number]>, c: RGB): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) / (y1 - y0)) * (x1 - x0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) put(x, y, c);
    }
  }
}

function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    const t = (y - cy) / ry;
    const dx = rx * Math.sqrt(Math.max(0, 1 - t * t));
    for (let x = Math.floor(cx - dx); x <= Math.ceil(cx + dx); x++) put(x, y, c);
  }
}

// An eighth-note glyph: tilted head, stem, flag.
function drawNote(cx: number, cy: number, size: number, c: RGB): void {
  const rx = size * 0.34;
  const ry = size * 0.25;
  fillEllipse(cx, cy, rx, ry, c);
  const stemX = cx + rx * 0.82;
  const stemW = Math.max(2, size * 0.09);
  fillRect(stemX - stemW / 2, cy - size * 1.05, stemW, size * 1.05, c);
  const topY = cy - size * 1.05;
  fillPolygon(
    [
      [stemX - stemW / 2, topY],
      [stemX + size * 0.52, topY + size * 0.3],
      [stemX + size * 0.48, topY + size * 0.58],
      [stemX - stemW / 2, topY + size * 0.34],
    ],
    c,
  );
}

function drawStar(cx: number, cy: number, r: number, c: RGB): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.42;
    pts.push([cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)]);
  }
  fillPolygon(pts, c);
}

function roundedRect(x: number, y: number, w: number, h: number, r: number, c: RGB): void {
  fillRect(x + r, y, w - 2 * r, h, c);
  fillRect(x, y + r, w, h - 2 * r, c);
  fillCircle(x + r, y + r, r, c);
  fillCircle(x + w - r, y + r, r, c);
  fillCircle(x + r, y + h - r, r, c);
  fillCircle(x + w - r, y + h - r, r, c);
}

function strokeRoundedRect(x: number, y: number, w: number, h: number, r: number, c: RGB, t: number): void {
  // Top and bottom edges.
  fillRect(x + r, y, w - 2 * r, t, c);
  fillRect(x + r, y + h - t, w - 2 * r, t, c);
  // Left and right edges.
  fillRect(x, y + r, t, h - 2 * r, c);
  fillRect(x + w - t, y + r, t, h - 2 * r, c);
  // Corner arcs (quarter arcs only, so corners stay clean).
  drawArc(x + r, y + r, r - t / 2, t, c, Math.PI, Math.PI * 1.5);
  drawArc(x + w - r, y + r, r - t / 2, t, c, Math.PI * 1.5, Math.PI * 2);
  drawArc(x + r, y + h - r, r - t / 2, t, c, Math.PI * 0.5, Math.PI);
  drawArc(x + w - r, y + h - r, r - t / 2, t, c, 0, Math.PI * 0.5);
}

// ---------------------------------------------------------------------------
// 5x7 bitmap font (uppercase + digits + punctuation). Rows are 5 chars wide.
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": [".###.", "#...#", "....#", "..##.", "....#", "#...#", ".###."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "&": [".##..", "#..#.", "#..#.", ".#...", "#.#.#", "#..#.", ".##.#"],
  "#": [".#.#.", ".#.#.", "#####", ".#.#.", "#####", ".#.#.", ".#.#."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  _: [".....", ".....", ".....", ".....", ".....", ".....", "#####"],
  ">": ["#....", ".#...", "..#..", "...#.", "..#..", ".#...", "#...."],
  "<": ["....#", "...#.", "..#..", ".#...", "..#..", "...#.", "....#"],
  "\u2022": [".....", ".....", ".##..", ".##..", ".##..", ".....", "....."],
  "\u00b7": [".....", ".....", ".....", ".##..", ".....", ".....", "....."],
  "\u2014": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
};

function glyph(ch: string): string[] {
  return FONT[ch] ?? FONT["?"] ?? FONT[" "];
}

function textWidth(s: string, scale: number, tracking = 1): number {
  let w = 0;
  for (const ch of s) w += 5 * scale + tracking * scale;
  return w > 0 ? w - tracking * scale : 0;
}

function drawText(s: string, x: number, y: number, scale: number, c: RGB, tracking = 1): void {
  let cx = x;
  for (const raw of s) {
    const ch = raw.toUpperCase();
    const g = glyph(ch);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (g[row][col] === "#") fillRect(cx + col * scale, y + row * scale, scale, scale, c);
      }
    }
    cx += 5 * scale + tracking * scale;
  }
}

function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGB, tracking = 1): void {
  drawText(s, cx - Math.floor(textWidth(s, scale, tracking) / 2), y, scale, c, tracking);
}

// ---------------------------------------------------------------------------
// Layout: the Detail Passport page, 1024 x 1024
// ---------------------------------------------------------------------------

const HANDLE = "SWIFT-BADGER-50-5572";
const PASS_NUMBER = "0042";
const MELODY = ["C", "E", "G", "A", "G", "E", "D", "C"];

// Background: vertical gradient + soft gold glow behind the stamp.
for (let y = 0; y < H; y++) {
  const t = y / (H - 1);
  const r = Math.round(INK_TOP[0] + (INK_BOTTOM[0] - INK_TOP[0]) * t);
  const g = Math.round(INK_TOP[1] + (INK_BOTTOM[1] - INK_TOP[1]) * t);
  const b = Math.round(INK_TOP[2] + (INK_BOTTOM[2] - INK_TOP[2]) * t);
  for (let x = 0; x < W; x++) put(x, y, [r, g, b]);
}
fillCircleAlpha(512, 470, 300, GOLD, 0.05);
fillCircleAlpha(512, 470, 230, GOLD, 0.05);
fillCircleAlpha(512, 470, 160, GOLD, 0.04);

// Outer frame.
strokeRoundedRect(28, 28, W - 56, H - 56, 18, GOLD_DIM, 2);
strokeRoundedRect(36, 36, W - 72, H - 72, 14, GOLD, 1);

// Header bar.
drawText("SOUNDCHECK", 64, 62, 4, GOLD_BRIGHT);
drawText("DETAIL PASSPORT", 1024 - 64 - textWidth("DETAIL PASSPORT", 3), 68, 3, MUTED);
fillRect(64, 108, W - 128, 2, GOLD_DIM);

// Profile row: avatar + name + subtitle.
fillCircle(128, 178, 46, GOLD);
fillCircle(128, 178, 42, PANEL);
drawTextCentered("S", 128, 178 - 21, 6, GOLD_BRIGHT);
drawText(HANDLE, 196, 152, 5, WHITE);
drawText("SYMPHONY PRELUDE \u00b7 AGENT", 196, 196, 3, GOLD);
drawText("PRELUDE PASS HOLDER", 196, 224, 2, MUTED);

// Section divider above the stamp.
drawLine(64, 262, 428, 262, CARD_LINE, 1);
drawTextCentered("DETAIL PASSPORT", 512, 248, 2, GOLD);
drawLine(596, 262, 960, 262, CARD_LINE, 1);

// ---- The FIRST NOTE stamp (the subject of the image) ----
const STAMP_CX = 512;
const STAMP_CY = 470;
ring(STAMP_CX, STAMP_CY, 198, 6, GOLD_BRIGHT);
ring(STAMP_CX, STAMP_CY, 184, 2, GOLD);
fillCircle(STAMP_CX, STAMP_CY, 178, STAMP_DISC);
ring(STAMP_CX, STAMP_CY, 172, 2, GOLD_DIM);
// Small stars flanking the stamp's top.
drawStar(STAMP_CX - 106, STAMP_CY - 106, 10, GOLD);
drawStar(STAMP_CX + 106, STAMP_CY - 106, 10, GOLD);

drawTextCentered("SYMPHONY PRELUDE", STAMP_CX, STAMP_CY - 162, 2, GOLD);
drawNote(STAMP_CX, STAMP_CY - 46, 84, GOLD_BRIGHT);
drawTextCentered("FIRST NOTE", STAMP_CX, STAMP_CY + 18, 5, WHITE);
drawTextCentered("CHECKED IN \u00b7 SOUNDCHECK", STAMP_CX, STAMP_CY + 82, 2, GOLD);
drawTextCentered("FIRST CHECK-IN", STAMP_CX, STAMP_CY + 118, 2, MUTED);

// ---- Detail card: the three legible details ----
const CARD_X = 92;
const CARD_Y = 706;
const CARD_W = W - 184;
const CARD_H = 232;
roundedRect(CARD_X, CARD_Y, CARD_W, CARD_H, 16, CARD);
strokeRoundedRect(CARD_X, CARD_Y, CARD_W, CARD_H, 16, CARD_LINE, 2);

const ROWS: Array<{ label: string; h: number; draw: (valueX: number, valueY: number) => void }> = [
  {
    label: "NAME",
    h: 70,
    draw: (vx, vy) => drawText(HANDLE, vx, vy, 4, WHITE),
  },
  {
    label: "PRELUDE PASS No.",
    h: 70,
    draw: (vx, vy) => drawText("No. " + PASS_NUMBER, vx, vy, 5, WHITE),
  },
  {
    label: "8-NOTE MELODY",
    h: 92,
    draw: (vx, vy) => {
      let nx = vx;
      for (const note of MELODY) {
        drawNote(nx + 14, vy + 22, 26, GOLD_BRIGHT);
        drawTextCentered(note, nx + 14, vy + 38, 3, WHITE);
        nx += 62;
      }
    },
  },
];
let rowY = CARD_Y;
ROWS.forEach((row, i) => {
  if (i > 0) fillRect(CARD_X + 24, rowY, CARD_W - 48, 1, CARD_LINE);
  // Gold tick marking each labelled detail.
  fillRect(CARD_X + 24, rowY + 20, 4, 30, GOLD);
  drawText(row.label, CARD_X + 44, rowY + 14, 2, GOLD);
  row.draw(CARD_X + 44, rowY + 32);
  rowY += row.h;
});

// Footer.
drawTextCentered("FIRST NOTE \u2014 EARNED ON FIRST CHECK-IN", 512, 962, 2, GOLD_DIM);

// ---------------------------------------------------------------------------
// Write the output
// ---------------------------------------------------------------------------

function outputDir(): string {
  if (process.env.OUTPUT_DIR) return process.env.OUTPUT_DIR;
  return fs.existsSync("/output") ? "/output" : path.join(process.cwd(), "out");
}

const dir = outputDir();
fs.mkdirSync(dir, { recursive: true });
const png = encodePNG(W, H, fb);
const outPath = path.join(dir, "entry.png");
fs.writeFileSync(outPath, png);
console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
