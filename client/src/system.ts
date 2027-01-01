import { predictionSystems, type System } from "@little-foundry/shared";

import type { Keyboard, Mouse } from "./input/index.ts";
import {
  prepareRender,
  renderAboveGround,
  renderDialog,
  renderFogBackdrop,
  renderFogEdge,
  renderFogIntro,
  renderHUD,
  renderNameTags,
  renderTiles,
} from "./render/system/index.ts";
import type { State } from "./state.ts";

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
  renderNameTags,
  renderFogIntro,
  renderHUD,
  renderDialog,
];
