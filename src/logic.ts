/**
 * The nursing tracker's data and timing logic. No DOM, no storage: everything
 * here is a pure function of the data plus "now", so it can be unit tested.
 *
 * A feed records the time spent on each side separately. While a feed is
 * running, `sideStart` marks when the current side segment began; switching
 * sides banks that segment into `leftMs` / `rightMs`.
 */

export type Side = "left" | "right";

export interface Feed {
  id: string;
  /** Epoch ms when nursing began. */
  start: number;
  /** Epoch ms when nursing ended, or null while it is still running. */
  end: number | null;
  /** The side nursing now, or the side it ended on. */
  side: Side;
  /** Epoch ms when the current side segment began; null once the feed ended. */
  sideStart: number | null;
  /** Time banked on the left breast, in ms. */
  leftMs: number;
  /** Time banked on the right breast, in ms. */
  rightMs: number;
  /** Optional free-text note. */
  note?: string;
}

export type DiaperKind = "wet" | "dirty" | "both";

export interface Diaper {
  id: string;
  at: number;
  kind: DiaperKind;
}

export type BottleKind = "formula" | "expressed";

/** A bottle feed: what was in it, and how much. Amounts are always stored in ml. */
export interface Bottle {
  id: string;
  /** Epoch ms when the bottle was given. */
  at: number;
  /** Amount in ml. */
  ml: number;
  kind: BottleKind;
}

export type PumpSide = "left" | "right" | "both";

/** A pumping session, running while `end` is null. */
export interface Pump {
  id: string;
  start: number;
  end: number | null;
  side: PumpSide;
  /** Amount pumped, in ml, once the parent wrote it down. */
  ml: number | null;
}

