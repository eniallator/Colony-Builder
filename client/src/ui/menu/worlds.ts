import { addListener, getElement } from "niall-utils/ui";
import {
  buttonContent,
  createParsers,
  listParser,
  SeriForm,
  textParser,
} from "seriform";

import { openWorldId } from "../../transport/local.ts";
import {
  createWorld,
  deleteWorld,
  listWorlds,
  updateWorld,
  type SavedWorld,
} from "../../worlds/index.ts";
import { setupForm } from "../form.ts";
import { worldRowParser } from "../parsers.ts";
import { showScreen } from "../screen.ts";
import { setupHostDialog } from "./host.ts";
import type { GameChoice } from "./types.ts";

const say = (message: string): void => {
  getElement("#menu-message").textContent = message;
};

const setupList = (play: (choice: GameChoice) => void): void => {
  const askToHost = setupHostDialog(play);
  const container = getElement("#worlds");

  const show = () => {
    const worlds = listWorlds();
    list.setValue("world-list", worlds);
    getElement("#no-worlds").hidden = worlds.length > 0;
  };
  // Unless the world is being played.
  const remove = async ({ id }: SavedWorld) => {
    if ((await openWorldId()) === id) {
      say("That world is open in another tab.");
    } else {
      deleteWorld(id);
      show();
    }
  };

  container.replaceChildren();
  const list = new SeriForm(
    createParsers({
      "world-list": listParser({
        default: [],
        field: worldRowParser({
          play: world => {
            play({ type: "world", world });
          },
          host: askToHost,
          rename: ({ id }, name) => {
            if (name !== "") updateWorld(id, { name });
            show();
          },
          remove: world => {
            void remove(world);
          },
        }),
      }),
    }),
    container,
    { query: "" }
  );

  addListener(getElement("#worlds-btn"), "click", () => {
    show();
    say("");
    showScreen("worlds");
  });
};

const setupCreateForm = (
  play: (choice: GameChoice) => void,
  newSeed: () => string
): void => {
  const empty = setupForm(
    getElement("#create-world"),
    createParsers({
      "new-name": textParser({
        attrs: {
          placeholder: "World name",
          "aria-label": "World name",
          maxlength: 40,
          autocomplete: "off",
        },
      }),
      "new-create": buttonContent({ text: "Create" }),
    }),
    values => {
      const world = createWorld(
        values["new-name"].trim() || "New world",
        newSeed()
      );
      empty();
      play({ type: "world", world });
    }
  );
};

export const setupWorlds = (
  play: (choice: GameChoice) => void,
  newSeed: () => string
): void => {
  setupList(play);
  setupCreateForm(play, newSeed);
};
