import { raise } from "niall-utils/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { REFUSED_COLOUR, REFUSED_WASH, refusedAtlas } from "./refused-atlas.ts";
import { atlasOf, spriteOf } from "#test/render";

describe("refusedAtlas", () => {
  const context = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    globalCompositeOperation: "source-over",
    fillStyle: "",
  };
  const bitmap = {} as ImageBitmap;
  const getContext = vi.fn<() => typeof context | null>();
  const made = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    getContext.mockReturnValue(context);
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        constructor(width: number, height: number) {
          made(width, height);
        }
        getContext = getContext;
        transferToImageBitmap = () => bitmap;
      }
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const atlas = () => atlasOf({ only: spriteOf({ colour: "#123456" }) });

  it("washes the sheet red, only where it is already drawn", () => {
    const given = atlas();

    const red = refusedAtlas(given);

    const { width, height } = given.sheet;
    expect(made).toHaveBeenCalledExactlyOnceWith(width, height);
    expect(context.drawImage).toHaveBeenCalledExactlyOnceWith(
      given.sheet,
      0,
      0
    );
    expect(context.globalCompositeOperation).toBe("source-atop");
    expect(context.fillStyle).toBe(REFUSED_WASH);
    expect(context.fillRect).toHaveBeenCalledExactlyOnceWith(
      0,
      0,
      width,
      height
    );
    expect(red.sheet).toBe(bitmap);
  });

  it("turns every sprite's flat colour red, leaving the atlas given as it was", () => {
    const given = atlas();

    const red = refusedAtlas(given);

    expect(red.sprites.get("only")?.colour).toBe(REFUSED_COLOUR);
    expect(red.tileSize).toBe(given.tileSize);
    expect(
      given.sprites.get("only")?.colour ?? raise(new Error("No sprite"))
    ).toBe("#123456");
  });

  it("makes each atlas red only once", () => {
    const given = atlas();

    expect(refusedAtlas(given)).toBe(refusedAtlas(given));
    expect(made).toHaveBeenCalledOnce();
  });

  it("throws where there is no context to draw with", () => {
    getContext.mockReturnValue(null);

    expect(() => refusedAtlas(atlas())).toThrow();
  });
});
