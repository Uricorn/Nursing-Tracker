import "./style.css";
import { initViews } from "./views";
import { getLocale, initI18n, t } from "./i18n";
import { showToast } from "./toast";
import {
  backupJson,
  codeFromHash,
  decodeCode,
  download,
  encodeCode,
  mergeData,
  shareLink,
  toCsv,
  type Incoming,
} from "./share";
import { fromLocalInput, toLocalInput } from "./editor";
import {
  DAY,
  MINUTE,
  activeFeed,
  activePump,
  amountToInput,
  amountToMl,
  dayStats,
  emptyData,
  feedMs,
  formatAmount,
  formatDuration,
  formatSpan,
  lastBottle,
  lastFinishedFeed,
  lastFinishedPump,
  manualFeed,
  other,
  parseStored,
  pumpMs,
  retimeFeed,
  sideMs,
  sinceLastFeed,
  startFeed,
  startPump,
  stepAmount,
  stopFeed,
  stopPump,
  suggestSide,
  switchSide,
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
import {
  applyPalette,
  applyTheme,
  loadSettings,
  saveSettings,
  type Clock,
  type Palette,
  type Settings,
  type Theme,
} from "./settings";

const KEY = "nursing-tracker:v1";
/** Ignore taps this soon after the last one (double taps). */
const DEBOUNCE_MS = 400;
/** A feed or a pump shorter than this is an accidental tap, and is dropped instead of logged. */
const MIN_FEED_MS = 5000;

type Mode = "nurse" | "bottle" | "pump";
type EntryType = "feed" | "bottle" | "pump" | "diaper";

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

let data: Data = parseStored(localStorage.getItem(KEY));
let settings: Settings = loadSettings();
let lastTap = 0;
/** What the entry editor holds: the entry it started from, and the fields being changed. */
interface EntryDraft {
  /** The id of the entry being changed, or null for a new one. */
  id: string | null;
  type: EntryType;
  start: number;
  end: number | null;
  side: Side | "both";
  pumpSide: PumpSide;
  bottleKind: BottleKind;
  diaperKind: DiaperKind;
  ml: number | null;
  note: string;
}
let editingEntry: Entry | null = null;
let draft: EntryDraft | null = null;
let mode: Mode = "nurse";
let bottleKind: BottleKind = "formula";
let pumpSide: PumpSide = "left";
/** A finished pump whose amount the parent skipped, so the prompt stays away. */
let pumpAmountSkipped: string | null = null;
/** The quick sheet's choices: the side, how long the feed lasted, and when it ended. */
let quickSide: Side | "both" = "left";
let quickMin = 15;
let quickAgo = 0;
/** Which entries the share code carries: today, the last 24 hours, or everything. */
let shareRange: "today" | "day" | "all" = "today";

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
const statBottles = $("stat-bottles");
const statPumped = $("stat-pumped");
const statDiapers = $("stat-diapers");
const bottleSplit = $("bottle-split");
const diaperSplit = $("diaper-split");
const timeline = $<HTMLOListElement>("timeline");
const todayEmpty = $("today-empty");
const log = $("log");
const logEmpty = $("log-empty");
const entryEditor = $<HTMLDialogElement>("entry-editor");
const entryForm = $<HTMLFormElement>("entry-form");
const entryTitle = $("entry-title");
const entryStart = $<HTMLInputElement>("entry-start");
const entryAt = $<HTMLInputElement>("entry-at");
const entryEnd = $<HTMLInputElement>("entry-end");
const entrySide = $<HTMLSelectElement>("entry-side");
const entryPumpSide = $<HTMLSelectElement>("entry-pump-side");
const entryBottleKind = $<HTMLSelectElement>("entry-bottle-kind");
const entryDiaperKind = $<HTMLSelectElement>("entry-diaper-kind");
const entryAmount = $<HTMLInputElement>("entry-amount");
const entryAmountUnit = $("entry-amount-unit");
const entryNote = $<HTMLTextAreaElement>("entry-note");
const entryError = $("entry-error");
const entryAmountError = $("entry-amount-error");
const entryDelete = $<HTMLButtonElement>("entry-delete");
const entryRows = {
  started: $("entry-started-row"),
  at: $("entry-at-row"),
  ended: $("entry-ended-row"),
  side: $("entry-side-row"),
  pumpSide: $("entry-pump-side-row"),
  bottleKind: $("entry-bottle-kind-row"),
  diaperKind: $("entry-diaper-kind-row"),
  amount: $("entry-amount-row"),
  note: $("entry-note-row"),
};
const restoreFile = $<HTMLInputElement>("restore-file");
const panelNurse = $("panel-nurse");
const panelBottle = $("panel-bottle");
const panelPump = $("panel-pump");
const bottleAmount = $<HTMLInputElement>("bottle-amount");
const bottleUnit = $("bottle-unit");
const logBottleBtn = $<HTMLButtonElement>("log-bottle");
const lastBottleEl = $("last-bottle");
const pumpLabel = $("pump-label");
const pumpClock = $("pump-clock");
const pumpSub = $("pump-sub");
const pumpOrb = $<HTMLButtonElement>("pump-orb");
const pumpAmountRow = $("pump-amount");
const pumpMl = $<HTMLInputElement>("pump-ml");
const pumpUnit = $("pump-unit");
const pumpSave = $<HTMLButtonElement>("pump-save");
const pumpSkip = $<HTMLButtonElement>("pump-skip");
const pumpCancelRow = $("pump-cancel-row");
const pumpCancel = $<HTMLButtonElement>("pump-cancel");
const lastPumpEl = $("last-pump");
const keepAwake = $<HTMLInputElement>("keep-awake");
const lastDiaperEl = $("last-diaper");
const diaperCounts = $("diaper-counts");
const bottleMinus = $<HTMLButtonElement>("bottle-minus");
const bottlePlus = $<HTMLButtonElement>("bottle-plus");
const defaultBottle = $<HTMLInputElement>("default-bottle");
const defaultBottleUnit = $("default-bottle-unit");
const quickFeed = $<HTMLDialogElement>("quick-feed");
const quickForm = $<HTMLFormElement>("quick-form");
const shareDialog = $<HTMLDialogElement>("share-code");
const shareText = $<HTMLTextAreaElement>("share-text");
const shareLinkField = $<HTMLInputElement>("share-link");
const shareLinkRow = $("share-link-row");
const shareLinkNote = $("share-link-note");
const shareLinkCopy = $<HTMLButtonElement>("share-link-copy");
const importDialog = $<HTMLDialogElement>("import-code");
const importForm = $<HTMLFormElement>("import-form");
const importHelp = $("import-help");
const importPreview = $("import-preview");
const importTextRow = $("import-text-row");
const importText = $<HTMLTextAreaElement>("import-text");
const importError = $("import-error");

const save = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    showToast(t("Could not save. Storage may be full."));
  }
};

