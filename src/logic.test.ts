import { describe, expect, it } from "vitest";
import {
  DAY,
  HOUR,
  MINUTE,
  activeFeed,
  dayStats,
  emptyData,
  feedMs,
  formatDuration,
  formatSpan,
  other,
  parseStored,
  retimeFeed,
  sideMs,
  sinceLastFeed,
  startFeed,
  stopFeed,
  suggestSide,
  switchSide,
  type Diaper,
  type DiaperKind,
  type Feed,
  type Side,
} from "./logic";

/** A fixed clock: 1 Jan 2026, 08:00 UTC. */
const T0 = Date.UTC(2026, 0, 1, 8, 0, 0);

const feed = (start: number, minutes: number, side: Side = "left"): Feed => ({
  id: `f${start}`,
  start,
  end: start + minutes * MINUTE,
  side,
  sideStart: null,
  leftMs: side === "left" ? minutes * MINUTE : 0,
  rightMs: side === "right" ? minutes * MINUTE : 0,
});

const diaper = (at: number, kind: DiaperKind): Diaper => ({ id: `d${at}${kind}`, at, kind });

describe("a nursing session", () => {
  it("starts running on the chosen side with nothing banked", () => {
    const f = startFeed(T0, "left");
    expect(f.end).toBeNull();
    expect(f.side).toBe("left");
    expect(f.sideStart).toBe(T0);
    expect(feedMs(f, T0)).toBe(0);
  });

  it("banks the time spent on a side when you switch", () => {
    const f = switchSide(startFeed(T0, "left"), T0 + 5 * MINUTE);
    expect(f.side).toBe("right");
    expect(f.sideStart).toBe(T0 + 5 * MINUTE);
    expect(f.leftMs).toBe(5 * MINUTE);
    expect(f.rightMs).toBe(0);
    expect(sideMs(f, "left", T0 + 5 * MINUTE)).toBe(5 * MINUTE);
    expect(sideMs(f, "right", T0 + 8 * MINUTE)).toBe(3 * MINUTE);
    expect(feedMs(f, T0 + 8 * MINUTE)).toBe(8 * MINUTE);
  });

  it("keeps both sides when you go left, right, left and finish", () => {
    let f = startFeed(T0, "left");
    f = switchSide(f, T0 + 5 * MINUTE);
    f = switchSide(f, T0 + 8 * MINUTE);
    f = stopFeed(f, T0 + 10 * MINUTE);
    expect(f.leftMs).toBe(7 * MINUTE);
    expect(f.rightMs).toBe(3 * MINUTE);
    expect(f.end).toBe(T0 + 10 * MINUTE);
    expect(f.sideStart).toBeNull();
    // A finished feed stops growing.
    expect(feedMs(f, T0 + 60 * MINUTE)).toBe(10 * MINUTE);
  });

  it("does not change a feed that already finished", () => {
    const done = feed(T0, 12);
    expect(stopFeed(done, T0 + 99 * MINUTE)).toEqual(done);
    expect(switchSide(done, T0 + 99 * MINUTE)).toEqual(done);
  });

  it("never produces negative time when the clock goes backwards", () => {
    const f = stopFeed(startFeed(T0, "left"), T0 - 5 * MINUTE);
    expect(f.end).toBe(T0);
    expect(feedMs(f, T0)).toBe(0);
    expect(sideMs(f, "left", T0 - 5 * MINUTE)).toBe(0);
  });

  it("finds the running feed", () => {
    const running = { ...startFeed(T0, "right") };
    expect(activeFeed([feed(T0 - HOUR, 10), running])).toBe(running);
    expect(activeFeed([feed(T0 - HOUR, 10)])).toBeUndefined();
  });
});

describe("which side comes next", () => {
  it("starts on the left when nothing is logged", () => {
    expect(suggestSide([])).toBe("left");
  });

  it("alternates after every finished feed", () => {
    expect(suggestSide([feed(T0, 10, "left")])).toBe("right");
    expect(suggestSide([feed(T0, 10, "right")])).toBe("left");
  });

  it("ignores a feed that is still running", () => {
    expect(suggestSide([feed(T0 - HOUR, 10, "right"), startFeed(T0, "right")])).toBe("left");
  });

  it("knows the opposite side", () => {
    expect(other("left")).toBe("right");
    expect(other("right")).toBe("left");
  });
});

describe("time since the last feed", () => {
  it("is null before the first feed and while nursing", () => {
    expect(sinceLastFeed([], T0)).toBeNull();
    expect(sinceLastFeed([startFeed(T0, "left")], T0 + MINUTE)).toBeNull();
  });

  it("counts from the end of the last finished feed", () => {
    const list = [feed(T0 - 3 * HOUR, 20), feed(T0 - HOUR, 15)];
    expect(sinceLastFeed(list, T0)).toBe(HOUR - 15 * MINUTE);
  });
});

