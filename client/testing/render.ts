import { World } from "@colony-builder/shared";
import { toElement } from "niall-utils/ui";
import { vi, type Mock } from "vitest";

import { INITIAL_POINTER_DETAILS } from "#src/input/clickable";
import { Keyboard } from "#src/input/keyboard";
import { Mouse } from "#src/input/mouse";
import type { Picking } from "#src/input/picking";
import type { Atlas, AtlasSprite } from "#src/render/atlas";
import type { ClientSystemContext } from "#src/system";
import type { Dialog } from "#src/ui/dialog/dialog";
import { createStateful } from "#src/ui/types";

// Helpers for testing what the render systems draw. jsdom cannot draw, so the
// canvas context is a recorder, and the atlas is built from plain objects.

export const CANVAS_SIZE = [100, 50] as const;
export const TILE_SIZE = 16;

// Stands in for `Path2D`, which jsdom does not have.
export class FakePath {
  readonly rects: [x: number, y: number, width: number, height: number][] = [];

  rect(...rect: [x: number, y: number, width: number, height: number]) {
    this.rects.push(rect);
  }
}

// Stands in for the `CanvasPattern` a context makes from a bitmap.
export class FakePattern {
  readonly setTransform: Mock<(transform: DOMMatrix2DInit) => void> = vi.fn();
}

type DrawImage = (
  sheet: unknown,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) => void;

export interface FakeContext {
  // The context to give to what is being tested.
  ctx: CanvasRenderingContext2D;
  // The same context, with its recording methods typed as mocks.
  context: {
    fillStyle: unknown;
    globalAlpha: number;
    imageSmoothingEnabled: boolean;
    createPattern: Mock<
      (bitmap: ImageBitmap, repetition: string) => FakePattern | null
    >;
    fill: Mock<(path: unknown) => void>;
    fillRect: Mock<(...rect: number[]) => void>;
    clearRect: Mock<(...rect: number[]) => void>;
    drawImage: Mock<DrawImage>;
    save: Mock<() => void>;
    restore: Mock<() => void>;
    translate: Mock<(x: number, y: number) => void>;
    scale: Mock<(x: number, y: number) => void>;
    fillText: Mock<(text: string, x: number, y: number) => void>;
    measureText: Mock<(text: string) => { width: number }>;
    font: string;
  };
  // Each `fill` and `fillRect`, in order, with the fill style it used.
  painted: { style: unknown; shape: unknown }[];
}

/**
 * A 2d context that records what is painted: each `fill` and `fillRect`, with
 * the fill style it was painted in.
 */
export const createFakeContext = (): FakeContext => {
  const painted: FakeContext["painted"] = [];
  const context: FakeContext["context"] = {
    fillStyle: "",
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    createPattern: vi.fn(
      (_bitmap: ImageBitmap, _repetition: string): FakePattern | null =>
        new FakePattern()
    ),
    fill: vi.fn((path: unknown) => {
      painted.push({ style: context.fillStyle, shape: path });
    }),
    fillRect: vi.fn((...rect: number[]) => {
      painted.push({ style: context.fillStyle, shape: rect });
    }),
    clearRect: vi.fn<(...rect: number[]) => void>(),
    drawImage: vi.fn<DrawImage>(),
    save: vi.fn<() => void>(),
    restore: vi.fn<() => void>(),
    translate: vi.fn<(x: number, y: number) => void>(),
    scale: vi.fn<(x: number, y: number) => void>(),
    fillText: vi.fn<(text: string, x: number, y: number) => void>(),
    // Every letter is as wide as half a tile.
    measureText: vi.fn((text: string) => ({
      width: (text.length * TILE_SIZE) / 2,
    })),
    font: "",
  };
  return {
    ctx: context as unknown as CanvasRenderingContext2D,
    context,
    painted,
  };
};

// The sheet column of each cell a fake context drew, in order.
export const drawnColumns = ({
  drawImage,
}: Pick<FakeContext["context"], "drawImage">): number[] =>
  drawImage.mock.calls.map(([, sx]) => sx / TILE_SIZE);

// Everything a client system is given, on a canvas of `CANVAS_SIZE`.
export const createSystemArgs = (
  overrides: Partial<ClientSystemContext> = {}
): ClientSystemContext => {
  const canvas = toElement("<canvas></canvas>");
  canvas.width = CANVAS_SIZE[0];
  canvas.height = CANVAS_SIZE[1];
  return {
    world: new World(),
    canvas,
    ctx: createFakeContext().ctx,
    camera: { center: [0, 0], zoom: 0 },
    time: { now: 1, start: 0, lastFrame: 0.99, delta: 0.01 },
    mouse: new Mouse(canvas),
    keyboard: new Keyboard(),
    pointerDetails: createStateful(INITIAL_POINTER_DETAILS),
    dialog: createStateful<Dialog | null>(null),
    picking: createStateful<Picking | null>(null),
    send: vi.fn(),
    ...overrides,
  };
};

// A one-frame sprite whose bitmap is a plain object.
export const spriteOf = (
  overrides: Partial<AtlasSprite> = {}
): AtlasSprite => ({
  mode: "frames",
  cells: [[0, 0]],
  colour: "#123456",
  ground: TILE_SIZE,
  frames: [{} as ImageBitmap],
  ...overrides,
});

export const atlasOf = (sprites: Record<string, AtlasSprite>): Atlas => ({
  tileSize: TILE_SIZE,
  ink: { tintBase: 128, outline: "#000000", cut: "#ff00ff" },
  sheet: {} as ImageBitmap,
  sprites: new Map(Object.entries(sprites)),
  composed: { looks: {}, sprites: {} },
});
