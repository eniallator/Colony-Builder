import { inventoryDialog } from "./inventory.ts";
import { pileDialog } from "./pile.ts";
import { robotDialog } from "./robot.ts";

/** Every type of dialog, by the name it is opened under. */
export const dialogs = {
  inventory: inventoryDialog,
  robot: robotDialog,
  pile: pileDialog,
};
