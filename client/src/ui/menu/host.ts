import { addListener, getElement } from "niall-utils/ui";
import { buttonContent, createParsers } from "seriform";

import type { SavedWorld } from "../../worlds/index.ts";
import { setupForm } from "../form.ts";
import { passwordParser } from "../parsers.ts";
import type { GameChoice } from "./types.ts";

// Gives the way to ask for the password a world is to be hosted with.
export const setupHostDialog = (
  play: (choice: GameChoice) => void
): ((world: SavedWorld) => void) => {
  const dialog = getElement<HTMLDialogElement>("#host-dialog");
  let toHost: SavedWorld | undefined;
  const empty = setupForm(
    getElement("#host-world"),
    createParsers({
      "host-password": passwordParser("Password (optional)"),
      "host-start": buttonContent({ text: "Start" }),
    }),
    values => {
      empty();
      dialog.close();
      if (toHost != null) {
        const password = values["host-password"];
        play({ type: "world", world: toHost, host: { password } });
      }
    }
  );
  addListener(getElement("#host-cancel"), "click", () => {
    empty();
    dialog.close();
  });

  return world => {
    toHost = world;
    getElement("#host-name").textContent = world.name;
    dialog.showModal();
  };
};
