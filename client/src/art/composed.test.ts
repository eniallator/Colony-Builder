import {
  unsafeColourName,
  unsafeLookName,
  unsafePartName,
  unsafeSlotName,
  type LookJson,
} from "@colony-builder/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  coloursOf,
  composedFrame,
  layerName,
  piecesOf,
  tintsOf,
} from "./composed.ts";
import { composeLayers, tinted } from "./layers.ts";

vi.mock("./layers.ts", () => ({ composeLayers: vi.fn(), tinted: vi.fn() }));

const [body, head] = [unsafeSlotName("body"), unsafeSlotName("head")];
const coat = unsafePartName("coat");
const vest = unsafePartName("vest");
const face = unsafePartName("face");
const cloth = unsafeColourName("cloth");
const skin = unsafeColourName("skin");

const look: LookJson = {
  slots: [
    {
      name: body,
      default: coat,
      parts: {
        [coat]: { colours: { [cloth]: "#111111" } },
        [vest]: { colours: { [cloth]: "#333333" } },
      },
    },
    {
      name: head,
      default: face,
      parts: { [face]: { colours: { [skin]: "#222222" } } },
    },
  ],
};
const nothing = { parts: {}, colours: {} };

describe("layerName", () => {
  it("is of a piece, in a colour, seen one way", () => {
    const name = layerName(
      unsafeLookName("a"),
      "b",
      unsafeColourName("c"),
      "d"
    );

    expect(name).toBe("composed_a_b_c_d");
  });
});

describe("piecesOf", () => {
  it("has the default part of each slot, in order", () => {
    expect(piecesOf(look, nothing)).toEqual([
      `${body}_${coat}`,
      `${head}_${face}`,
    ]);
  });

  it("has the part chosen", () => {
    const chosen = { ...nothing, parts: { [body]: vest } };

    expect(piecesOf(look, chosen)).toEqual([
      `${body}_${vest}`,
      `${head}_${face}`,
    ]);
  });

  it("passes over a part which there isn't", () => {
    const chosen = { ...nothing, parts: { [body]: unsafePartName("gone") } };

    expect(piecesOf(look, chosen)).toEqual(piecesOf(look, nothing));
  });
});

describe("coloursOf", () => {
  it("takes the default of the part which owns each", () => {
    expect(coloursOf(look, nothing)).toEqual({
      [cloth]: "#111111",
      [skin]: "#222222",
    });
    expect(
      coloursOf(look, { ...nothing, parts: { [body]: vest } })[cloth]
    ).toBe("#333333");
  });

  it("takes the colour chosen, unless it is no colour", () => {
    const chosen = {
      ...nothing,
      colours: { [cloth]: "#abcdef", [skin]: "pink" },
    };

    expect(coloursOf(look, chosen)).toEqual({
      [cloth]: "#abcdef",
      [skin]: "#222222",
    });
  });
});

describe("tintsOf", () => {
  it("has each colour, and the layer which keeps its own", () => {
    expect(tintsOf(look, nothing)).toEqual([
      [cloth, "#111111"],
      [skin, "#222222"],
      ["fixed", undefined],
    ]);
  });
});

describe("composedFrame", () => {
  const lookName = unsafeLookName("thing");
  const ink = { tintBase: 100, outline: "#000000", cut: "#ff00ff" };
  const plain = Uint8ClampedArray.of(1);
  const dyed = Uint8ClampedArray.of(2);
  const drawn = Uint8ClampedArray.of(3);
  const layers = [
    layerName(lookName, `${body}_${coat}`, cloth, "down"),
    layerName(lookName, `${head}_${face}`, "fixed", "down"),
    layerName(lookName, "hold_behind", "fixed", "down"),
    layerName(lookName, "hold_front", "fixed", "down"),
  ];
  const layerOf = vi.fn((name: string) =>
    layers.includes(name) ? plain : undefined
  );
  const frameOf = (overlay?: string) =>
    composedFrame(
      layerOf,
      look,
      { look: lookName, view: "down", overlay },
      nothing,
      1,
      2,
      ink,
      [4, 4]
    );

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(tinted).mockReturnValue(dyed);
    vi.mocked(composeLayers).mockReturnValue(drawn);
  });

  it("stacks the layers there are, tinting those with a colour", () => {
    expect(frameOf()).toBe(drawn);

    expect(tinted).toHaveBeenCalledExactlyOnceWith(
      plain,
      "#111111",
      ink.tintBase
    );
    expect(composeLayers).toHaveBeenCalledExactlyOnceWith(
      [4, 4],
      { behind: [], body: [dyed, plain], front: [] },
      ink.outline,
      ink.cut
    );
  });

  it("puts an overlay around the parts, on a frame of its own", () => {
    frameOf("hold");

    expect(composeLayers).toHaveBeenCalledWith(
      [4, 4],
      { behind: [plain], body: [dyed, plain], front: [plain] },
      ink.outline,
      ink.cut
    );
    expect(layerOf).toHaveBeenCalledWith(layers[0], 2);
    expect(layerOf).toHaveBeenCalledWith(layers[3], 1);
  });
});
