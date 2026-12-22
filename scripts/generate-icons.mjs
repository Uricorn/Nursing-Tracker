// Web and PWA icons: a lavender drop with a small heart, drawn by icon-art.mjs.
// Run: npm run icons
import { writeFileSync } from "node:fs";
import { renderIcon } from "./icon-art.mjs";

for (const size of [192, 512]) {
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), renderIcon({ size }));
  console.log(`public/icon-${size}.png`);
}
