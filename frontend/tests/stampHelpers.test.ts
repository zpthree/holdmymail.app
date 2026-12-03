import { describe, expect, it } from "bun:test";
import { contrastInk } from "../src/lib/contrastInk";
import {
  isStampColor,
  resolveStampColor,
  STAMP_COLOR_NAMES,
  STAMP_COLORS,
  stampColorForId,
} from "../src/lib/stampColors";

describe("contrastInk", () => {
  it("returns #000 for light hex colors and #fff for dark hex colors", () => {
    expect(contrastInk("#ffffff")).toBe("#000");
    expect(contrastInk("#fff")).toBe("#000");
    expect(contrastInk("#ffdf00")).toBe("#000");
    expect(contrastInk("#000000")).toBe("#fff");
    expect(contrastInk("#000")).toBe("#fff");
    expect(contrastInk("#365d38")).toBe("#fff");
  });

  it("falls back to #fff for non-hex CSS values", () => {
    expect(contrastInk("rgb(255, 255, 255)")).toBe("#fff");
    expect(contrastInk("not-a-color")).toBe("#fff");
  });
});

describe("stampColors", () => {
  it("identifies and resolves named stamp presets", () => {
    for (const name of STAMP_COLOR_NAMES) {
      expect(isStampColor(name)).toBe(true);
      expect(resolveStampColor(name)).toBe(STAMP_COLORS[name]);
    }
    expect(isStampColor("unknown")).toBe(false);
    expect(resolveStampColor("#123456")).toBe("#123456");
  });

  it("deterministically maps IDs to valid hash palette colors", () => {
    const first = stampColorForId("digest-abc-123");
    const second = stampColorForId("digest-abc-123");
    expect(first).toBe(second);
    expect(isStampColor(first)).toBe(true);
  });
});
