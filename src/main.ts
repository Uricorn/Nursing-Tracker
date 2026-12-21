import "./style.css";
import { initViews } from "./views";
import { getLocale, initI18n, t } from "./i18n";
import { showToast } from "./toast";
import { backupJson, download, toCsv } from "./share";
import { fromLocalInput, toLocalInput } from "./editor";
import {
  DAY,
  MINUTE,
  activeFeed,
  dayStats,
  feedMs,
  formatDuration,
  formatSpan,
  lastFinishedFeed,
  other,
  parseStored,
  retimeFeed,
  sideMs,
  sinceLastFeed,
  startFeed,
  stopFeed,
  suggestSide,
  switchSide,
  type Data,
  type Diaper,
  type DiaperKind,
  type Feed,
  type Side,
} from "./logic";

const KEY = "nursing-tracker:v1";
/** Ignore taps this soon after the last one (double taps). */
const DEBOUNCE_MS = 400;
/** A feed shorter than this is an accidental tap, and is dropped instead of logged. */
const MIN_FEED_MS = 5000;

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

let data: Data = parseStored(localStorage.getItem(KEY));
let lastTap = 0;
/** The feed open in the editor, or null when adding a missed one. */
let editing: Feed | null = null;

const clock = $("clock");
const label = $("state-label");
const sub = $("clock-sub");
const orb = $<HTMLButtonElement>("orb");
const switchBtn = $<HTMLButtonElement>("switch");
const otherBtn = $<HTMLButtonElement>("other-side");
const lastWhen = $("last-when");
const lastSides = $("last-sides");
const statFeeds = $("stat-feeds");
const statTime = $("stat-time");
const statGap = $("stat-gap");
const statDiapers = $("stat-diapers");
const diaperSplit = $("diaper-split");
const timeline = $<HTMLOListElement>("timeline");
const todayEmpty = $("today-empty");
const log = $("log");
const logEmpty = $("log-empty");
const editor = $<HTMLDialogElement>("editor");
const editorTitle = $("editor-title");
const editorForm = $<HTMLFormElement>("editor-form");
const edStart = $<HTMLInputElement>("ed-start");
const edEnd = $<HTMLInputElement>("ed-end");
const edNote = $<HTMLTextAreaElement>("ed-note");
const edSide = $<HTMLSelectElement>("ed-side");
const edSideLabel = $("ed-side-label");
const edError = $("ed-error");
const edDelete = $<HTMLButtonElement>("ed-delete");
const restoreFile = $<HTMLInputElement>("restore-file");

const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    showToast(t("Could not save. Storage may be full."));
  }
};

const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" });

const dayKey = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

const dayLabel = (ms: number): string => {
  const today = new Date();
  if (dayKey(ms) === dayKey(today.getTime())) return t("Today");
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (dayKey(ms) === dayKey(yesterday.getTime())) return t("Yesterday");
  return new Date(ms).toLocaleDateString(getLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

/** "Left 10m · Right 8m", the split of a feed. */
const sideSummary = (feed: Feed, now: number): string => {
  const part = (side: Side, name: string) =>
    t("{side} {time}", { side: name, time: formatDuration(sideMs(feed, side, now)) });
  return `${part("left", t("Left"))} · ${part("right", t("Right"))}`;
};

const diaperName = (kind: DiaperKind): string =>
  kind === "wet"
    ? t("Wet diaper")
    : kind === "dirty"
      ? t("Dirty diaper")
      : t("Wet and dirty diaper");

interface Entry {
  at: number;
  feed?: Feed;
  diaper?: Diaper;
}

/** Feeds and diapers between two times, newest first. */
function entries(from: number, to: number): Entry[] {
  const out: Entry[] = [];
  for (const feed of data.feeds)
    if (feed.start >= from && feed.start <= to) out.push({ at: feed.start, feed });
  for (const diaper of data.diapers)
    if (diaper.at >= from && diaper.at <= to) out.push({ at: diaper.at, diaper });
  return out.sort((a, b) => b.at - a.at);
}

let wakeLock: WakeLockSentinel | null = null;
async function holdScreen(on: boolean): Promise<void> {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
        if (activeFeed(data.feeds) && document.visibilityState === "visible") void holdScreen(true);
      });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    /* not supported or denied: ignore */
  }
}

