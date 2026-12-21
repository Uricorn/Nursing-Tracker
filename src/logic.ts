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

export interface Data {
  feeds: Feed[];
  diapers: Diaper[];
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const emptyData = (): Data => ({ feeds: [], diapers: [] });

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

/** ms since the last feed ended. Null while nursing, or before the first feed. */
export function sinceLastFeed(list: Feed[], now: number): number | null {
  if (activeFeed(list)) return null;
  const last = lastFinishedFeed(list);
  return last && last.end !== null ? msSince(last.end, now) : null;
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

  let longestGapMs: number | null = null;
  for (let i = 1; i < recent.length; i++) {
    const gap = recent[i].start - recent[i - 1].start;
    if (longestGapMs === null || gap > longestGapMs) longestGapMs = gap;
  }

  const diapers = data.diapers.filter((d) => d.at >= since && d.at <= now);
  return {
    feeds: recent.length,
    nursingMs,
    avgMs,
    longestGapMs,
    diapers: diapers.length,
    wet: diapers.filter((d) => d.kind !== "dirty").length,
    dirty: diapers.filter((d) => d.kind !== "wet").length,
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

  return out;
}