/** Remember a deletion, so a code from the other phone does not bring the entry back. */
function forget(id: string): void {
  data.deleted = [...(data.deleted ?? []), id].slice(-500);
}

const time = (ms: number): string =>
  new Date(ms).toLocaleTimeString(getLocale(), {
    hour: "2-digit",
    minute: "2-digit",
    // "system" keeps the device's own format; the others force one.
    ...(settings.clock === "system" ? {} : { hour12: settings.clock === "12" }),
  });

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

const bottleName = (kind: BottleKind): string =>
  kind === "formula" ? t("Formula") : t("Expressed milk");

const pumpSideName = (side: PumpSide): string =>
  side === "both" ? t("Both sides") : t(side === "left" ? "Left" : "Right");

interface Entry {
  at: number;
  feed?: Feed;
  diaper?: Diaper;
  bottle?: Bottle;
  pump?: Pump;
}

/** Everything logged between two times, newest first. */
function entries(from: number, to: number): Entry[] {
  const out: Entry[] = [];
  for (const feed of data.feeds)
    if (feed.start >= from && feed.start <= to) out.push({ at: feed.start, feed });
  for (const diaper of data.diapers)
    if (diaper.at >= from && diaper.at <= to) out.push({ at: diaper.at, diaper });
  for (const bottle of data.bottles)
    if (bottle.at >= from && bottle.at <= to) out.push({ at: bottle.at, bottle });
  for (const pump of data.pumps)
    if (pump.start >= from && pump.start <= to) out.push({ at: pump.start, pump });
  return out.sort((a, b) => b.at - a.at);
}

let wakeLock: WakeLockSentinel | null = null;
async function holdScreen(on: boolean): Promise<void> {
  try {
    if (on && "wakeLock" in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
        const running = !!activeFeed(data.feeds) || !!activePump(data.pumps);
        if (running && settings.keepAwake && document.visibilityState === "visible")
          void holdScreen(true);
      });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    /* not supported or denied: ignore */
  }
}

/** Keep the screen awake for whatever is running, if the parent wants that. */
const holdForTimers = (): void =>
  void holdScreen(settings.keepAwake && (!!activeFeed(data.feeds) || !!activePump(data.pumps)));

function beginFeed(side: Side): void {
  const now = Date.now();
  if (now - lastTap < DEBOUNCE_MS || activeFeed(data.feeds)) return;
  lastTap = now;
  data.feeds.push(startFeed(now, side));
  save();
  renderAll();
  holdForTimers();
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
  holdForTimers();
  navigator.vibrate?.(30);
}

function startPumping(): void {
  const now = Date.now();
  if (activePump(data.pumps)) return;
  data.pumps.push(startPump(now, pumpSide));
  save();
  renderAll();
  holdForTimers();
  navigator.vibrate?.(30);
}

function finishPumping(): void {
  const current = activePump(data.pumps);
  if (!current) return;
  const now = Date.now();
  const done = stopPump(current, now);
  if (pumpMs(done, now) < MIN_FEED_MS) {
    data.pumps = data.pumps.filter((pump) => pump !== current);
    showToast(t("That was too short to log."));
  } else {
    data.pumps = data.pumps.map((pump) => (pump === current ? done : pump));
    showToast(t("Pump saved."));
  }
  save();
  renderAll();
  holdForTimers();
  navigator.vibrate?.(30);
}

/** Drop a pump that was only a test, so nothing is logged. */
function cancelPumping(): void {
  const current = activePump(data.pumps);
  if (!current) return;
  data.pumps = data.pumps.filter((pump) => pump !== current);
  save();
  renderAll();
  holdForTimers();
  showToast(t("Pump cancelled."));
  navigator.vibrate?.(30);
}

function logBottle(): void {
  const ml = amountToMl(bottleAmount.value, settings.units);
  if (ml === null || ml <= 0) {
    showToast(t("Check the amount: it must be a number."));
    bottleAmount.focus();
    return;
  }
  data.bottles.push({ id: crypto.randomUUID(), at: Date.now(), ml, kind: bottleKind });
  // Back to the default size, ready for the next one-tap bottle.
  bottleAmount.value = amountToInput(settings.bottleMl, settings.units);
  save();
  renderAll();
  showToast(t("Bottle saved."));
  navigator.vibrate?.(20);
}

