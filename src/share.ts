/** CSV, the JSON backup, and the short code two phones trade to share entries. */
import {
  MINUTE,
  feedMs,
  pumpMs,
  type Bottle,
  type BottleKind,
  type Data,
  type Diaper,
  type DiaperKind,
  type Feed,
  type Pump,
  type PumpSide,
  type Side,
} from "./logic";

export const BACKUP_APP = "nursing-tracker";

const KINDS: Record<DiaperKind, string> = {
  wet: "Wet",
  dirty: "Dirty",
  both: "Wet and dirty",
};

export function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Revoking straight away can cancel the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const cell = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

/** One row per feed and per diaper, with a header row for a spreadsheet. */
export function toCsv(data: Data, locale: string, now = Date.now()): string {
  const time = (ms: number) =>
    new Date(ms).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  const date = (ms: number) =>
    new Date(ms).toLocaleDateString(locale, { year: "numeric", month: "2-digit", day: "2-digit" });
  const rows: (string | number)[][] = [
    ["Kind", "Date", "Start", "End", "Minutes", "Left", "Right", "Amount (ml)", "Note"],
  ];
  for (const f of [...data.feeds].sort((a, b) => a.start - b.start)) {
    rows.push([
      "Feed",
      date(f.start),
      time(f.start),
      f.end === null ? "" : time(f.end),
      f.end === null ? "" : Math.round(feedMs(f, now) / MINUTE),
      Math.round(f.leftMs / MINUTE),
      Math.round(f.rightMs / MINUTE),
      "",
      f.note ?? "",
    ]);
  }
  for (const b of [...data.bottles].sort((a, b) => a.at - b.at)) {
    rows.push([
      b.kind === "formula" ? "Bottle (formula)" : "Bottle (expressed)",
      date(b.at),
      time(b.at),
      "",
      "",
      "",
      "",
      b.ml,
      "",
    ]);
  }
  for (const p of [...data.pumps].sort((a, b) => a.start - b.start)) {
    rows.push([
      "Pump",
      date(p.start),
      time(p.start),
      p.end === null ? "" : time(p.end),
      p.end === null ? "" : Math.round(pumpMs(p, now) / MINUTE),
      "",
      "",
      p.ml ?? "",
      p.side === "both" ? "Both sides" : p.side === "left" ? "Left" : "Right",
    ]);
  }
  for (const d of data.diapers) {
    rows.push([KINDS[d.kind], date(d.at), time(d.at), "", "", "", "", "", ""]);
  }
  return rows.map((r) => r.map(cell).join(",")).join("\n");
}

export function backupJson(data: Data): string {
  return JSON.stringify(
    { app: BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), ...data },
    null,
    2,
  );
}

/*
 * A short code two phones trade over a text message. It holds only entries, never
 * anything about the device or the parent, and it is not encrypted: whoever reads
 * the message can read the log, so it belongs in a private message.
 */

export const CODE_HEAD = "NT1:";

/** Past this a link gets cut by some chat and mail apps, so the code is sent instead. */
export const LINK_LIMIT = 2000;

const SIDES: Side[] = ["left", "right"];
const PUMP_SIDES: PumpSide[] = ["left", "right", "both"];
const DIAPER_KINDS: DiaperKind[] = ["wet", "dirty", "both"];
const BOTTLE_KINDS: BottleKind[] = ["formula", "expressed"];

/** What one code carries, already parsed back into real entries. */
export interface Incoming {
  feeds: Feed[];
  diapers: Diaper[];
  bottles: Bottle[];
  pumps: Pump[];
  /** Entries deleted on the other phone, so a merge does not bring them back. */
  deleted: string[];
}

