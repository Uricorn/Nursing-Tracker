// The app's artwork — a lavender drop with a small heart — drawn in a 512-unit
// square with 3x3 supersampling. Both the web icons (scripts/generate-icons.mjs)
// and the Android launcher icons (scripts/generate-android-icons.mjs) render
// from here, so the logo has one source.
import { deflateSync } from "node:zlib";

export const LAVENDER = "#f3e9ff";
const PURPLE = "#8b6fc9";
const PEACH = "#ffd9c9";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

const disc = (cx, cy, r, color) => ({
  color: hex(color),
  hit: (x, y) => Math.hypot(x - cx, y - cy) <= r,
});

const roundRect = (x0, y0, x1, y1, r, color) => ({
  color: hex(color),
  hit: (x, y) => {
    if (x < x0 || x > x1 || y < y0 || y > y1) return false;
    const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
    const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
    return Math.hypot(dx, dy) <= r;
  },
});

const tri = (a, b, c, color) => {
  const side = (p, q, r) => (p[0] - r[0]) * (q[1] - r[1]) - (q[0] - r[0]) * (p[1] - r[1]);
  return {
    color: hex(color),
    hit: (x, y) => {
      const p = [x, y];
      const d1 = side(p, a, b);
      const d2 = side(p, b, c);
      const d3 = side(p, c, a);
      const neg = d1 < 0 || d2 < 0 || d3 < 0;
      const pos = d1 > 0 || d2 > 0 || d3 > 0;
      return !(neg && pos);
    },
  };
};

/** The drop and the heart, without a background. */
const ART = [
  tri([256, 96], [152, 300], [360, 300], PURPLE),
  disc(256, 304, 104, PURPLE),
  tri([204, 344], [308, 344], [256, 392], PEACH),
  disc(232, 330, 26, PEACH),
  disc(280, 330, 26, PEACH),
];

// Shrink the art about the middle of the square, for the launcher's safe zone.
const scaled = (layer, s) => ({
  color: layer.color,
  hit: (x, y) => layer.hit((x - 256) / s + 256, (y - 256) / s + 256),
});

function crc32(buf) {
  let c,
    crc = ~0;
  for (const b of buf) {
    c = (crc ^ b) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}

const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

const SS = 3;

/**
 * Render one icon as a PNG.
 * shape: "square" (an opaque lavender field), "rounded" (the field with rounded
 * corners and transparent outside), "circle" (a lavender disc), or "none" (the
 * art alone on transparency, for an adaptive icon's foreground).
 */
export function renderIcon({ size, shape = "square", artScale = 1 }) {
  const layers = [];
  // A square icon keeps its corners filled, so the app's PWA icons stay opaque.
  const base = shape === "square" ? hex(LAVENDER) : null;
  if (shape === "square" || shape === "rounded") {
    layers.push(roundRect(0, 0, 512, 512, 112, LAVENDER));
  } else if (shape === "circle") {
    layers.push(disc(256, 256, 256, LAVENDER));
  }
  layers.push(...(artScale === 1 ? ART : ART.map((layer) => scaled(layer, artScale))));

  const scale = 512 / size;
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let covered = 0;
      for (let i = 0; i < SS; i++) {
        for (let j = 0; j < SS; j++) {
          const sx = (x + (i + 0.5) / SS) * scale;
          const sy = (y + (j + 0.5) / SS) * scale;
          let color = base;
          for (const layer of layers) if (layer.hit(sx, sy)) color = layer.color;
          if (!color) continue;
          r += color[0];
          g += color[1];
          b += color[2];
          covered++;
        }
      }
      const o = y * stride + 1 + x * 4;
      if (covered) {
        raw[o] = Math.round(r / covered);
        raw[o + 1] = Math.round(g / covered);
        raw[o + 2] = Math.round(b / covered);
        raw[o + 3] = Math.round((255 * covered) / (SS * SS));
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
