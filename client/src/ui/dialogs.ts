import { carpenterDialog, inventoryDialog } from "./inventory.ts";
import { pileDialog } from "./pile.ts";
import { robotDialog } from "./robot.ts";

/** Every type of dialog, by the name it is opened under. */
export const dialogs = {
  inventory: inventoryDialog,
  robot: robotDialog,
  pile: pileDialog,
  // A site lists what it takes as a pile does its recipes.
  site: pileDialog,
  carpenter: carpenterDialog,
};
