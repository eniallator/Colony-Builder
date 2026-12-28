import { addListener, getElement, toElement } from "niall-utils/ui";

import { openWorldId } from "../transport/local.ts";
import {
  createWorld,
  deleteWorld,
  listWorlds,
  updateWorld,
  type SavedWorld,
} from "../worlds/index.ts";
import { showScreen } from "./screen.ts";
import { reconcileRows, setText } from "./widgets/rows.ts";

// What the player has chosen to play.
export type GameChoice =
  { type: "world"; world: SavedWorld } | { type: "server"; host: string };

const createRow = (): HTMLElement =>
  toElement(`<li>
    <input class="name" aria-label="World name" maxlength="40">
    <span class="details"></span>
    <button type="button" class="play">Play</button>
    <button type="button" class="delete"></button>
  </li>`);

const updateRow = (
  row: HTMLElement,
  _id: string,
  { name, seed, lastPlayed }: SavedWorld
): void => {
  getElement<HTMLInputElement>(".name", row).value = name;
  setText(
    getElement(".details", row),
    `Seed ${seed}, played ${new Date(lastPlayed).toLocaleDateString()}`
  );
  const button = getElement(".delete", row);
  delete button.dataset["confirm"];
  setText(button, "Delete");
};

const renderWorlds = (): void => {
  reconcileRows(
    getElement("#worlds"),
    listWorlds().map(world => [world.id, world]),
    "No worlds yet",
    createRow,
    updateRow
  );
};

const say = (message: string): void => {
  getElement("#menu-message").textContent = message;
};

// Shows the main menu.
export const showMenu = (): void => {
  showScreen("menu");
};

// Shows the player's worlds, as they are now.
const showWorlds = (): void => {
  renderWorlds();
  say("");
  showScreen("worlds");
};

// The world whose row `target` is in.
const worldOf = (target: Element): SavedWorld | undefined => {
  const id = target.closest("li")?.dataset["key"];
  return listWorlds().find(world => world.id === id);
};

// Deletes on the second press, unless the world is being played.
const pressDelete = async (
  button: HTMLElement,
  { id }: SavedWorld
): Promise<void> => {
  if (button.dataset["confirm"] == null) {
    button.dataset["confirm"] = "";
    button.textContent = "Confirm";
  } else if ((await openWorldId()) === id) {
    say("That world is open in another tab.");
  } else {
    deleteWorld(id);
    renderWorlds();
  }
};

// The value a form holds for one of its fields.
const fieldOf = (form: HTMLFormElement, name: string): string => {
  const value = new FormData(form).get(name);
  return typeof value === "string" ? value.trim() : "";
};

// Sends what is chosen in the menu to `play`.
export const setupMenu = (play: (choice: GameChoice) => void): void => {
  addListener(getElement("#worlds-btn"), "click", showWorlds);
  addListener(getElement("#join-btn"), "click", () => {
    showScreen("join");
  });
  for (const back of document.querySelectorAll<HTMLElement>(".back")) {
    addListener(back, "click", showMenu);
  }

  const list = getElement("#worlds");
  addListener(list, "click", ({ target }) => {
    if (!(target instanceof HTMLElement)) return;
    const world = worldOf(target);
    if (world == null) return;

    if (target.matches(".play")) play({ type: "world", world });
    else if (target.matches(".delete")) void pressDelete(target, world);
  });
  addListener(list, "change", ({ target }) => {
    if (!(target instanceof HTMLInputElement)) return;
    const world = worldOf(target);
    const name = target.value.trim();
    if (world != null && name !== "") updateWorld(world.id, { name });
    renderWorlds();
  });

  const create = getElement<HTMLFormElement>("#create-world");
  addListener(create, "submit", evt => {
    evt.preventDefault();
    const world = createWorld(
      fieldOf(create, "name") || "New world",
      fieldOf(create, "seed")
    );
    create.reset();
    play({ type: "world", world });
  });

  const join = getElement<HTMLFormElement>("#join-server");
  getElement<HTMLInputElement>('input[name="host"]', join).defaultValue =
    location.hostname;
  addListener(join, "submit", evt => {
    evt.preventDefault();
    play({ type: "server", host: fieldOf(join, "host") });
  });
};
