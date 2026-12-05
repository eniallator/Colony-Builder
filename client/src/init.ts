import { getDataConfig, hasDataConfig } from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { addListener, getElement } from "niall-utils/ui";

import { app } from "./index.ts";
import { getAtlas } from "./render/atlas.ts";
import {
  Keyboard,
  Mouse,
  showScreen,
  type AppContext,
  type StatefulAppContext,
} from "./ui/index.ts";
import { paintUiTextures } from "./ui/ui-textures.ts";

const updateCanvasBounds = (canvas: HTMLCanvasElement) => {
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width;
  canvas.height = height;
};

const canvas = getElement<HTMLCanvasElement>("canvas");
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

let state = app.init(appCtx);
const statefulCtx: StatefulAppContext<typeof state> = {
  ...appCtx,
  getState: () => state,
  setState: newState => {
    state = newState;
  },
};

window.onresize = evt => {
  updateCanvasBounds(canvas);
  app.onResize?.(evt, statefulCtx);
};

let isShown = false;

/** Whether what the game draws from has arrived: the config, then the atlas. */
const isReady = (): boolean => hasDataConfig() && getAtlas() != null;

const animate = () => {
  if (app.animationFrame != null) {
    // Nothing is stepped until the server has sent the config and the
    // textures are there to draw with.
    if (isReady()) {
      if (!isShown) {
        isShown = true;
        paintUiTextures();
        showScreen("game");
        // The canvas had no size while its screen was hidden.
        updateCanvasBounds(canvas);
      }

      const { time } = statefulCtx;
      time.lastFrame = time.now;
      time.now = Date.now() / 1000;
      // Capped, so a long pause isn't stepped through at once.
      time.delta = Math.min(
        time.now - time.lastFrame,
        getDataConfig().time.maxDelta
      );

      app.animationFrame(statefulCtx);
      statefulCtx.keyboard.endFrame();
      statefulCtx.mouse.endFrame();
    }
    requestAnimationFrame(animate);
  }
};
animate();