/** The -/+ buttons beside the bottle amount, and on a bottle in the log. */
function adjustBottleInput(steps: number): void {
  const current = amountToMl(bottleAmount.value, settings.units) ?? settings.bottleMl;
  bottleAmount.value = amountToInput(stepAmount(current, settings.units, steps), settings.units);
  renderBottle();
}

function logDiaper(kind: DiaperKind): void {
  data.diapers.push({ id: crypto.randomUUID(), at: Date.now(), kind });
  save();
  renderDiaper();
  renderToday();
  renderLog();
  showToast(t("Logged: {kind}", { kind: diaperName(kind) }));
  navigator.vibrate?.(20);
}

/** The background colour: what the body is doing right now. */
function applyBodyState(now: number): void {
  document.body.dataset.state = activeFeed(data.feeds)
    ? "nursing"
    : activePump(data.pumps)
      ? "pumping"
      : sinceLastFeed(data, now) === null
        ? "idle"
        : "resting";
}

/** The clock, the label and the big button: cheap enough to run every second. */
function renderFeed(): void {
  const now = Date.now();
  const current = activeFeed(data.feeds);
  const since = sinceLastFeed(data, now);
  const suggested = suggestSide(data.feeds);

  if (current) {
    label.textContent = t("Nursing {side}", { side: t(current.side) });
    clock.textContent = formatDuration(feedMs(current, now));
    sub.textContent = `${t("{side} {time}", { side: t("Left"), time: formatDuration(sideMs(current, "left", now)) })} · ${t("{side} {time}", { side: t("Right"), time: formatDuration(sideMs(current, "right", now)) })}`;
    orb.textContent = t("Finish");
    switchBtn.textContent = t("Switch to {side}", { side: t(other(current.side)) });
  } else {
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
  const bottle = lastBottle(data.bottles);
  if (bottle && (!last || last.end === null || bottle.at > last.end)) {
    lastWhen.textContent = t("At {time}", { time: time(bottle.at) });
    lastSides.textContent = `${bottleName(bottle.kind)} · ${formatAmount(bottle.ml, settings.units)}`;
  } else if (last && last.end !== null) {
    lastWhen.textContent = t("Ended {time}", { time: time(last.end) });
    lastSides.textContent = sideSummary(last, now);
  } else {
    lastWhen.textContent = t("No feeds yet.");
    lastSides.textContent = "";
  }
  applyBodyState(now);
}

function renderBottle(): void {
  bottleUnit.textContent = settings.units;
  const ml = amountToMl(bottleAmount.value, settings.units);
  // The button says what one tap logs, so the default size is one tap away.
  logBottleBtn.textContent =
    ml === null ? t("Log bottle") : t("Log {amount}", { amount: formatAmount(ml, settings.units) });
  const last = lastBottle(data.bottles);
  lastBottleEl.textContent = last
    ? `${bottleName(last.kind)} · ${formatAmount(last.ml, settings.units)} · ${time(last.at)}`
    : t("No bottles yet.");
}

/** The diaper card: the last change, and how many in the last 24 hours. */
function renderDiaper(): void {
  const now = Date.now();
  const stats = dayStats(data, now);
  const last = [...data.diapers].sort((a, b) => a.at - b.at).at(-1);
  lastDiaperEl.textContent = last
    ? t("Last: {what} · {time} ago", {
        what: diaperName(last.kind),
        time: formatSpan(now - last.at),
      })
    : t("No diapers yet.");
  diaperCounts.textContent =
    stats.diapers === 0
      ? ""
      : t("{wet} wet · {dirty} dirty in 24h", { wet: stats.wet, dirty: stats.dirty });
}

function renderPump(): void {
  const now = Date.now();
  const current = activePump(data.pumps);
  const last = lastFinishedPump(data.pumps);
  pumpUnit.textContent = settings.units;

  if (current) {
    pumpLabel.textContent = t("Pumping");
    pumpClock.textContent = formatDuration(pumpMs(current, now));
    pumpSub.textContent = pumpSideName(current.side);
    pumpOrb.textContent = t("Finish");
    pumpCancelRow.hidden = false;
    pumpAmountRow.hidden = true;
  } else {
    pumpLabel.textContent = t("Ready to pump");
    pumpClock.textContent = formatDuration(last && last.end !== null ? now - last.end : 0);
    pumpSub.textContent = last ? t("since the last pump") : "\u00a0";
    pumpOrb.textContent = t("Start pumping");
    pumpCancelRow.hidden = true;
    // Offer the amount of a pump that finished without one, unless it was skipped.
    const awaiting = !!last && last.ml === null && last.id !== pumpAmountSkipped;
    pumpAmountRow.hidden = !awaiting;
    if (awaiting && pumpMl.value === "") pumpMl.value = "";
  }

  lastPumpEl.textContent = last
    ? `${formatDuration(pumpMs(last, now))} · ${pumpSideName(last.side)}${
        last.ml === null ? "" : ` · ${formatAmount(last.ml, settings.units)}`
      }`
    : t("No pumps yet.");
}

function renderSettings(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-units]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.units === settings.units));
  });
  document
    .querySelectorAll<HTMLButtonElement>("[data-theme-choice]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.themeChoice === settings.theme)),
    );
  document
    .querySelectorAll<HTMLButtonElement>("[data-clock]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.clock === settings.clock)));
  document
    .querySelectorAll<HTMLButtonElement>("[data-palette-choice]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.paletteChoice === settings.palette)),
    );
  keepAwake.checked = settings.keepAwake;
  defaultBottleUnit.textContent = settings.units;
  // Never rewrite the field while it is being typed in.
  if (document.activeElement !== defaultBottle)
    defaultBottle.value = amountToInput(settings.bottleMl, settings.units);
}

