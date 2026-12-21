import { describe, expect, it } from "vitest";
import { emptyData, type Data } from "./logic";
import { LINK_LIMIT, codeFromHash, decodeCode, encodeCode, mergeData, shareLink } from "./share";

const NOW = 1_700_000_000_000;
const HOUR = 3_600_000;

const feed = (id: string, start: number, note?: string) => ({
  id,
  start,
  end: start + 20 * 60_000,
  side: "left" as const,
  sideStart: null,
  leftMs: 12 * 60_000,
  rightMs: 8 * 60_000,
  ...(note ? { note } : {}),
});

const sample = (): Data => ({
  feeds: [feed("f1", NOW - 3 * HOUR), feed("f2", NOW - HOUR, "עייפה, אכלה טוב")],
  diapers: [
    { id: "d1", at: NOW - 2 * HOUR, kind: "wet" },
    { id: "d2", at: NOW - 90 * 60_000, kind: "both" },
  ],
  bottles: [{ id: "b1", at: NOW - 2 * HOUR, ml: 120, kind: "formula" }],
  pumps: [
    { id: "p1", start: NOW - 5 * HOUR, end: NOW - 5 * HOUR + 15 * 60_000, side: "both", ml: 90 },
  ],
});

describe("a share link", () => {
  const base = "https://example.test/nursing/";

  it("carries the code after the #, and gives it back", () => {
    const code = encodeCode(sample());
    const link = shareLink(code, base) ?? "";
    expect(link.startsWith(`${base}#import=NT1:`)).toBe(true);
    expect(codeFromHash(link.slice(base.length))).toBe(code);
    expect(decodeCode(codeFromHash(link.slice(base.length)) ?? "")?.feeds).toHaveLength(2);
  });

  it("replaces an older hash instead of stacking one on it", () => {
    expect(shareLink("NT1:abc", `${base}#import=NT1:old`)).toBe(`${base}#import=NT1:abc`);
  });

  it("finds no code in a plain link", () => {
    expect(codeFromHash("")).toBeNull();
    expect(codeFromHash("#today")).toBeNull();
    expect(codeFromHash("#import=")).toBeNull();
  });

  it("keeps a day of entries under the length a chat app will send", () => {
    // A busy day: 8 feeds, 8 diapers and 3 bottles, as long ids and timestamps make them.
    const data = emptyData();
    for (let i = 0; i < 8; i += 1) {
      const start = NOW - (i + 1) * HOUR;
      data.feeds.push({ ...feed(`feed-${i}-${NOW}`, start), end: start + 20 * 60_000 });
      data.diapers.push({ id: `diaper-${i}-${NOW}`, at: start, kind: "wet" });
    }
    for (let i = 0; i < 3; i += 1) {
      data.bottles.push({ id: `bottle-${i}-${NOW}`, at: NOW - i * HOUR, ml: 120, kind: "formula" });
    }
    const link = shareLink(encodeCode(data), base);
    expect(link).not.toBeNull();
    expect((link ?? "").length).toBeLessThan(LINK_LIMIT);
  });

  it("gives no link when the log is too big to send as one", () => {
    // A fortnight at the same pace is past what a chat app keeps whole.
    const data = emptyData();
    for (let i = 0; i < 112; i += 1) {
      const start = NOW - (i + 1) * HOUR;
      data.feeds.push({ ...feed(`feed-${i}-${NOW}`, start), end: start + 20 * 60_000 });
      data.diapers.push({ id: `diaper-${i}-${NOW}`, at: start, kind: "wet" });
    }
    expect(shareLink(encodeCode(data), base)).toBeNull();
  });
});

describe("the share code", () => {
  it("carries every kind of entry back unchanged", () => {
    const data = sample();
    const incoming = decodeCode(encodeCode(data));
    expect(incoming).not.toBeNull();
    expect(incoming?.feeds).toEqual(data.feeds);
    expect(incoming?.diapers).toEqual(data.diapers);
    expect(incoming?.bottles).toEqual(data.bottles);
    expect(incoming?.pumps).toEqual(data.pumps);
  });

  it("survives being pasted with spaces and a line break around it", () => {
    const code = encodeCode(sample());
    const messy = `הנה הקוד:\n${code.slice(0, 40)} ${code.slice(40)}\n`;
    expect(decodeCode(messy)?.feeds).toHaveLength(2);
  });

  it("only carries entries since the chosen time", () => {
    const incoming = decodeCode(encodeCode(sample(), NOW - 2 * HOUR));
    expect(incoming?.feeds.map((f) => f.id)).toEqual(["f2"]);
    expect(incoming?.bottles).toHaveLength(1);
    expect(incoming?.pumps).toHaveLength(0);
  });

  it("leaves a feed or a pump that is still running on its own phone", () => {
    const data = sample();
    data.feeds.push({ ...feed("running", NOW), end: null });
    data.pumps.push({ id: "p-running", start: NOW, end: null, side: "left", ml: null });
    const incoming = decodeCode(encodeCode(data));
    expect(incoming?.feeds.some((f) => f.id === "running")).toBe(false);
    expect(incoming?.pumps.some((p) => p.id === "p-running")).toBe(false);
  });

  it("refuses anything that is not a code", () => {
    expect(decodeCode("")).toBeNull();
    expect(decodeCode("just a text message")).toBeNull();
    expect(decodeCode("NT1:not-base64-$$$")).toBeNull();
    expect(decodeCode("NT1:" + btoa("[]"))).toBeNull();
  });
});

describe("merging a code", () => {
  it("adds the entries it does not have, and nothing twice", () => {
    const mine = sample();
    const theirs = decodeCode(encodeCode(sample()))!;
    theirs.diapers.push({ id: "d3", at: NOW, kind: "dirty" });

    const once = mergeData(mine, theirs);
    expect(once.added).toBe(1);
    expect(once.data.diapers.map((d) => d.id).sort()).toEqual(["d1", "d2", "d3"]);

    const twice = mergeData(once.data, theirs);
    expect(twice.added).toBe(0);
    expect(twice.data.diapers).toHaveLength(3);
  });

  it("keeps an entry the other phone deleted from coming back", () => {
    const mine = sample();
    const theirs = decodeCode(encodeCode(sample()))!;
    theirs.deleted = ["d1"];

    const merged = mergeData(mine, theirs);
    expect(merged.data.diapers.map((d) => d.id)).toEqual(["d2"]);
    // And the deletion travels on in the next code this phone sends.
    expect(merged.data.deleted).toContain("d1");
  });

  it("does not re-add an entry this phone deleted", () => {
    const mine = sample();
    mine.deleted = ["b1"];
    const merged = mergeData(mine, decodeCode(encodeCode(sample()))!);
    expect(merged.added).toBe(0);
    expect(merged.data.bottles).toHaveLength(0);
  });

  it("leaves an empty log empty when the code holds nothing new", () => {
    const merged = mergeData(emptyData(), decodeCode(encodeCode(emptyData()))!);
    expect(merged.added).toBe(0);
    expect(merged.data.feeds).toHaveLength(0);
  });
});
