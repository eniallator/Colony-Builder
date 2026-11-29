import {
  predictionSystems,
  type ClientMessage,
  type EntityId,
  type System,
} from "@colony-builder/shared";

import {
  prepareRender,
  renderAboveGround,
  renderDialog,
  renderHUD,
  renderTiles,
} from "./render/system/index.ts";
import type { Camera } from "./ui/camera.ts";
import type { PointerDetails } from "./ui/clickable.ts";
import type { Dialog } from "./ui/dialog.ts";
import type { Keyboard } from "./ui/keyboard.ts";
import type { Mouse } from "./ui/mouse.ts";
import type { Picking } from "./ui/picking.ts";
import type { Stateful } from "./ui/types.ts";

export type ClientSystem = System<{
  playerId?: EntityId;
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  camera: Camera;
  dialog: Stateful<Dialog | null>;
  picking: Stateful<Picking | null>;
  pointerDetails: Stateful<PointerDetails>;
  send: (message: ClientMessage) => void;
  mouse: Mouse;
  keyboard: Keyboard;
}>;

export const clientSystems: ClientSystem[] = [
  ...predictionSystems(),
  prepareRender,
  renderTiles,
  renderAboveGround,
  renderHUD,
  renderDialog,
];