function renderToday(): void {
  const now = Date.now();
  const stats = dayStats(data, now);
  statFeeds.textContent = String(stats.feeds);
  statTime.textContent = formatSpan(stats.nursingMs);
  statGap.textContent = stats.longestGapMs === null ? "–" : formatSpan(stats.longestGapMs);
  statBottles.textContent = String(stats.bottles);
  statPumped.textContent = formatAmount(stats.pumpMl, settings.units);
  statDiapers.textContent = String(stats.diapers);
  bottleSplit.textContent =
    stats.bottles === 0
      ? t("No bottles yet.")
      : t("{amount} in bottles", { amount: formatAmount(stats.bottleMl, settings.units) });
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
  } else if (entry.bottle) {
    const bottle = entry.bottle;
    what.textContent = `${t("Bottle")} · ${bottleName(bottle.kind)} · ${formatAmount(bottle.ml, settings.units)}`;
  } else if (entry.pump) {
    const pump = entry.pump;
    what.textContent = `${t("Pump")} · ${pumpSideName(pump.side)} · ${formatDuration(pumpMs(pump, now))}${
      pump.ml === null ? "" : ` · ${formatAmount(pump.ml, settings.units)}`
    }`;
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

/** The inline -/+ on a bottle row: adjust the amount without opening anything. */
function bottleSteps(bottle: Bottle): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "row-step";
  for (const dir of [-1, 1]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "step";
    button.dataset.bottleStep = String(dir);
    button.dataset.bottleId = bottle.id;
    button.setAttribute("aria-label", t(dir < 0 ? "Less" : "More"));
    button.textContent = dir < 0 ? "−" : "+";
    wrap.append(button);
  }
  return wrap;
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
  } else if (entry.bottle) {
    const bottle = entry.bottle;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "row-main";
    button.dataset.bottle = bottle.id;
    when.textContent = time(bottle.at);
    const what = document.createElement("span");
    what.className = "what";
    what.textContent = `${t("Bottle")} · ${bottleName(bottle.kind)} · ${formatAmount(bottle.ml, settings.units)}`;
    button.append(when, what);
    row.append(button, bottleSteps(bottle));
  } else if (entry.pump) {
    const pump = entry.pump;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "row-main";
    button.dataset.pump = pump.id;
    when.textContent = `${time(pump.start)} – ${pump.end === null ? "…" : time(pump.end)}`;
    const what = document.createElement("span");
    what.className = "what";
    what.textContent = `${t("Pump")} · ${pumpSideName(pump.side)} · ${formatDuration(pumpMs(pump, now))}${
      pump.ml === null ? "" : ` · ${formatAmount(pump.ml, settings.units)}`
    }`;
    button.append(when, what);
    row.append(button);
  } else if (entry.diaper) {
    const diaper = entry.diaper;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "row-main";
    button.dataset.diaperEntry = diaper.id;
    when.textContent = time(diaper.at);
    const what = document.createElement("span");
    what.className = "what";
    what.textContent = diaperName(diaper.kind);
    button.append(when, what);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link del";
    remove.dataset.delDiaper = diaper.id;
    remove.setAttribute("aria-label", t("Delete"));
    remove.textContent = "×";
    row.append(button, remove);
  }
  return row;
}

function renderAll(): void {
  renderFeed();
  renderToday();
  renderLog();
  renderBottle();
  renderPump();
  renderDiaper();
  renderSettings();
}

function setMode(next: Mode): void {
  mode = next;
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.mode === next));
  });
  panelNurse.hidden = next !== "nurse";
  panelBottle.hidden = next !== "bottle";
  panelPump.hidden = next !== "pump";
  // Coming to the Bottle tab starts from the default size, ready for one tap.
  if (next === "bottle" && bottleAmount.value === "")
    bottleAmount.value = amountToInput(settings.bottleMl, settings.units);
  renderAll();
}

/** A feed or a pump has a start and an end; a bottle or a diaper only a moment. */
const isTimed = (type: EntryType): boolean => type === "feed" || type === "pump";

/** The editor's fields, filled from the entry being changed. */
function draftOf(entry: Entry): EntryDraft {
  const base: EntryDraft = {
    id: null,
    type: "feed",
    start: entry.at,
    end: null,
    side: "left",
    pumpSide: "left",
    bottleKind: "formula",
    diaperKind: "wet",
    ml: null,
    note: "",
  };
  if (entry.feed)
    return {
      ...base,
      id: entry.feed.id,
      start: entry.feed.start,
      end: entry.feed.end,
      side: entry.feed.side,
      note: entry.feed.note ?? "",
    };
  if (entry.bottle)
    return {
      ...base,
      id: entry.bottle.id,
      type: "bottle",
      start: entry.bottle.at,
      bottleKind: entry.bottle.kind,
      ml: entry.bottle.ml,
    };
  if (entry.pump)
    return {
      ...base,
      id: entry.pump.id,
      type: "pump",
      start: entry.pump.start,
      end: entry.pump.end,
      pumpSide: entry.pump.side,
      ml: entry.pump.ml,
    };
  const diaper = entry.diaper;
  return diaper
    ? { ...base, id: diaper.id, type: "diaper", start: diaper.at, diaperKind: diaper.kind }
    : base;
}

