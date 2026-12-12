import { inventoryDialog } from "./inventory.ts";
import { pileDialog } from "./pile.ts";
import { robotDialog } from "./robot.ts";

/** Every type of dialog, by the name it is opened under. */
export const dialogs = {
  inventory: inventoryDialog,
  robot: robotDialog,
  // What has a process: recipes to choose from and a stock to fill, or for a
  // site, what it takes.
  process: pileDialog,
};
