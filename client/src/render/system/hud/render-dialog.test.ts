import {
  createRobot,
  defaultWorldConfig,
  itemTypes,
  World,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { updateTabs, type Dialog } from "../../../ui/dialog/dialog.ts";
import { createStateful } from "../../../ui/types.ts";
import { renderDialog } from "./render-dialog.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

vi.mock(import("../../../ui/dialog/dialog.ts"), async importOriginal => ({
  ...(await importOriginal()),
  updateTabs: vi.fn(),
}));

describe("renderDialog", () => {
  let element: HTMLDialogElement;

  beforeEach(() => {
    document.body.replaceChildren();
    element = addTestDialog();
  });

  // Renders a dialog of `type` about a new robot, or no dialog.
  const run = (type?: Dialog["type"]) => {
    const world = new World();
    const entityId = createRobot(world);
    const shown = type != null ? { type, entityId } : null;
    renderDialog(
      createSystemArgs({
        world,
        dialog: createStateful<Dialog | null>(shown),
      })
    );
  };

  const filled = () =>
    ["ul", "ol"].filter(list => getElement(list, element).children.length > 0);

  it("draws nothing while no dialog is showing", () => {
    run();

    expect(filled()).toEqual([]);
    expect(updateTabs).not.toHaveBeenCalled();
  });

  it("updates which tabs of the dialog are shown", () => {
    const world = new World();
    const playerId = createRobot(world);
    const shown: Dialog = { type: "inventory", entityId: playerId };

    renderDialog(
      createSystemArgs({
        world,
        playerId,
        dialog: createStateful<Dialog | null>(shown),
      })
    );

    expect(updateTabs).toHaveBeenCalledExactlyOnceWith(shown, world, playerId);
  });

  it.each([
    ["inventory", ["ul"]],
    ["robot", ["ul", "ol"]],
    ["process", ["ul"]],
  ] as const)("keeps every tab of the %s dialog up to date", (type, lists) => {
    run(type);

    expect(filled()).toEqual(lists);
  });

  it.each([true, false])(
    "lets items be placed from the player's own inventory only: %s",
    own => {
      const world = new World();
      const entityId = createRobot(world);
      const itemType =
        itemTypes.find(
          tpe => defaultWorldConfig.placing.placeables[tpe] != null
        ) ?? raise(new Error("Nothing can be placed"));
      world.entities.get(entityId, "inventory").items[itemType] = { count: 1 };

      renderDialog(
        createSystemArgs({
          world,
          playerId: own ? entityId : createRobot(world),
          dialog: createStateful<Dialog | null>({
            type: "inventory",
            entityId,
          }),
        })
      );

      expect(getElement<HTMLButtonElement>(".place", element).disabled).toBe(
        !own
      );
    }
  );
});