/** Draw the editor for the current type, showing only the fields that type has. */
function syncEditor(): void {
  const d = draft;
  if (!d) return;
  entryTitle.textContent = d.id ? t("Edit entry") : t("Add an entry");
  document
    .querySelectorAll<HTMLButtonElement>("[data-entry-type]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.entryType === d.type)));
  const timed = isTimed(d.type);
  entryRows.started.hidden = !timed;
  entryRows.at.hidden = timed;
  entryRows.ended.hidden = !timed;
  // A finished feed keeps the time it banked on each side, so its side is not a choice.
  entryRows.side.hidden = d.type !== "feed" || (d.id !== null && editingEntry?.feed !== undefined);
  entryRows.pumpSide.hidden = d.type !== "pump";
  entryRows.bottleKind.hidden = d.type !== "bottle";
  entryRows.diaperKind.hidden = d.type !== "diaper";
  entryRows.amount.hidden = d.type !== "bottle" && d.type !== "pump";
  entryRows.note.hidden = d.type !== "feed";
  entryStart.value = toLocalInput(d.start);
  entryAt.value = toLocalInput(d.start);
  entryEnd.value = d.end === null ? "" : toLocalInput(d.end);
  entrySide.value = d.side;
  entryPumpSide.value = d.pumpSide;
  entryBottleKind.value = d.bottleKind;
  entryDiaperKind.value = d.diaperKind;
  entryAmount.value = amountToInput(d.ml, settings.units);
  entryAmountUnit.textContent = settings.units;
  entryNote.value = d.note;
  entryDelete.hidden = d.id === null;
  entryError.hidden = true;
  entryAmountError.hidden = true;
}

/** Open the editor on an entry from the log, or on a new feed. */
function openEntry(entry: Entry | null): void {
  editingEntry = entry;
  draft = entry
    ? draftOf(entry)
    : {
        id: null,
        type: "feed",
        start: Date.now() - 10 * MINUTE,
        end: Date.now(),
        side: suggestSide(data.feeds),
        pumpSide: "left",
        bottleKind: "formula",
        diaperKind: "wet",
        ml: null,
        note: "",
      };
  syncEditor();
  entryEditor.showModal();
}

// What the entry is. Changing it keeps the time and offers that type's own fields.
document.querySelectorAll<HTMLButtonElement>("[data-entry-type]").forEach((button) =>
  button.addEventListener("click", () => {
    if (!draft) return;
    const type = button.dataset.entryType as EntryType;
    if (isTimed(type) && draft.end === null) draft.end = draft.start + 10 * MINUTE;
    draft.type = type;
    syncEditor();
  }),
);

entryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const d = draft;
  if (!d) return;
  const timed = isTimed(d.type);
  // A time field is only minutes deep, so an untouched one keeps the seconds it was logged with.
  const startText = timed ? entryStart.value : entryAt.value;
  const start = startText === toLocalInput(d.start) ? d.start : fromLocalInput(startText);
  const endText = timed ? entryEnd.value : "";
  const end = !timed
    ? null
    : endText === (d.end === null ? "" : toLocalInput(d.end))
      ? d.end
      : fromLocalInput(endText);
  if (start === null || (timed && (end === null || end < start))) {
    entryError.hidden = false;
    return;
  }
  const typed = entryAmount.value.trim();
  const ml =
    d.type === "bottle" || d.type === "pump" ? amountToMl(entryAmount.value, settings.units) : null;
  if (
    (d.type === "bottle" && (ml === null || ml <= 0)) ||
    (d.type === "pump" && typed && ml === null)
  ) {
    entryAmountError.hidden = false;
    return;
  }

  const id = d.id ?? crypto.randomUUID();
  // An entry can change type, so whatever it was is dropped and written again.
  if (d.id) {
    data.feeds = data.feeds.filter((feed) => feed.id !== id);
    data.diapers = data.diapers.filter((diaper) => diaper.id !== id);
    data.bottles = data.bottles.filter((bottle) => bottle.id !== id);
    data.pumps = data.pumps.filter((pump) => pump.id !== id);
  }

  if (d.type === "feed") {
    const began = start;
    const finished = end as number;
    const before = editingEntry?.feed;
    const feed: Feed =
      before && before.id === id
        ? retimeFeed(before, began, finished)
        : {
            id,
            start: began,
            end: finished,
            side: d.side === "left" ? "left" : "right",
            sideStart: null,
            leftMs:
              d.side === "right"
                ? 0
                : d.side === "both"
                  ? Math.round((finished - began) / 2)
                  : finished - began,
            rightMs:
              d.side === "left"
                ? 0
                : d.side === "both"
                  ? finished - began - Math.round((finished - began) / 2)
                  : finished - began,
          };
    const note = d.note.trim().slice(0, 200);
    if (note) feed.note = note;
    else delete feed.note;
    data.feeds.push(feed);
  } else if (d.type === "bottle") {
    data.bottles.push({ id, at: start, ml: ml as number, kind: d.bottleKind });
  } else if (d.type === "pump") {
    data.pumps.push({ id, start, end: end as number, side: d.pumpSide, ml });
  } else {
    data.diapers.push({ id, at: start, kind: d.diaperKind });
  }

  save();
  renderAll();
  showToast(t("Entry saved."));
  entryEditor.close();
});

$("entry-cancel").addEventListener("click", () => entryEditor.close());
entryEditor.addEventListener("close", () => {
  editingEntry = null;
  draft = null;
});

