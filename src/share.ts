/** Downloading the log as CSV, and backing it up or restoring it as JSON. */
import { MINUTE, feedMs, type Data, type DiaperKind } from "./logic";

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
    ["Kind", "Date", "Start", "End", "Minutes", "Left", "Right", "Note"],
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
      f.note ?? "",
    ]);
  }
  for (const d of data.diapers) {
    rows.push([KINDS[d.kind], date(d.at), time(d.at), "", "", "", "", ""]);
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