export interface Data {
  feeds: Feed[];
  diapers: Diaper[];
  bottles: Bottle[];
  pumps: Pump[];
  /** Ids deleted here, so a merge from the other phone does not bring them back. */
  deleted?: string[];
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const emptyData = (): Data => ({ feeds: [], diapers: [], bottles: [], pumps: [] });

export const other = (side: Side): Side => (side === "left" ? "right" : "left");

const msSince = (since: number, now: number): number => Math.max(0, now - since);

export function startFeed(now: number, side: Side): Feed {
  return {
    id: crypto.randomUUID(),
    start: now,
    end: null,
    side,
    sideStart: now,
    leftMs: 0,
    rightMs: 0,
  };
}

/** Bank the segment still running into the totals. Never mutates. */
function bank(feed: Feed, now: number): Feed {
  if (feed.end !== null || feed.sideStart === null) return feed;
  const ms = msSince(feed.sideStart, now);
  return feed.side === "left"
    ? { ...feed, leftMs: feed.leftMs + ms }
    : { ...feed, rightMs: feed.rightMs + ms };
}

/** Switch to the other breast, keeping the time spent on the current one. */
export function switchSide(feed: Feed, now: number): Feed {
  if (feed.end !== null) return feed;
  return { ...bank(feed, now), side: other(feed.side), sideStart: Math.max(now, feed.start) };
}

/** Finish the feed, keeping the time spent on the current side. */
export function stopFeed(feed: Feed, now: number): Feed {
  if (feed.end !== null) return feed;
  return { ...bank(feed, now), end: Math.max(now, feed.start), sideStart: null };
}

/** Time spent on one side, including a segment that is still running. */
export function sideMs(feed: Feed, side: Side, now: number): number {
  const banked = side === "left" ? feed.leftMs : feed.rightMs;
  const sideStart = feed.end === null && feed.side === side ? feed.sideStart : null;
  return banked + (sideStart === null ? 0 : msSince(sideStart, now));
}

/** Total nursing time of a feed, including a segment that is still running. */
export const feedMs = (feed: Feed, now: number): number =>
  sideMs(feed, "left", now) + sideMs(feed, "right", now);

export const sortByStart = (list: Feed[]): Feed[] => [...list].sort((a, b) => a.start - b.start);

export const activeFeed = (list: Feed[]): Feed | undefined => list.find((f) => f.end === null);

export const finishedFeeds = (list: Feed[]): Feed[] =>
  sortByStart(list).filter((f) => f.end !== null);

export const lastFinishedFeed = (list: Feed[]): Feed | undefined => finishedFeeds(list).at(-1);

/** Alternate breasts: the next feed starts on the opposite side to the last one. */
export function suggestSide(list: Feed[]): Side {
  const last = lastFinishedFeed(list);
  return last ? other(last.side) : "left";
}

export const sortBottles = (list: Bottle[]): Bottle[] => [...list].sort((a, b) => a.at - b.at);

export const lastBottle = (list: Bottle[]): Bottle | undefined => sortBottles(list).at(-1);

export function startPump(now: number, side: PumpSide): Pump {
  return { id: crypto.randomUUID(), start: now, end: null, side, ml: null };
}

/** Finish a pump. Never mutates, and never shortens one that already ended. */
export function stopPump(pump: Pump, now: number): Pump {
  if (pump.end !== null) return pump;
  return { ...pump, end: Math.max(now, pump.start) };
}

/** Length of a pump, including one that is still running. */
export const pumpMs = (pump: Pump, now: number): number => msSince(pump.start, pump.end ?? now);

export const activePump = (list: Pump[]): Pump | undefined => list.find((p) => p.end === null);

export const finishedPumps = (list: Pump[]): Pump[] =>
  [...list].sort((a, b) => a.start - b.start).filter((p) => p.end !== null);

export const lastFinishedPump = (list: Pump[]): Pump | undefined => finishedPumps(list).at(-1);

/**
 * ms since the last feed ended. A bottle counts as a feed, so a mixed-fed baby
 * reads correctly. Null while nursing, or before the first feed.
 */
export function sinceLastFeed(data: Data, now: number): number | null {
  if (activeFeed(data.feeds)) return null;
  const last = lastFinishedFeed(data.feeds);
  const bottle = lastBottle(data.bottles);
  const ends = [last?.end ?? null, bottle?.at ?? null].filter((v): v is number => v !== null);
  if (ends.length === 0) return null;
  return msSince(Math.max(...ends), now);
}

export interface DayStats {
  /** Feeds started in the window. */
  feeds: number;
  /** Total nursing time in the window, in ms. */
  nursingMs: number;
  /** Average length of the finished feeds in the window, in ms. */
  avgMs: number | null;
  /** Longest gap between two feed starts in the window, in ms. */
  longestGapMs: number | null;
  /** Diaper changes in the window. */
  diapers: number;
  wet: number;
  dirty: number;
  /** Bottle feeds in the window. */
  bottles: number;
  /** Total bottle amount in the window, in ml. */
  bottleMl: number;
  /** Pump sessions in the window. */
  pumps: number;
  /** Total pumped amount in the window, in ml. */
  pumpMl: number;
}

/** What the "Today" tab shows: the last 24 hours by default. */
export function dayStats(data: Data, now: number, windowMs = DAY): DayStats {
  const since = now - windowMs;
  const recent = sortByStart(data.feeds.filter((f) => f.start >= since && f.start <= now));
  const nursingMs = recent.reduce((sum, f) => sum + feedMs(f, now), 0);
  const completed = recent.filter((f) => f.end !== null).map((f) => feedMs(f, now));
  const avgMs = completed.length
    ? Math.round(completed.reduce((a, b) => a + b, 0) / completed.length)
    : null;

  // Bottles count as feeds for the gap between feeds, so a bottle-fed baby reads correctly.
  const bottles = data.bottles.filter((b) => b.at >= since && b.at <= now);
  const starts = [...recent.map((f) => f.start), ...bottles.map((b) => b.at)].sort((a, b) => a - b);
  let longestGapMs: number | null = null;
  for (let i = 1; i < starts.length; i++) {
    const gap = starts[i] - starts[i - 1];
    if (longestGapMs === null || gap > longestGapMs) longestGapMs = gap;
  }

  const diapers = data.diapers.filter((d) => d.at >= since && d.at <= now);
  const pumps = data.pumps.filter((p) => p.start >= since && p.start <= now);
  return {
    feeds: recent.length,
    nursingMs,
    avgMs,
    longestGapMs,
    diapers: diapers.length,
    wet: diapers.filter((d) => d.kind !== "dirty").length,
    dirty: diapers.filter((d) => d.kind !== "wet").length,
    bottles: bottles.length,
    bottleMl: bottles.reduce((sum, b) => sum + b.ml, 0),
    pumps: pumps.length,
    pumpMl: pumps.reduce((sum, p) => sum + (p.ml ?? 0), 0),
  };
}

/** Format ms as m:ss (or h:mm:ss from one hour). Truncates, like a stopwatch. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const ss = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Format a longer span as "1h 20m" (or "45m"). Rounds down to the minute. */
export function formatSpan(ms: number): string {
  const total = Math.max(0, Math.floor(ms / MINUTE));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export type Units = "ml" | "oz";

export const ML_PER_OZ = 29.5735;

/** "120 ml" or "4.1 oz". Rounded: nobody reads a third decimal at 3 a.m. */
export function formatAmount(ml: number, units: Units): string {
  if (units === "ml") return `${Math.round(ml)} ml`;
  // One decimal, but "4 oz" rather than "4.0 oz".
  return `${Number((ml / ML_PER_OZ).toFixed(1))} oz`;
}

/** One press of the -/+ buttons: 10 ml, or half an ounce. */
export const amountStep = (units: Units): number =>
  units === "oz" ? Math.round(ML_PER_OZ / 2) : 10;

/**
 * The amount after pressing -/+ `steps` times, in the current unit's natural
 * step. Never below one step (a bottle of nothing is a typo) and never above
 * what `amountToMl` accepts.
 */
export function stepAmount(ml: number, units: Units, steps: number): number {
  const step = amountStep(units);
  return Math.max(step, Math.min(3000, Math.round(ml + steps * step)));
}

/** The stored ml as the text an amount input should show, in the current unit. */
export const amountToInput = (ml: number | null, units: Units): string =>
  ml === null ? "" : units === "oz" ? (ml / ML_PER_OZ).toFixed(1) : String(Math.round(ml));

/**
 * What the parent typed, in the current unit, as ml. Null when it is not a
 * plausible amount for a baby (or a pump), so a typo cannot be saved.
 */
export function amountToMl(value: string, units: Units): number | null {
  const text = value.trim().replace(",", ".");
  if (!text) return null;
  const n = Number(text);
  const max = units === "oz" ? 100 : 3000;
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(units === "oz" ? n * ML_PER_OZ : n);
}

/**
 * A feed that was logged without the timer (the quick sheet): the total is split
 * between the sides. A feed on both sides counts as ending on the right, so the
 * next feed is suggested on the left.
 */
export function manualFeed(start: number, end: number, side: Side | "both"): Feed {
  const total = Math.max(0, end - start);
  const leftMs = side === "right" ? 0 : side === "both" ? Math.round(total / 2) : total;
  return {
    id: crypto.randomUUID(),
    start,
    end,
    side: side === "left" ? "left" : "right",
    sideStart: null,
    leftMs,
    rightMs: Math.max(0, total - leftMs),
  };
}

/**
 * Rewrite a finished feed's times (the editor), keeping the left/right split in
 * proportion to the new length.
 */
export function retimeFeed(feed: Feed, start: number, end: number): Feed {
  const total = Math.max(0, end - start);
  const before = feed.leftMs + feed.rightMs;
  const leftMs = before > 0 ? Math.round((feed.leftMs / before) * total) : total;
  return { ...feed, start, end, sideStart: null, leftMs, rightMs: Math.max(0, total - leftMs) };
}

const isTime = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const isSide = (s: unknown): s is Side => s === "left" || s === "right";
const isKind = (k: unknown): k is DiaperKind => k === "wet" || k === "dirty" || k === "both";
const isBottleKind = (k: unknown): k is BottleKind => k === "formula" || k === "expressed";
const isPumpSide = (s: unknown): s is PumpSide => s === "left" || s === "right" || s === "both";
const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/**
 * Defensively parse stored JSON. Drops malformed rows, and keeps at most one
 * feed still running (the latest), so a broken write cannot strand the timer.
 */
export function parseStored(raw: string | null): Data {
  const out = emptyData();
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!isRec(parsed)) return out;

  const feeds: Feed[] = [];
  for (const item of Array.isArray(parsed.feeds) ? parsed.feeds : []) {
    if (!isRec(item)) continue;
    if (typeof item.id !== "string" || !isTime(item.start) || !isSide(item.side)) continue;
    const end = isTime(item.end) && item.end >= item.start ? item.end : null;
    const sideStart = end === null ? (isTime(item.sideStart) ? item.sideStart : item.start) : null;
    const feed: Feed = {
      id: item.id,
      start: item.start,
      end,
      side: item.side,
      sideStart,
      leftMs: isTime(item.leftMs) ? Math.max(0, item.leftMs) : 0,
      rightMs: isTime(item.rightMs) ? Math.max(0, item.rightMs) : 0,
    };
    if (typeof item.note === "string" && item.note) feed.note = item.note.slice(0, 200);
    feeds.push(feed);
  }
  const running = sortByStart(feeds.filter((f) => f.end === null));
  const keep = running.at(-1);
  out.feeds = feeds.filter((f) => f.end !== null || f === keep);

  for (const item of Array.isArray(parsed.diapers) ? parsed.diapers : []) {
    if (!isRec(item)) continue;
    if (typeof item.id !== "string" || !isTime(item.at) || !isKind(item.kind)) continue;
    out.diapers.push({ id: item.id, at: item.at, kind: item.kind });
  }
  out.diapers.sort((a, b) => a.at - b.at);

  for (const item of Array.isArray(parsed.bottles) ? parsed.bottles : []) {
    if (!isRec(item)) continue;
    if (typeof item.id !== "string" || !isTime(item.at) || !isTime(item.ml)) continue;
    if (!isBottleKind(item.kind)) continue;
    out.bottles.push({
      id: item.id,
      at: item.at,
      ml: Math.max(0, Math.round(item.ml)),
      kind: item.kind,
    });
  }
  out.bottles.sort((a, b) => a.at - b.at);

  const pumps: Pump[] = [];
  for (const item of Array.isArray(parsed.pumps) ? parsed.pumps : []) {
    if (!isRec(item)) continue;
    if (typeof item.id !== "string" || !isTime(item.start) || !isPumpSide(item.side)) continue;
    const end = isTime(item.end) && item.end >= item.start ? item.end : null;
    pumps.push({
      id: item.id,
      start: item.start,
      end,
      side: item.side,
      ml: isTime(item.ml) ? Math.max(0, Math.round(item.ml)) : null,
    });
  }
  // Like a feed: a broken write cannot strand the pump timer.
  const runningPumps = pumps.filter((p) => p.end === null).sort((a, b) => a.start - b.start);
  const keepPump = runningPumps.at(-1);
  out.pumps = pumps
    .filter((p) => p.end !== null || p === keepPump)
    .sort((a, b) => a.start - b.start);

  if (Array.isArray(parsed.deleted))
    out.deleted = parsed.deleted.filter((entry): entry is string => typeof entry === "string");

  return out;
}
