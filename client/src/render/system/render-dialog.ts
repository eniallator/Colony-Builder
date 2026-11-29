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
      // The player's own is the only one they may use.
      renderInventoryDialog(world, entityId, entityId !== playerId);
      break;

    case "robot":
      renderRobotDialog(world, entityId);
      break;

    default:
      return checkExhausted(type);
  }
};
