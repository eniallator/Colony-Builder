import { typedToEntries } from "niall-utils/data";
import { clamp } from "niall-utils/math";
import { getElement } from "niall-utils/ui";

import {
  controlNames,
  getClientConfig,
  type ControlName,
} from "../config/index.ts";
import type { State } from "../state.ts";
import { openDialog } from "../ui/index.ts";
import { modifiersOf } from "./keyboard.ts";

// Zooms by `step`, keeping within the limits.
export const zoomBy = ({ camera }: State, step: number): void => {
  const { minZoom, maxZoom } = getClientConfig().camera;
  camera.zoom = clamp(camera.zoom + step, minZoom, maxZoom);
};

// What each control does.
const ACTIONS: Record<ControlName, (state: State) => void> = {
  fullscreen: () => {
    // The whole page, as popups and tooltips are added to its body.
    void (document.fullscreenElement != null
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen());
  },
  // Closes the dialog showing, or else opens the inventory over a game.
  inventory: ({ dialog, playerId: entityId }) => {
    const element = getElement<HTMLDialogElement>("#dialog");
    if (element.open) {
      element.close();
    } else if (
      entityId != null &&
      getElement("main").dataset["screen"] === "game" &&
      document.querySelector("dialog[open]") == null
    ) {
      openDialog(dialog, { type: "inventory", entityId });
    }
  },
  zoomIn: state => {
    zoomBy(state, 1);
  },
  zoomOut: state => {
    zoomBy(state, -1);
  },
};

// Does whatever the pressed key is a control for, if any.
export const pressControl = (evt: KeyboardEvent, state: State): void => {
  const { controls } = getClientConfig();
  const held = typedToEntries(modifiersOf(evt));
  const control = controlNames.find(name => {
    const binding = controls[name];
    return (
      binding.code === evt.code &&
      held.every(([modifier, down]) => (binding[modifier] === true) === down)
    );
  });
  if (control == null) return;

  // Or the key would be typed into whatever it focuses.
  evt.preventDefault();
  ACTIONS[control](state);
};