describe("the last 24 hours", () => {
  const now = T0;
  const data = {
    feeds: [feed(now - 2 * HOUR, 20), feed(now - 1 * HOUR, 10, "right")],
    diapers: [
      diaper(now - DAY - HOUR, "dirty"), // outside the window
      diaper(now - 90 * MINUTE, "wet"),
      diaper(now - 30 * MINUTE, "both"),
    ],
  };

  it("counts feeds, nursing time and the average feed", () => {
    const s = dayStats(data, now);
    expect(s.feeds).toBe(2);
    expect(s.nursingMs).toBe(30 * MINUTE);
    expect(s.avgMs).toBe(15 * MINUTE);
  });

  it("measures the longest gap between feed starts", () => {
    expect(dayStats(data, now).longestGapMs).toBe(HOUR);
    expect(
      dayStats({ ...emptyData(), feeds: [feed(now - HOUR, 10)] }, now).longestGapMs,
    ).toBeNull();
  });

  it("counts wet and dirty diapers, with 'both' counting once each", () => {
    const s = dayStats(data, now);
    expect(s.diapers).toBe(2);
    expect(s.wet).toBe(2);
    expect(s.dirty).toBe(1);
  });

  it("includes the feed still running, and ignores anything older than the window", () => {
    const running = startFeed(now - 5 * MINUTE, "left");
    const s = dayStats({ feeds: [feed(now - DAY - MINUTE, 30), running], diapers: [] }, now);
    expect(s.feeds).toBe(1);
    expect(s.nursingMs).toBe(5 * MINUTE);
    expect(s.avgMs).toBeNull();
  });
});

describe("formatting", () => {
  it("formats the stopwatch as m:ss and h:mm:ss", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatDuration(3_600_000)).toBe("1:00:00");
    expect(formatDuration(-5000)).toBe("0:00");
  });

  it("formats longer spans in hours and minutes", () => {
    expect(formatSpan(45 * MINUTE)).toBe("45m");
    expect(formatSpan(80 * MINUTE)).toBe("1h 20m");
    expect(formatSpan(5 * MINUTE + 30_000)).toBe("5m");
    expect(formatSpan(0)).toBe("0m");
  });
});

describe("editing a feed's times", () => {
  it("keeps the left/right split in proportion", () => {
    const f: Feed = { ...feed(T0, 20), leftMs: 5 * MINUTE, rightMs: 15 * MINUTE };
    const longer = retimeFeed(f, T0, T0 + 40 * MINUTE);
    expect(longer.leftMs).toBe(10 * MINUTE);
    expect(longer.rightMs).toBe(30 * MINUTE);
    expect(longer.end).toBe(T0 + 40 * MINUTE);
    expect(longer.sideStart).toBeNull();
  });

  it("puts a feed with no banked time on the side it ended on", () => {
    const f: Feed = { ...feed(T0, 0), leftMs: 0, rightMs: 0 };
    expect(retimeFeed(f, T0, T0 + 10 * MINUTE).leftMs).toBe(10 * MINUTE);
  });
});

describe("reading stored data", () => {
  it("returns empty data for nothing or garbage", () => {
    expect(parseStored(null)).toEqual(emptyData());
    expect(parseStored("not json")).toEqual(emptyData());
    expect(parseStored("[]")).toEqual(emptyData());
  });

  it("drops malformed rows and keeps the valid ones", () => {
    const raw = JSON.stringify({
      feeds: [
        { id: "a", start: T0, end: T0 + 10 * MINUTE, side: "left", leftMs: 10 * MINUTE },
        { id: "b", start: "yesterday", side: "left" },
        { id: "c", start: T0, end: T0 + MINUTE, side: "middle" },
        {
          id: "d",
          start: T0 + 2 * MINUTE,
          end: T0 + 5 * MINUTE,
          side: "right",
          rightMs: 3 * MINUTE,
        },
      ],
      diapers: [
        { id: "x", at: T0, kind: "wet" },
        { id: "y", at: T0, kind: "soggy" },
      ],
    });
    const data = parseStored(raw);
    expect(data.feeds.map((f) => f.id)).toEqual(["a", "d"]);
    expect(data.diapers.map((d) => d.id)).toEqual(["x"]);
  });

  it("keeps only the latest feed still running", () => {
    const raw = JSON.stringify({
      feeds: [
        { id: "old", start: T0, side: "left", sideStart: T0 },
        { id: "new", start: T0 + MINUTE, side: "right", sideStart: T0 + MINUTE },
      ],
    });
    expect(parseStored(raw).feeds.map((f) => f.id)).toEqual(["new"]);
  });

  it("clamps negative totals, trims notes and sorts diapers", () => {
    const raw = JSON.stringify({
      feeds: [
        {
          id: "a",
          start: T0,
          end: T0 + MINUTE,
          side: "left",
          leftMs: -5,
          rightMs: -1,
          note: "x".repeat(400),
        },
      ],
      diapers: [
        { id: "late", at: T0 + HOUR, kind: "dirty" },
        { id: "early", at: T0, kind: "wet" },
      ],
    });
    const data = parseStored(raw);
    expect(data.feeds[0].leftMs).toBe(0);
    expect(data.feeds[0].rightMs).toBe(0);
    expect(data.feeds[0].note).toHaveLength(200);
    expect(data.diapers.map((d) => d.id)).toEqual(["early", "late"]);
  });
});