entryDelete.addEventListener("click", () => {
  const d = draft;
  if (!d?.id) return;
  const id = d.id;
  forget(id);
  data.feeds = data.feeds.filter((feed) => feed.id !== id);
  data.diapers = data.diapers.filter((diaper) => diaper.id !== id);
  data.bottles = data.bottles.filter((bottle) => bottle.id !== id);
  data.pumps = data.pumps.filter((pump) => pump.id !== id);
  save();
  renderAll();
  showToast(t("Entry deleted."));
  entryEditor.close();
});

/* ---------- the quick sheet: a feed that was not timed ---------- */

function syncQuick(): void {
  document
    .querySelectorAll<HTMLButtonElement>("[data-quick-side]")
    .forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.quickSide === quickSide)));
  document
    .querySelectorAll<HTMLButtonElement>("[data-quick-min]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(Number(b.dataset.quickMin) === quickMin)),
    );
  document
    .querySelectorAll<HTMLButtonElement>("[data-quick-ago]")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(Number(b.dataset.quickAgo) === quickAgo)),
    );
}

function openQuickFeed(): void {
  syncQuick();
  quickFeed.showModal();
}

/** When the feed the sheet describes ended. */
const quickEnd = (): number => Date.now() - quickAgo * MINUTE;

document
  .querySelectorAll<HTMLElement>("[data-quick-open]")
  .forEach((el) => el.addEventListener("click", openQuickFeed));

document.querySelectorAll<HTMLButtonElement>("[data-quick-side]").forEach((button) =>
  button.addEventListener("click", () => {
    quickSide = button.dataset.quickSide as Side | "both";
    syncQuick();
  }),
);

document.querySelectorAll<HTMLButtonElement>("[data-quick-min]").forEach((button) =>
  button.addEventListener("click", () => {
    quickMin = Number(button.dataset.quickMin) || 15;
    syncQuick();
  }),
);

document.querySelectorAll<HTMLButtonElement>("[data-quick-ago]").forEach((button) =>
  button.addEventListener("click", () => {
    quickAgo = Number(button.dataset.quickAgo) || 0;
    syncQuick();
  }),
);

$("quick-cancel").addEventListener("click", () => quickFeed.close());

quickForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const end = quickEnd();
  data.feeds.push(manualFeed(end - quickMin * MINUTE, end, quickSide));
  save();
  renderAll();
  quickFeed.close();
  showToast(t("Feed saved."));
  navigator.vibrate?.(20);
});

$("quick-exact").addEventListener("click", () => {
  const end = quickEnd();
  quickFeed.close();
  openEntry(null);
  if (!draft) return;
  draft.start = end - quickMin * MINUTE;
  draft.end = end;
  draft.side = quickSide;
  syncEditor();
});

log.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const stepButton = target.closest<HTMLElement>("[data-bottle-step]");
  if (stepButton) {
    const bottle = data.bottles.find((b) => b.id === stepButton.dataset.bottleId);
    if (bottle) {
      const steps = Number(stepButton.dataset.bottleStep) || 0;
      data.bottles = data.bottles.map((b) =>
        b === bottle ? { ...b, ml: stepAmount(b.ml, settings.units, steps) } : b,
      );
      save();
      renderAll();
      navigator.vibrate?.(10);
    }
    return;
  }
  const feedButton = target.closest<HTMLElement>("[data-feed]");
  if (feedButton) {
    const feed = data.feeds.find((f) => f.id === feedButton.dataset.feed);
    if (feed && feed.end !== null) openEntry({ at: feed.start, feed });
    return;
  }
  const bottleButton = target.closest<HTMLElement>("[data-bottle]");
  if (bottleButton) {
    const bottle = data.bottles.find((b) => b.id === bottleButton.dataset.bottle);
    if (bottle) openEntry({ at: bottle.at, bottle });
    return;
  }
  const pumpButton = target.closest<HTMLElement>("[data-pump]");
  if (pumpButton) {
    const pump = data.pumps.find((p) => p.id === pumpButton.dataset.pump);
    if (pump && pump.end !== null) openEntry({ at: pump.start, pump });
    return;
  }
  const diaperButton = target.closest<HTMLElement>("[data-diaper-entry]");
  if (diaperButton) {
    const diaper = data.diapers.find((d) => d.id === diaperButton.dataset.diaperEntry);
    if (diaper) openEntry({ at: diaper.at, diaper });
    return;
  }
  const removeButton = target.closest<HTMLElement>("[data-del-diaper]");
  if (removeButton) {
    if (removeButton.dataset.delDiaper) forget(removeButton.dataset.delDiaper);
    data.diapers = data.diapers.filter((d) => d.id !== removeButton.dataset.delDiaper);
    save();
    renderDiaper();
    renderToday();
    renderLog();
    showToast(t("Diaper removed."));
  }
});

$("clear").addEventListener("click", () => {
  const empty =
    data.feeds.length === 0 &&
    data.diapers.length === 0 &&
    data.bottles.length === 0 &&
    data.pumps.length === 0;
  if (empty) return;
  if (!confirm(t("Delete everything you have logged? This cannot be undone."))) return;
  data = emptyData();
  save();
  renderAll();
  showToast(t("Log cleared."));
});

$("add-missed").addEventListener("click", () => openEntry(null));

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
  if (
    restored.feeds.length === 0 &&
    restored.diapers.length === 0 &&
    restored.bottles.length === 0 &&
    restored.pumps.length === 0
  ) {
    showToast(t("Could not read that backup."));
    return;
  }
  data = restored;
  save();
  renderAll();
  showToast(t("Backup restored."));
});

/* ---------- partner: one short code, sent by text and pasted back ---------- */

