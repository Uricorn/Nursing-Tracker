import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "./settings";

describe("stored settings", () => {
  it("falls back to the defaults for nothing or garbage", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("[]")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps the choices that were saved", () => {
    expect(parseSettings('{"units":"oz","theme":"dark","keepAwake":false}')).toEqual({
      units: "oz",
      theme: "dark",
      keepAwake: false,
    });
  });

  it("replaces only the fields that make no sense", () => {
    expect(parseSettings('{"units":"cups","theme":"light"}')).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "light",
    });
  });
});
