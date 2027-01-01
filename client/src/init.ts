import { advanceTime } from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";

import { frame, init, resumeHosting, startGame } from "./index.ts";
import { Keyboard, Mouse } from "./input/index.ts";
import { takeInvite } from "./invite.ts";
import { getAtlas } from "./render/atlas.ts";
import { showMenu, showScreen, type AppContext } from "./ui/index.ts";
import { paintUiTextures } from "./ui/ui-textures.ts";

const updateCanvasBounds = (canvas: HTMLCanvasElement) => {
  const { width, height } = canvas.getBoundingClientRect();
  canvas.width = width;
  canvas.height = height;
};

const canvas = getElement<HTMLCanvasElement>("#canvas");
updateCanvasBounds(canvas);

const ctx =
  canvas.getContext("2d") ??
  raise(new Error(`Could not get a 2D rendering context for #${canvas.id}`));

const now = Date.now() / 1e3;
const appCtx: AppContext = {
  time: { now, start: now, lastFrame: now, delta: 0 },
  mouse: new Mouse(canvas),
  keyboard: new Keyboard(),
  canvas,
  ctx,
};

const state = init(appCtx);
// Taken at once, so that it doesn't stay in the address.
const invite = takeInvite();

window.onresize = () => {
  updateCanvasBounds(canvas);
};

let isReady = false;
let shownWorld: string | undefined;

const animate = () => {
  // Nothing can be drawn until the textures are there.
  if (getAtlas() != null) {
    if (!isReady) {
      isReady = true;
      paintUiTextures();
      showMenu();
      if (invite != null) {
        void startGame(state, { type: "invite", token: invite });
      } else {
        void resumeHosting(state);
      }
    }

    // A game is stepped once the server has said who the player is.
    if (state.playerId != null) {
      if (shownWorld !== state.worldId) {
        shownWorld = state.worldId;
        showScreen("game");
        // The canvas had no size while its screen was hidden.
        updateCanvasBounds(canvas);
      }

      advanceTime(appCtx.time, Date.now());
      frame(state, appCtx);
    }
    appCtx.keyboard.endFrame();
    appCtx.mouse.endFrame();
  }
  requestAnimationFrame(animate);
};
animate();
