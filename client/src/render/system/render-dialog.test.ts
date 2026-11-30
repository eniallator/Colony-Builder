import {
  createRobot,
  itemIds,
  placeables,
  World,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it } from "vitest";

import { addTestDialog } from "../../ui/dialog-test-utils.ts";
import type { Dialog } from "../../ui/dialog.ts";
import { createStateful } from "../../ui/types.ts";
import { renderDialog } from "./render-dialog.ts";
import { createSystemArgs } from "./render-test-utils.ts";

describe("renderDialog", () => {
  let element: HTMLDialogElement;

  beforeEach(() => {
    document.body.replaceChildren();
    element = addTestDialog();
  });

  /** Renders a dialog of `type` about a new robot, or no dialog. */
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
  });

  it.each([
    ["inventory", ["ul"]],
    ["robot", ["ul", "ol"]],
  ] as const)("keeps every tab of the %s dialog up to date", (type, lists) => {
    run(type);

    expect(filled()).toEqual(lists);
  });

  it.each([true, false])(
    "lets items be placed from the player's own inventory only: %s",
    own => {
      const world = new World();
      const entityId = createRobot(world);
      const itemId =
        itemIds.find(id => placeables[id] != null) ??
        raise(new Error("Nothing can be placed"));
      world.entities.get(entityId, "inventory")[itemId] = {
        count: 1,
        data: true,
      };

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

  it("throws for a dialog it does not know", () => {
    expect(() => {
      run("unknown" as Dialog["type"]);
    }).toThrow("Value not exhausted");
  });
});