/** Midnight today, 24 hours back, or the whole log. */
function sinceFor(range: typeof shareRange): number {
  if (range === "all") return 0;
  if (range === "day") return Date.now() - DAY;
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return midnight.getTime();
}

/** The link for the code shown now, or null when it is too long for a chat app. */
function currentLink(): string | null {
  return shareLink(shareText.value, location.href);
}

function renderShareCode(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-share-range]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.shareRange === shareRange));
  });
  shareText.value = encodeCode(data, sinceFor(shareRange));
  // A long code makes a link no chat app will keep whole, so the code is sent instead.
  const link = currentLink();
  shareLinkField.value = link ?? "";
  shareLinkRow.hidden = link === null;
  shareLinkCopy.hidden = link === null;
  shareLinkNote.hidden = link !== null;
}

$("share-entries").addEventListener("click", () => {
  shareRange = "today";
  renderShareCode();
  shareDialog.showModal();
});

document.querySelectorAll<HTMLButtonElement>("[data-share-range]").forEach((button) => {
  button.addEventListener("click", () => {
    shareRange = button.dataset.shareRange as typeof shareRange;
    renderShareCode();
  });
});

async function copyCode(): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareText.value);
    showToast(t("Code copied."));
  } catch {
    shareText.select();
    showToast(t("Select the code and copy it."));
  }
}

$("share-copy").addEventListener("click", () => void copyCode());

async function copyLink(): Promise<void> {
  const link = currentLink();
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    showToast(t("Link copied."));
  } catch {
    shareLinkField.select();
    showToast(t("Select the code and copy it."));
  }
}

$("share-link-copy").addEventListener("click", () => void copyLink());

$("share-send").addEventListener("click", async () => {
  if (!navigator.share) return void copyCode();
  // A link opens the app ready to add, which is less to explain than a bare code.
  const link = currentLink();
  try {
    await navigator.share(link ? { text: link } : { text: shareText.value });
  } catch {
    /* the share sheet was dismissed */
  }
});

$("share-close").addEventListener("click", () => shareDialog.close());

/** The code a link opened the dialog with, so Add uses it instead of the box. */
let importLinkCode: string | null = null;

/** What a code holds, in a line the parent can check before adding it. */
function previewText(incoming: Incoming): string {
  const counts: string[] = [];
  const add = (n: number, word: string) => {
    if (n) counts.push(`${word} ${n}`);
  };
  add(incoming.feeds.length, t("Feeds"));
  add(incoming.diapers.length, t("Diapers"));
  add(incoming.bottles.length, t("Bottles"));
  add(incoming.pumps.length, t("Pumps"));
  const times = [
    ...incoming.feeds.map((entry) => entry.start),
    ...incoming.diapers.map((entry) => entry.at),
    ...incoming.bottles.map((entry) => entry.at),
    ...incoming.pumps.map((entry) => entry.start),
  ];
  const day = (ms: number) =>
    new Date(ms).toLocaleDateString(getLocale(), { day: "numeric", month: "short" });
  const from = Math.min(...times);
  const to = Math.max(...times);
  return `${counts.join(" · ")} — ${day(from)} ${time(from)} – ${day(to)} ${time(to)}`;
}

/** Open the add dialog: for a pasted code, or for the one a link carried. */
function openImport(code: string | null): void {
  if (importDialog.open) return;
  importError.hidden = true;
  importText.value = "";
  const incoming = code ? decodeCode(code) : null;
  if (code && !incoming) {
    clearImportHash();
    showToast(t("That code could not be read."));
    return;
  }
  const empty =
    incoming !== null &&
    incoming.feeds.length +
      incoming.diapers.length +
      incoming.bottles.length +
      incoming.pumps.length ===
      0;
  if (code && empty) {
    clearImportHash();
    showToast(t("Nothing new in that code."));
    return;
  }
  importLinkCode = incoming ? code : null;
  importHelp.textContent = incoming
    ? t("Your partner shared these entries. Add them if you want them in your log.")
    : t("Paste the code your partner sent. Entries you already have are skipped.");
  importTextRow.hidden = incoming !== null;
  importPreview.hidden = incoming === null;
  if (incoming) importPreview.textContent = previewText(incoming);
  importDialog.showModal();
}

/** A link is for one import only: drop it so a reload does not ask again. */
function clearImportHash(): void {
  importLinkCode = null;
  if (location.hash.startsWith("#import="))
    history.replaceState(null, "", location.pathname + location.search);
}

$("import-entries").addEventListener("click", () => openImport(null));

$("import-cancel").addEventListener("click", () => {
  importDialog.close();
  clearImportHash();
});

importForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const incoming = decodeCode(importLinkCode ?? importText.value);
  if (!incoming) {
    importError.hidden = false;
    return;
  }
  const merged = mergeData(data, incoming);
  data = merged.data;
  save();
  renderAll();
  showToast(
    merged.added === 0
      ? t("Nothing new in that code.")
      : merged.added === 1
        ? t("Added 1 new entry.")
        : t("Added {count} new entries.", { count: merged.added }),
  );
  importDialog.close();
  clearImportHash();
});

orb.addEventListener("click", () => {
  if (activeFeed(data.feeds)) finishNow();
  else beginFeed(suggestSide(data.feeds));
});

otherBtn.addEventListener("click", () => beginFeed(other(suggestSide(data.feeds))));
switchBtn.addEventListener("click", switchNow);

document
  .querySelectorAll<HTMLButtonElement>("[data-mode]")
  .forEach((button) =>
    button.addEventListener("click", () => setMode(button.dataset.mode as Mode)),
  );

