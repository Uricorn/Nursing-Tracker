import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ar } from "./locales/ar";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { he } from "./locales/he";
import { ru } from "./locales/ru";

const html = readFileSync("index.html", "utf8");
const body = html.slice(html.indexOf("<body")).replace(/<!--[\s\S]*?-->/g, "");
const norm = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Every user-visible English string: HTML text nodes, labels, and the ones built in code. */
const sources = new Set<string>();
// Titles of external source links stay exactly as published, so they are never translated.
const linkTitles = new Set<string>();
for (const m of body.matchAll(/<a\b[^>]*href="http[^"]*"[^>]*>([^<]+)<\/a/g))
  linkTitles.add(norm(m[1]));
for (const m of body.matchAll(/>([^<]+)</g))
  if (!linkTitles.has(norm(m[1]))) sources.add(norm(m[1]));
for (const m of body.matchAll(/(?:aria-label|placeholder)="([^"]+)"/g)) sources.add(m[1]);

// Strings with placeholders are built in code, so scan the code for them too.
for (const file of ["src/main.ts", "src/i18n.ts"]) {
  const code = readFileSync(file, "utf8");
  for (const m of code.matchAll(/\bt\("([^"]+)"/g)) sources.add(m[1]);
}
// Side names come from the data rather than a literal call.
sources.add("left");
sources.add("right");

// Digits, symbols and emoji need no translation.
const needsTranslation = [...sources].filter((s) => /[A-Za-z]{2}/.test(s));

describe.each([
  ["he", he],
  ["ar", ar],
  ["ru", ru],
  ["es", es],
  ["fr", fr],
])("%s translations", (_name, dict) => {
  it("covers every English string in the app", () => {
    expect(needsTranslation.filter((s) => !dict[s])).toEqual([]);
  });

  it("leaves external source titles in their original wording", () => {
    expect([...linkTitles].filter((k) => k in dict)).toEqual([]);
  });

  it("keeps the same {placeholders} as the English key", () => {
    for (const [en, tr] of Object.entries(dict)) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(ph(tr), en).toBe(ph(en));
    }
  });
});
