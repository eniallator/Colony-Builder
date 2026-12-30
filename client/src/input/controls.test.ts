import { unsafeEntityId, type EntityId } from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getClientConfig,
  setClientConfig,
  type ControlName,
} from "../config/index.ts";
import type { State } from "../state.ts";
import { openDialog } from "../ui/index.ts";
import { pressControl, zoomBy } from "./controls.ts";
import { standInModal } from "#test/modal";

vi.mock("../ui/index.ts", () => ({ openDialog: vi.fn() }));

const { minZoom, maxZoom } = getClientConfig().camera;

const playerId = unsafeEntityId(1);

// Only what a control reads.
const stateAt = (zoom: number, player: EntityId | null = playerId) =>
  ({
    camera: { zoom },
    dialog: {},
    playerId: player ?? undefined,
  }) as unknown as State;

const press = (
  code: string,
  state: State = stateAt(minZoom),
  modifiers: KeyboardEventInit = {}
) => {
  const init = { code, cancelable: true, ...modifiers };
  const evt = new KeyboardEvent("keydown", init);
  pressControl(evt, state);
  return evt;
};

const keyFor = (control: ControlName) =>
  getClientConfig().controls[control].code;

const dialog = () => getElement<HTMLDialogElement>("#dialog");

beforeEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = `
    <main data-screen="game">
      <dialog id="dialog"></dialog>
      <dialog id="other"></dialog>
    </main>`;
  document.querySelectorAll("dialog").forEach(standInModal);
});

afterEach(() => {
  Reflect.deleteProperty(document, "fullscreenElement");
});

describe("zoomBy", () => {
  it.each([
    ["in", minZoom, 1, minZoom + 1],
    ["no further in than the limit", maxZoom, 1, maxZoom],
    ["no further out than the limit", minZoom, -1, minZoom],
    ["to within the limits", maxZoom + 3, 0, maxZoom],
  ])("zooms %s", (_name, from, step, to) => {
    const state = stateAt(from);

    zoomBy(state, step);

    expect(state.camera.zoom).toBe(to);
  });
});

describe("pressControl", () => {
  it("leaves a key which is no control alone", () => {
    const evt = press("KeyQ");

    expect(evt.defaultPrevented).toBe(false);
    expect(openDialog).not.toHaveBeenCalled();
  });

  it.each([
    ["zoomIn", 1],
    ["zoomOut", -1],
  ] as const)("zooms on the key for %s", (control, step) => {
    const state = stateAt(minZoom + 1);

    expect(press(keyFor(control), state).defaultPrevented).toBe(true);

    expect(state.camera.zoom).toBe(minZoom + 1 + step);
  });

  it("takes the modifiers bound, and no others", () => {
    const { controls } = getClientConfig();
    setClientConfig({
      ...getClientConfig(),
      controls: {
        ...controls,
        zoomIn: { ...controls.zoomIn, ctrl: true },
      },
    });
    const state = stateAt(minZoom);

    press(keyFor("zoomIn"), state);
    press(keyFor("zoomIn"), state, { ctrlKey: true, shiftKey: true });
    expect(state.camera.zoom).toBe(minZoom);

    press(keyFor("zoomIn"), state, { ctrlKey: true });
    expect(state.camera.zoom).toBe(minZoom + 1);
  });

  describe("fullscreen", () => {
    it("goes fullscreen", () => {
      const request = vi.fn(() => Promise.resolve());
      document.documentElement.requestFullscreen = request;

      press(keyFor("fullscreen"));

      expect(request).toHaveBeenCalledOnce();
    });

    it("leaves it", () => {
      const exit = vi.fn(() => Promise.resolve());
      document.exitFullscreen = exit;
      Object.defineProperty(document, "fullscreenElement", {
        value: getElement("main"),
        configurable: true,
      });

      press(keyFor("fullscreen"));

      expect(exit).toHaveBeenCalledOnce();
    });
  });

  describe("inventory", () => {
    it("opens the player's inventory over a game", () => {
      const state = stateAt(minZoom);

      press(keyFor("inventory"), state);

      expect(openDialog).toHaveBeenCalledExactlyOnceWith(state.dialog, {
        type: "inventory",
        entityId: playerId,
      });
    });

    it("closes the dialog showing", () => {
      dialog().showModal();

      press(keyFor("inventory"));

      expect(dialog().open).toBe(false);
      expect(openDialog).not.toHaveBeenCalled();
    });

    it("does nothing before the player is known", () => {
      press(keyFor("inventory"), stateAt(minZoom, null));

      expect(openDialog).not.toHaveBeenCalled();
    });

    it("does nothing off the game screen", () => {
      getElement("main").dataset["screen"] = "menu";

      press(keyFor("inventory"));

      expect(openDialog).not.toHaveBeenCalled();
    });

    it("does nothing under another modal", () => {
      getElement<HTMLDialogElement>("#other").showModal();

      press(keyFor("inventory"));

      expect(openDialog).not.toHaveBeenCalled();
    });
  });
});
