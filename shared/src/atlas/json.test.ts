import { describe, expect, it } from "vitest";

import { flatColoursOf, isAtlasJson } from "./json.ts";

// Sprite names are opaque, so these say what each one is for.
const validJson = {
  tileSize: 16,
  columns: 16,
  ink: { tintBase: 100, outline: "#101010", cut: "#ff00ff" },
  sprites: {
    variants: {
      mode: "variants",
      cells: [
        [0, 0],
        [1, 0],
      ],
      colour: "#4b8341",
      ground: 16,
    },
    timed: {
      mode: "frames",
      cells: [[2, 0]],
      colour: "#3a68a8",
      ground: 16,
      frameSec: 0.3,
    },
    moving: {
      mode: "frames",
      cells: [[3, 0]],
      colour: "#444444",
      ground: 16,
      stepPx: 2,
      raise: 3,
    },
  },
  composed: {
    looks: {
      creature: {
        slots: [
          {
            name: "body",
            default: "plain",
            parts: { plain: {}, dyed: { colours: { cloth: "#000000" } } },
          },
        ],
      },
    },
    sprites: { standing: { look: "creature", view: "down" } },
  },
} as const;

describe("isAtlasJson", () => {
  it("accepts a valid atlas", () => {
    expect(isAtlasJson(validJson)).toBe(true);
  });

  it("rejects an unknown mode", () => {
    const bad = {
      ...validJson,
      sprites: {
        variants: { ...validJson.sprites.variants, mode: "random" },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects a sprite with no colour", () => {
    const bad = {
      ...validJson,
      sprites: { variants: { mode: "variants", cells: [[0, 0]] } },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects malformed cells", () => {
    const bad = {
      ...validJson,
      sprites: {
        variants: {
          mode: "variants",
          cells: [[0]],
          colour: "#000000",
          ground: 16,
        },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects a sprite with no ground line", () => {
    const bad = {
      ...validJson,
      sprites: {
        variants: { mode: "variants", cells: [[0, 0]], colour: "#000000" },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects non-numeric animation timing", () => {
    const bad = {
      ...validJson,
      sprites: {
        timed: { ...validJson.sprites.timed, frameSec: "fast" },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects a non-numeric raise", () => {
    const bad = {
      ...validJson,
      sprites: {
        moving: { ...validJson.sprites.moving, raise: "high" },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects a non-integer row count", () => {
    const bad = {
      ...validJson,
      sprites: {
        variants: { ...validJson.sprites.variants, rows: "two" },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects a part whose name is no name", () => {
    const { creature } = validJson.composed.looks;
    const bad = {
      ...validJson,
      composed: {
        ...validJson.composed,
        looks: {
          creature: {
            slots: [{ ...creature.slots[0], default: "Not a name" }],
          },
        },
      },
    };
    expect(isAtlasJson(bad)).toBe(false);
  });

  it("rejects non-objects", () => {
    expect(isAtlasJson(undefined)).toBe(false);
    expect(isAtlasJson("atlas")).toBe(false);
  });
});

describe("flatColoursOf", () => {
  it("gives each sprite's colour by its name", () => {
    const colours = flatColoursOf(validJson);

    expect(colours?.("timed")).toBe(validJson.sprites.timed.colour);
    expect(colours?.("missing")).toBeUndefined();
  });

  it("has none for what is no atlas", () => {
    expect(flatColoursOf({ sprites: {} })).toBeUndefined();
  });
});
