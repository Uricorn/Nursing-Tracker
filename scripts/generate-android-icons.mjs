// Android launcher icons from the app's own artwork. The Android project is
// generated fresh by `cap add android`, which brings Capacitor's default logo,
// so this runs right after it (npm run android:add) and replaces the icons.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { LAVENDER, renderIcon } from "./icon-art.mjs";

const res = new URL("../android/app/src/main/res/", import.meta.url);
if (!existsSync(res)) {
  throw new Error(
    "No android/ project yet: run `cap add android` first (npm run android:add does).",
  );
}

// Legacy icon size, then the adaptive foreground's size (108dp at each density).
const DENSITIES = [
  ["mdpi", 48, 108],
  ["hdpi", 72, 162],
  ["xhdpi", 96, 216],
  ["xxhdpi", 144, 324],
  ["xxxhdpi", 192, 432],
];

for (const [density, legacy, adaptive] of DENSITIES) {
  const dir = new URL(`mipmap-${density}/`, res);
  writeFileSync(new URL("ic_launcher.png", dir), renderIcon({ size: legacy, shape: "rounded" }));
  writeFileSync(
    new URL("ic_launcher_round.png", dir),
    renderIcon({ size: legacy, shape: "circle", artScale: 0.78 }),
  );
  // The adaptive foreground sits inside the launcher's safe zone.
  writeFileSync(
    new URL("ic_launcher_foreground.png", dir),
    renderIcon({ size: adaptive, shape: "none", artScale: 0.72 }),
  );
}

// The adaptive icon paints this colour behind the foreground.
const background = new URL("values/ic_launcher_background.xml", res);
writeFileSync(background, readFileSync(background, "utf8").replace(/#[0-9A-Fa-f]{6,8}/, LAVENDER));

console.log("android launcher icons written from the app artwork");