document.querySelectorAll<HTMLButtonElement>("[data-bottle-kind]").forEach((button) =>
  button.addEventListener("click", () => {
    bottleKind = button.dataset.bottleKind === "expressed" ? "expressed" : "formula";
    document.querySelectorAll<HTMLButtonElement>("[data-bottle-kind]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.bottleKind === bottleKind));
    });
  }),
);

logBottleBtn.addEventListener("click", logBottle);
bottleMinus.addEventListener("click", () => adjustBottleInput(-1));
bottlePlus.addEventListener("click", () => adjustBottleInput(1));
bottleAmount.addEventListener("input", renderBottle);
bottleAmount.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    logBottle();
  }
});

document.querySelectorAll<HTMLButtonElement>("[data-pump-side]").forEach((button) =>
  button.addEventListener("click", () => {
    const side = button.dataset.pumpSide as PumpSide;
    pumpSide = side;
    document.querySelectorAll<HTMLButtonElement>("[data-pump-side]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.pumpSide === side));
    });
    // The side of a running pump follows the buttons.
    const current = activePump(data.pumps);
    if (current) {
      data.pumps = data.pumps.map((p) => (p === current ? { ...p, side } : p));
      save();
      renderPump();
    }
  }),
);

pumpOrb.addEventListener("click", () => {
  if (activePump(data.pumps)) finishPumping();
  else startPumping();
});

pumpCancel.addEventListener("click", cancelPumping);

pumpSkip.addEventListener("click", () => {
  const last = lastFinishedPump(data.pumps);
  if (!last) return;
  pumpAmountSkipped = last.id;
  pumpMl.value = "";
  renderPump();
});

pumpSave.addEventListener("click", () => {
  const last = lastFinishedPump(data.pumps);
  if (!last) return;
  const ml = amountToMl(pumpMl.value, settings.units);
  if (ml === null) {
    showToast(t("Check the amount: it must be a number."));
    return;
  }
  data.pumps = data.pumps.map((p) => (p === last ? { ...p, ml } : p));
  pumpMl.value = "";
  save();
  renderAll();
  showToast(t("Amount saved."));
});

document
  .querySelectorAll<HTMLButtonElement>("[data-diaper]")
  .forEach((button) =>
    button.addEventListener("click", () => logDiaper(button.dataset.diaper as DiaperKind)),
  );

document.querySelectorAll<HTMLButtonElement>("[data-units]").forEach((button) =>
  button.addEventListener("click", () => {
    const units = button.dataset.units === "oz" ? "oz" : "ml";
    if (units === settings.units) return;
    // The amount that was typed stays the same; only the unit it shows in changes.
    const typed = amountToMl(bottleAmount.value, settings.units);
    settings = { ...settings, units };
    saveSettings(settings);
    if (typed !== null) bottleAmount.value = amountToInput(typed, units);
    renderAll();
  }),
);

defaultBottle.addEventListener("change", () => {
  const ml = amountToMl(defaultBottle.value, settings.units);
  if (ml === null || ml < 10) {
    showToast(t("Check the amount: it must be a number."));
    defaultBottle.value = amountToInput(settings.bottleMl, settings.units);
    return;
  }
  settings = { ...settings, bottleMl: ml };
  saveSettings(settings);
  // The Bottle tab now starts from the new default, ready for one tap.
  bottleAmount.value = amountToInput(ml, settings.units);
  renderAll();
  showToast(t("Amount saved."));
});

document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach((button) =>
  button.addEventListener("click", () => {
    const theme = (button.dataset.themeChoice as Theme | undefined) ?? "system";
    settings = { ...settings, theme };
    saveSettings(settings);
    applyTheme(theme);
    renderSettings();
  }),
);

document.querySelectorAll<HTMLButtonElement>("[data-palette-choice]").forEach((button) =>
  button.addEventListener("click", () => {
    const palette = (button.dataset.paletteChoice as Palette | undefined) ?? "lavender";
    if (palette === settings.palette) return;
    settings = { ...settings, palette };
    saveSettings(settings);
    applyPalette(palette);
    renderSettings();
  }),
);

document.querySelectorAll<HTMLButtonElement>("[data-clock]").forEach((button) =>
  button.addEventListener("click", () => {
    const clock = (button.dataset.clock as Clock | undefined) ?? "system";
    if (clock === settings.clock) return;
    settings = { ...settings, clock };
    saveSettings(settings);
    renderAll();
  }),
);

keepAwake.addEventListener("change", () => {
  settings = { ...settings, keepAwake: keepAwake.checked };
  saveSettings(settings);
  holdForTimers();
});

document.addEventListener("viewchange", (event) => {
  const view = (event as CustomEvent<string>).detail;
  if (view === "today") renderToday();
  if (view === "log") renderLog();
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  holdForTimers();
  renderFeed();
});

document.addEventListener("langchange", () => renderAll());

bottleAmount.value = amountToInput(settings.bottleMl, settings.units);
applyTheme(settings.theme);
applyPalette(settings.palette);
initViews();
initI18n();
renderAll();
// A shared link carries its code after the #, so the app opens ready to add it.
// The listener covers a link pasted into a tab that is already open.
const openSharedLink = (): void => {
  const code = codeFromHash(location.hash);
  if (code) openImport(code);
};
openSharedLink();
window.addEventListener("hashchange", openSharedLink);
holdForTimers();

setInterval(() => {
  renderFeed();
  if (!$("view-today").hidden) renderToday();
  if (mode === "pump") renderPump();
}, 1000);

// Offline support, production builds only (the dev server serves fresh modules).
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => void navigator.serviceWorker.register("./sw.js"));
}
