import type { Pos } from "@colony-builder/shared";
import { pipe } from "niall-utils/functional";
import { vector } from "vectyped/functional";

export interface Camera {
  center: Pos;
  zoom: number;
}

const canvasHalfSize = ({ width, height }: HTMLCanvasElement): Pos =>
  vector.divide([width, height], 2);

export const toCanvasCoords = (
  canvas: HTMLCanvasElement,
  camera: Camera,
  worldPos: Pos
): Pos =>
  pipe(
    worldPos,
    vector.sub(camera.center),
    vector.multiply(2 ** camera.zoom),
    vector.add(canvasHalfSize(canvas))
  );

/** Where the world origin is on the canvas, rounded to a whole pixel. */
export const screenOrigin = (canvas: HTMLCanvasElement, camera: Camera): Pos =>
  pipe(toCanvasCoords(canvas, camera, [0, 0]), vector.round());

export const fromCanvasCoords = (
  canvas: HTMLCanvasElement,
  camera: Camera,
  canvasPos: Pos
): Pos =>
  pipe(
    canvasPos,
    vector.sub(canvasHalfSize(canvas)),
    vector.divide(2 ** camera.zoom),
    vector.add(camera.center)
  );
