import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, parseSettings } from "./settings";

describe("stored settings", () => {
  it("falls back to the defaults for nothing or garbage", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("[]")).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps the choices that were saved", () => {
    expect(
      parseSettings(
        '{"units":"oz","theme":"dark","palette":"mint","keepAwake":false,"bottleMl":150,"clock":"24"}',
      ),
    ).toEqual({
      units: "oz",
      theme: "dark",
      palette: "mint",
      keepAwake: false,
      bottleMl: 150,
      clock: "24",
    });
  });

  it("keeps a sensible default bottle size, and rounds it", () => {
    expect(parseSettings('{"bottleMl":90}').bottleMl).toBe(90);
    expect(parseSettings('{"bottleMl":90.4}').bottleMl).toBe(90);
  });

  it("ignores a default bottle size no bottle could hold", () => {
    expect(parseSettings('{"bottleMl":0}').bottleMl).toBe(DEFAULT_SETTINGS.bottleMl);
    expect(parseSettings('{"bottleMl":9000}').bottleMl).toBe(DEFAULT_SETTINGS.bottleMl);
    expect(parseSettings('{"bottleMl":"120"}').bottleMl).toBe(DEFAULT_SETTINGS.bottleMl);
  });

  it("ignores a colour the app does not offer", () => {
    expect(parseSettings('{"palette":"neon"}').palette).toBe(DEFAULT_SETTINGS.palette);
    expect(parseSettings('{"palette":"ocean"}').palette).toBe("ocean");
  });

  it("replaces only the fields that make no sense", () => {
    expect(parseSettings('{"units":"cups","theme":"light"}')).toEqual({
      ...DEFAULT_SETTINGS,
      theme: "light",
    });
  });
});