function beginFeed(side: Side): void {
  const now = Date.now();
  if (now - lastTap < DEBOUNCE_MS || activeFeed(data.feeds)) return;
  lastTap = now;
  data.feeds.push(startFeed(now, side));
  save();
  renderAll();
  void holdScreen(true);
  navigator.vibrate?.(30);
}

function switchNow(): void {
  const current = activeFeed(data.feeds);
  if (!current) return;
  data.feeds = data.feeds.map((feed) => (feed === current ? switchSide(feed, Date.now()) : feed));
  save();
  renderAll();
  navigator.vibrate?.(20);
}

function finishNow(): void {
  const current = activeFeed(data.feeds);
  if (!current) return;
  const now = Date.now();
  const done = stopFeed(current, now);
  if (feedMs(done, now) < MIN_FEED_MS) {
    data.feeds = data.feeds.filter((feed) => feed !== current);
    showToast(t("That was too short to log."));
  } else {
    data.feeds = data.feeds.map((feed) => (feed === current ? done : feed));
    showToast(t("Feed saved."));
  }
  save();
  renderAll();
  void holdScreen(false);
  navigator.vibrate?.(30);
}

function logDiaper(kind: DiaperKind): void {
  data.diapers.push({ id: crypto.randomUUID(), at: Date.now(), kind });
  save();
  renderToday();
  renderLog();
  showToast(t("Logged: {kind}", { kind: diaperName(kind) }));
  navigator.vibrate?.(20);
}

/** The clock, the label and the big button: cheap enough to run every second. */
function renderFeed(): void {
  const now = Date.now();
  const current = activeFeed(data.feeds);
  const since = sinceLastFeed(data.feeds, now);
  const suggested = suggestSide(data.feeds);

  if (current) {
    document.body.dataset.state = "nursing";
    label.textContent = t("Nursing {side}", { side: t(current.side) });
    clock.textContent = formatDuration(feedMs(current, now));
    sub.textContent = `${t("{side} {time}", { side: t("Left"), time: formatDuration(sideMs(current, "left", now)) })} · ${t("{side} {time}", { side: t("Right"), time: formatDuration(sideMs(current, "right", now)) })}`;
    orb.textContent = t("Finish");
    switchBtn.textContent = t("Switch to {side}", { side: t(other(current.side)) });
  } else {
    document.body.dataset.state = since === null ? "idle" : "resting";
    label.textContent = since === null ? t("Ready when you are") : t("Resting");
    clock.textContent = formatDuration(since ?? 0);
    sub.textContent = since === null ? "\u00a0" : t("since the last feed");
    orb.textContent = t("Start {side}", { side: t(suggested) });
    otherBtn.textContent = t("Start on the {side} instead", { side: t(other(suggested)) });
  }
  orb.dataset.mode = current ? "finish" : "start";
  switchBtn.hidden = !current;
  otherBtn.hidden = !!current;

  const last = lastFinishedFeed(data.feeds);
  if (last && last.end !== null) {
    lastWhen.textContent = t("Ended {time}", { time: time(last.end) });
    lastSides.textContent = sideSummary(last, now);
  } else {
    lastWhen.textContent = t("No feeds yet.");
    lastSides.textContent = "";
  }
}

