import { advanceTime, hasDataConfig } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";

import { frame, init } from "./index.ts";
import { Keyboard, Mouse } from "./input/index.ts";
import { getAtlas } from "./render/atlas.ts";
import { showScreen, type AppContext } from "./ui/index.ts";
import { paintUiTextures } from "./ui/ui-textures.ts";

const updateCanvasBounds = (canvas: HTMLCanvasElement) => {
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width;
  canvas.height = height;
};

const canvas = getElement<HTMLCanvasElement>("#canvas");
updateCanvasBounds(canvas);

addListener(getElement("#fullscreen-btn"), "click", () => {
  void (document.fullscreenElement != null
    ? document.exitFullscreen()
    : getElement("main").requestFullscreen());
});

const ctx =
  canvas.getContext("2d") ??
  raise(
    new Error(
      `Could not get a 2D rendering context for element ${JSON.stringify(canvas)}`
    )
  );

const now = Date.now() / 1000;
const appCtx: AppContext = {
  time: { now, start: now, lastFrame: now, delta: 0 },
  mouse: new Mouse(canvas),
  keyboard: new Keyboard(),
  canvas,
  ctx,
};

const state = init(appCtx);

window.onresize = () => {
  updateCanvasBounds(canvas);
};

let isShown = false;

/** Whether what the game draws from has arrived: the config, then the atlas. */
const isReady = (): boolean => hasDataConfig() && getAtlas() != null;

const animate = () => {
  // Nothing is stepped until the server has sent the config and the textures
  // are there to draw with.
  if (isReady()) {
    if (!isShown) {
      isShown = true;
      paintUiTextures();
      showScreen("game");
      // The canvas had no size while its screen was hidden.
      updateCanvasBounds(canvas);
    }

    advanceTime(appCtx.time, Date.now());

    frame(state, appCtx);
    appCtx.keyboard.endFrame();
    appCtx.mouse.endFrame();
  }
  requestAnimationFrame(animate);
};
animate();