/** One entry as a row of values: short keys keep a day of entries in one message. */
type Row = (string | number | null)[];

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const id = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const standard = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(standard + "=".repeat((4 - (standard.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** Pack the entries since `since` into one line of text, with a prefix the paste box looks for. */
export function encodeCode(data: Data, since = 0): string {
  const feeds: Row[] = [];
  for (const feed of data.feeds) {
    // A feed still running belongs to the phone holding it, not to the other parent.
    if (feed.end === null || feed.start < since) continue;
    const row: Row = [
      feed.id,
      feed.start,
      feed.end,
      SIDES.indexOf(feed.side),
      Math.round(feed.leftMs),
      Math.round(feed.rightMs),
    ];
    if (feed.note) row.push(feed.note);
    feeds.push(row);
  }
  const diapers: Row[] = data.diapers
    .filter((d) => d.at >= since)
    .map((d) => [d.id, d.at, DIAPER_KINDS.indexOf(d.kind)]);
  const bottles: Row[] = data.bottles
    .filter((b) => b.at >= since)
    .map((b) => [b.id, b.at, b.ml, BOTTLE_KINDS.indexOf(b.kind)]);
  const pumps: Row[] = [];
  for (const pump of data.pumps) {
    if (pump.end === null || pump.start < since) continue;
    pumps.push([pump.id, pump.start, pump.end, PUMP_SIDES.indexOf(pump.side), pump.ml]);
  }

  const payload: Record<string, Row[] | string[]> = {};
  if (feeds.length) payload.f = feeds;
  if (diapers.length) payload.d = diapers;
  if (bottles.length) payload.b = bottles;
  if (pumps.length) payload.p = pumps;
  if (data.deleted?.length) payload.x = data.deleted;

  return CODE_HEAD + toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

/** Read a pasted code. Returns null when it is not one, or is damaged. */
export function decodeCode(raw: string): Incoming | null {
  const text = raw.replace(/\s+/g, "");
  const at = text.indexOf(CODE_HEAD);
  if (at < 0) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(fromBase64Url(text.slice(at + CODE_HEAD.length))));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const payload = parsed as Record<string, unknown>;
  const rows = (key: string): unknown[] => (Array.isArray(payload[key]) ? payload[key] : []);

  const feeds: Feed[] = [];
  for (const row of rows("f")) {
    if (!Array.isArray(row)) continue;
    const [fid, start, end, side, leftMs, rightMs, note] = row as Row;
    if (!id(fid) || !num(start) || !num(end) || end < start) continue;
    const feed: Feed = {
      id: fid,
      start,
      end,
      side: SIDES[num(side) ? Math.trunc(side) : 0] ?? "left",
      sideStart: null,
      leftMs: num(leftMs) ? Math.max(0, Math.round(leftMs)) : 0,
      rightMs: num(rightMs) ? Math.max(0, Math.round(rightMs)) : 0,
    };
    if (typeof note === "string" && note) feed.note = note.slice(0, 200);
    feeds.push(feed);
  }

  const diapers: Diaper[] = [];
  for (const row of rows("d")) {
    if (!Array.isArray(row)) continue;
    const [did, at, kind] = row as Row;
    if (!id(did) || !num(at) || !num(kind)) continue;
    const parsedKind = DIAPER_KINDS[Math.trunc(kind)];
    if (!parsedKind) continue;
    diapers.push({ id: did, at, kind: parsedKind });
  }

  const bottles: Bottle[] = [];
  for (const row of rows("b")) {
    if (!Array.isArray(row)) continue;
    const [bid, at, ml, kind] = row as Row;
    if (!id(bid) || !num(at) || !num(ml) || !num(kind)) continue;
    const parsedKind = BOTTLE_KINDS[Math.trunc(kind)];
    if (!parsedKind) continue;
    bottles.push({ id: bid, at, ml: Math.max(0, Math.round(ml)), kind: parsedKind });
  }

  const pumps: Pump[] = [];
  for (const row of rows("p")) {
    if (!Array.isArray(row)) continue;
    const [pid, start, end, side, ml] = row as Row;
    if (!id(pid) || !num(start) || !num(end) || end < start || !num(side)) continue;
    const parsedSide = PUMP_SIDES[Math.trunc(side)];
    if (!parsedSide) continue;
    pumps.push({
      id: pid,
      start,
      end,
      side: parsedSide,
      ml: num(ml) ? Math.max(0, Math.round(ml)) : null,
    });
  }

  const deleted = (Array.isArray(payload.x) ? payload.x : []).filter((v): v is string => id(v));

  return { feeds, diapers, bottles, pumps, deleted };
}

/**
 * A link that opens the app with the code after the #, so the code stays in the
 * message and never reaches a server. Null when it is longer than a chat app keeps.
 */
export function shareLink(code: string, base: string): string | null {
  const link = `${base.split("#")[0]}#import=${code}`;
  return link.length <= LINK_LIMIT ? link : null;
}

/** The code a link carries, or null when the link has none. */
export function codeFromHash(hash: string): string | null {
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("import");
  return code ? code : null;
}

/**
 * Add what the code carries and keep everything else. Entries already here are
 * skipped by id, and a deletion on either phone wins over the entry itself.
 */
export function mergeData(current: Data, incoming: Incoming): { data: Data; added: number } {
  const deleted = new Set([...(current.deleted ?? []), ...incoming.deleted]);
  let added = 0;

  const mergeList = <T extends { id: string }>(local: T[], fromPartner: T[]): T[] => {
    const kept = local.filter((entry) => !deleted.has(entry.id));
    const seen = new Set(kept.map((entry) => entry.id));
    for (const entry of fromPartner) {
      if (deleted.has(entry.id) || seen.has(entry.id)) continue;
      kept.push(entry);
      seen.add(entry.id);
      added += 1;
    }
    return kept;
  };

  return {
    data: {
      feeds: mergeList(current.feeds, incoming.feeds),
      diapers: mergeList(current.diapers, incoming.diapers),
      bottles: mergeList(current.bottles, incoming.bottles),
      pumps: mergeList(current.pumps, incoming.pumps),
      deleted: [...deleted],
    },
    added,
  };
}