function renderToday(): void {
  const now = Date.now();
  const stats = dayStats(data, now);
  statFeeds.textContent = String(stats.feeds);
  statTime.textContent = formatSpan(stats.nursingMs);
  statGap.textContent = stats.longestGapMs === null ? "–" : formatSpan(stats.longestGapMs);
  statDiapers.textContent = String(stats.diapers);
  diaperSplit.textContent =
    stats.diapers === 0
      ? t("No diapers yet.")
      : t("{wet} wet · {dirty} dirty", { wet: stats.wet, dirty: stats.dirty });

  const recent = entries(now - DAY, now);
  timeline.replaceChildren(...recent.map((entry) => entryRow(entry, now)));
  todayEmpty.hidden = recent.length > 0;
}

function entryRow(entry: Entry, now: number): HTMLLIElement {
  const li = document.createElement("li");
  const when = document.createElement("span");
  when.className = "when";
  when.textContent = time(entry.at);
  const what = document.createElement("span");
  what.className = "what";
  if (entry.feed) {
    const feed = entry.feed;
    what.textContent = `${t("Feed")} · ${formatDuration(feedMs(feed, now))} · ${sideSummary(feed, now)}`;
    if (feed.note) {
      const note = document.createElement("span");
      note.className = "note";
      note.textContent = feed.note;
      what.append(note);
    }
  } else if (entry.diaper) {
    what.textContent = diaperName(entry.diaper.kind);
  }
  li.append(when, what);
  return li;
}

function renderLog(): void {
  const now = Date.now();
  const all = entries(0, now);
  const groups = new Map<string, Entry[]>();
  for (const entry of all) {
    const key = dayKey(entry.at);
    const bucket = groups.get(key);
    if (bucket) bucket.push(entry);
    else groups.set(key, [entry]);
  }

  const nodes: HTMLElement[] = [];
  for (const items of groups.values()) {
    const group = document.createElement("div");
    group.className = "daygroup";
    const heading = document.createElement("h2");
    heading.textContent = dayLabel(items[0].at);
    const list = document.createElement("div");
    list.className = "rows";
    list.replaceChildren(...items.map((entry) => logRow(entry, now)));
    group.append(heading, list);
    nodes.push(group);
  }
  log.replaceChildren(...nodes);
  logEmpty.hidden = all.length > 0;
}

function logRow(entry: Entry, now: number): HTMLElement {
  const row = document.createElement("div");
  row.className = "row";
  const when = document.createElement("span");
  when.className = "when";

  if (entry.feed) {
    const feed = entry.feed;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "row-main";
    button.dataset.feed = feed.id;
    when.textContent = `${time(feed.start)} – ${feed.end === null ? "…" : time(feed.end)}`;
    const what = document.createElement("span");
    what.className = "what";
    what.textContent = `${formatDuration(feedMs(feed, now))} · ${sideSummary(feed, now)}`;
    button.append(when, what);
    row.append(button);
  } else if (entry.diaper) {
    const diaper = entry.diaper;
    when.textContent = time(diaper.at);
    const what = document.createElement("span");
    what.className = "what";
    what.textContent = diaperName(diaper.kind);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link del";
    remove.dataset.delDiaper = diaper.id;
    remove.setAttribute("aria-label", t("Delete"));
    remove.textContent = "×";
    row.append(when, what, remove);
  }
  return row;
}

function renderAll(): void {
  renderFeed();
  renderToday();
  renderLog();
}

function openEditor(feed: Feed | null): void {
  editing = feed;
  editorTitle.textContent = feed ? t("Edit feed") : t("Add a feed");
  edStart.value = toLocalInput(feed ? feed.start : Date.now() - 10 * MINUTE);
  edEnd.value = toLocalInput(feed && feed.end !== null ? feed.end : Date.now());
  edNote.value = feed?.note ?? "";
  edSideLabel.hidden = feed !== null;
  edSide.value = feed ? feed.side : suggestSide(data.feeds);
  edDelete.hidden = feed === null;
  edError.hidden = true;
  editor.showModal();
}

editorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const start = fromLocalInput(edStart.value);
  const end = fromLocalInput(edEnd.value);
  if (start === null || end === null || end < start) {
    edError.hidden = false;
    return;
  }
  const note = edNote.value.trim().slice(0, 200);

  if (editing) {
    const updated: Feed = retimeFeed(editing, start, end);
    if (note) updated.note = note;
    else delete updated.note;
    data.feeds = data.feeds.map((feed) => (feed === editing ? updated : feed));
  } else {
    const total = end - start;
    const pick = edSide.value;
    const feed: Feed = {
      id: crypto.randomUUID(),
      start,
      end,
      side: pick === "left" ? "left" : "right",
      sideStart: null,
      leftMs: pick === "right" ? 0 : pick === "both" ? Math.round(total / 2) : total,
      rightMs: 0,
    };
    feed.rightMs = Math.max(0, total - feed.leftMs);
    if (note) feed.note = note;
    data.feeds.push(feed);
  }
  save();
  renderAll();
  showToast(t("Feed saved."));
  editor.close();
});

$("ed-cancel").addEventListener("click", () => editor.close());
editor.addEventListener("close", () => {
  editing = null;
});

edDelete.addEventListener("click", () => {
  if (!editing) return;
  data.feeds = data.feeds.filter((feed) => feed !== editing);
  save();
  renderAll();
  showToast(t("Feed deleted."));
  editor.close();
});

log.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const feedButton = target.closest<HTMLElement>("[data-feed]");
  if (feedButton) {
    const feed = data.feeds.find((f) => f.id === feedButton.dataset.feed);
    if (feed && feed.end !== null) openEditor(feed);
    return;
  }
  const removeButton = target.closest<HTMLElement>("[data-del-diaper]");
  if (removeButton) {
    data.diapers = data.diapers.filter((d) => d.id !== removeButton.dataset.delDiaper);
    save();
    renderToday();
    renderLog();
    showToast(t("Diaper removed."));
  }
});

$("clear").addEventListener("click", () => {
  if (data.feeds.length === 0 && data.diapers.length === 0) return;
  if (!confirm(t("Delete every feed and diaper? This cannot be undone."))) return;
  data = { feeds: [], diapers: [] };
  save();
  renderAll();
  showToast(t("Log cleared."));
});

$("add-missed").addEventListener("click", () => openEditor(null));

$("export").addEventListener("click", () => {
  download("nursing-tracker.csv", toCsv(data, getLocale()), "text/csv;charset=utf-8");
});

$("backup").addEventListener("click", () => {
  download("nursing-tracker-backup.json", backupJson(data), "application/json");
});

$("restore").addEventListener("click", () => restoreFile.click());

restoreFile.addEventListener("change", async () => {
  const file = restoreFile.files?.[0];
  restoreFile.value = "";
  if (!file) return;
  const restored = parseStored(await file.text());
  if (restored.feeds.length === 0 && restored.diapers.length === 0) {
    showToast(t("Could not read that backup."));
    return;
  }
  data = restored;
  save();
  renderAll();
  showToast(t("Backup restored."));
});

orb.addEventListener("click", () => {
  if (activeFeed(data.feeds)) finishNow();
  else beginFeed(suggestSide(data.feeds));
});

otherBtn.addEventListener("click", () => beginFeed(other(suggestSide(data.feeds))));
switchBtn.addEventListener("click", switchNow);

document
  .querySelectorAll<HTMLButtonElement>("[data-diaper]")
  .forEach((button) =>
    button.addEventListener("click", () => logDiaper(button.dataset.diaper as DiaperKind)),
  );

document.addEventListener("viewchange", (event) => {
  const view = (event as CustomEvent<string>).detail;
  if (view === "today") renderToday();
  if (view === "log") renderLog();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  void holdScreen(!!activeFeed(data.feeds));
  renderFeed();
});

document.addEventListener("langchange", () => renderAll());

initViews();
initI18n();
renderAll();
void holdScreen(!!activeFeed(data.feeds));

setInterval(() => {
  renderFeed();
  if (!$("view-today").hidden) renderToday();
}, 1000);

// Offline support, production builds only (the dev server serves fresh modules).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("./sw.js"));
}
