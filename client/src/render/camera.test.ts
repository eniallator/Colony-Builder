import type { Pos } from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { toElement } from "niall-utils/ui";
import { vector } from "vectyped/functional";
import { describe, expect, it } from "vitest";

import {
  fromCanvasCoords,
  screenOrigin,
  toCanvasCoords,
  type Camera,
} from "./camera.ts";
import { CANVAS_SIZE, createSystemArgs } from "#test/render";

const canvas = toElement("<canvas></canvas>");
canvas.width = 100;
canvas.height = 50;

const camera = (zoom: number): Camera => ({
  center: [10, 10],
  zoom,
});

describe("toCanvasCoords", () => {
  it("puts the camera centre in the middle of the canvas", () => {
    expect(toCanvasCoords(canvas, camera(0), [10, 10])).toEqual([50, 25]);
  });

  it("offsets from the centre", () => {
    expect(toCanvasCoords(canvas, camera(0), [11, 12])).toEqual([51, 27]);
  });

  it("scales offsets by two to the power of the zoom", () => {
    expect(toCanvasCoords(canvas, camera(1), [11, 12])).toEqual([52, 29]);
    expect(toCanvasCoords(canvas, camera(-1), [12, 14])).toEqual([51, 27]);
  });

  it("does not mutate its inputs", () => {
    const view = camera(1);
    const world: Pos = [11, 12];

    toCanvasCoords(canvas, view, world);

    expect(view.center).toEqual([10, 10]);
    expect(world).toEqual([11, 12]);
  });
});

describe("screenOrigin", () => {
  const middle = vector.divide(CANVAS_SIZE, 2);
  const { canvas: systemCanvas } = createSystemArgs();

  it("is the middle of the canvas when the camera is centred on the origin", () => {
    const centred: Camera = { center: [0, 0], zoom: 0 };

    expect(screenOrigin(systemCanvas, centred)).toEqual(middle);
  });

  it("moves away from the camera by the zoom, to a whole pixel", () => {
    const zoom = 2;
    const center: Pos = [1.1, -0.3];

    expect(screenOrigin(systemCanvas, { center, zoom })).toEqual(
      pipe(
        middle,
        vector.sub(vector.multiply(center, 2 ** zoom)),
        vector.round()
      )
    );
  });
});

describe("fromCanvasCoords", () => {
  it("maps the canvas middle to the camera centre", () => {
    expect(fromCanvasCoords(canvas, camera(0), [50, 25])).toEqual([10, 10]);
  });

  it("scales offsets by two to the power of the zoom", () => {
    expect(fromCanvasCoords(canvas, camera(1), [52, 29])).toEqual([11, 12]);
  });

  it("does not mutate its inputs", () => {
    const view = camera(1);
    const screen: Pos = [52, 29];

    fromCanvasCoords(canvas, view, screen);

    expect(view.center).toEqual([10, 10]);
    expect(screen).toEqual([52, 29]);
  });

  it("inverts toCanvasCoords", () => {
    const view = camera(2);
    const world: Pos = [-3.5, 7.25];

    const screen = toCanvasCoords(canvas, view, world);

    expect(fromCanvasCoords(canvas, view, screen)).toEqual(world);
  });
});
