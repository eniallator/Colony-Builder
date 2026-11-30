import { checkExhausted } from "niall-utils/core";

import type { ClientSystem } from "../../system.ts";
import { renderInventoryDialog } from "../../ui/inventory.ts";
import { renderRobotDialog } from "../../ui/robot.ts";

/** Keeps the open dialog in sync with what it is showing. */
export const renderDialog: ClientSystem = ({ dialog, world, playerId }) => {
  if (dialog.value == null) return;

  const { type, entityId } = dialog.value;
  switch (type) {
    case "inventory":
      renderInventoryDialog(world, entityId, entityId !== playerId);
      break;

    // Every tab, so each is up to date as soon as it is shown.
    case "robot":
      renderRobotDialog(world, entityId);
      renderInventoryDialog(world, entityId, entityId !== playerId);
      break;

    default:
      return checkExhausted(type);
  }
};
