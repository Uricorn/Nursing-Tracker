// Dependency-free PNG icon generator: a lavender drop with a small heart.
// Run: npm run icons
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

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

// Shapes are in 512-unit space, drawn with 3x3 supersampling.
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

const layers = [
  roundRect(0, 0, 512, 512, 112, "#f3e9ff"),
  tri([256, 96], [152, 300], [360, 300], "#8b6fc9"),
  disc(256, 304, 104, "#8b6fc9"),
  tri([204, 344], [308, 344], [256, 392], "#ffd9c9"),
  disc(232, 330, 26, "#ffd9c9"),
  disc(280, 330, 26, "#ffd9c9"),
];

const SS = 3;

function pixel(x, y, scale) {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < SS; i++) {
    for (let j = 0; j < SS; j++) {
      const sx = (x + (i + 0.5) / SS) * scale;
      const sy = (y + (j + 0.5) / SS) * scale;
      let color = layers[0].color;
      for (const layer of layers) if (layer.hit(sx, sy)) color = layer.color;
      r += color[0];
      g += color[1];
      b += color[2];
    }
  }
  const n = SS * SS;
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n), 255];
}

function png(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const scale = 512 / size;
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, scale);
      const o = y * stride + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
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

for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), png(size));
  console.log(`public/icon-${size}.png`);
}
