import { addListener, getElement } from "niall-utils/ui";
import { buttonContent, createParsers, textParser } from "seriform";

import { setupForm } from "../form.ts";
import { passwordParser, roomCodeParser } from "../parsers.ts";
import { showScreen } from "../screen.ts";
import type { GameChoice } from "./types.ts";

export const setupJoin = (play: (choice: GameChoice) => void): void => {
  addListener(getElement("#join-btn"), "click", () => {
    showScreen("join");
  });

  setupForm(
    getElement("#join-server"),
    createParsers({
      "join-host": textParser({
        label: "Address (with port, if any)",
        default: location.hostname,
        attrs: { required: "", autocomplete: "off" },
      }),
      "join-server-button": buttonContent({ text: "Join" }),
    }),
    values => {
      play({ type: "server", host: values["join-host"].trim() });
    }
  );

  setupForm(
    getElement("#join-room"),
    createParsers({
      "join-code": roomCodeParser("Code"),
      "join-password": passwordParser("Password (optional)"),
      "join-room-button": buttonContent({ text: "Join" }),
    }),
    values => {
      play({
        type: "room",
        code: values["join-code"],
        password: values["join-password"],
      });
    }
  );
};
