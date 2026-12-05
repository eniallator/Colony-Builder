import { predictionSystems, type System } from "@colony-builder/shared";

import {
  prepareRender,
  renderAboveGround,
  renderDialog,
  renderFogBackdrop,
  renderFogEdge,
  renderFogIntro,
  renderHUD,
  renderTiles,
} from "./render/system/index.ts";
import type { State } from "./state.ts";
import type { Keyboard } from "./ui/keyboard.ts";
import type { Mouse } from "./ui/mouse.ts";

export type ClientSystem = System<
  {
    ctx: CanvasRenderingContext2D;
    canvas: HTMLCanvasElement;
    mouse: Mouse;
    keyboard: Keyboard;
  } & State
>;
// no-named-type: this is the name; taking the parameter keeps the two in step.
export type ClientSystemContext = Parameters<ClientSystem>[0];

export const clientSystems: ClientSystem[] = [
  ...predictionSystems(),
  prepareRender,
  renderFogBackdrop,
  renderTiles,
  renderFogEdge,
  renderAboveGround,
  renderFogIntro,
  renderHUD,
  renderDialog,
];
