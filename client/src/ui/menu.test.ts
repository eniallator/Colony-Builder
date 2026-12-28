import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { openWorldId } from "../transport/local.ts";
import {
  createWorld,
  deleteWorld,
  listWorlds,
  updateWorld,
  type SavedWorld,
} from "../worlds/index.ts";
import { setupMenu, showMenu, type GameChoice } from "./menu.ts";

vi.mock("../transport/local.ts", () => ({ openWorldId: vi.fn() }));
// How worlds are kept is not under test here, only what the menu does to them.
vi.mock("../worlds/index.ts", () => ({
  createWorld: vi.fn(),
  deleteWorld: vi.fn(),
  listWorlds: vi.fn(),
  updateWorld: vi.fn(),
}));

const world: SavedWorld = {
  id: "a",
  name: "Home",
  seed: "seed",
  lastPlayed: 0,
};
const play = vi.fn<(choice: GameChoice) => void>();

const rows = () => [...document.querySelectorAll("#worlds li[data-key]")];
const inRow = (selector: string) =>
  getElement(`#worlds li[data-key="${world.id}"] ${selector}`);
const nameInput = () =>
  getElement<HTMLInputElement>(`#worlds li[data-key="${world.id}"] .name`);
const message = () => getElement("#menu-message").textContent;
const field = (form: string, name: string) =>
  getElement<HTMLInputElement>(`${form} input[name="${name}"]`);
const submit = (form: string) => {
  getElement<HTMLFormElement>(form).requestSubmit();
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listWorlds).mockReturnValue([world]);
  document.body.innerHTML = `
    <main data-screen="loading">
      <button id="worlds-btn"></button>
      <button id="join-btn"></button>
      <button class="back"></button>
      <ul id="worlds"></ul>
      <form id="create-world"><input name="name"><input name="seed"></form>
      <form id="join-server"><input name="host"></form>
      <output id="menu-message"></output>
    </main>`;
  setupMenu(play);
  getElement("#worlds-btn").click();
});

const screen = () => getElement("main").dataset["screen"];

describe("the main menu", () => {
  it("is shown by showMenu", () => {
    showMenu();

    expect(screen()).toBe("menu");
  });

  it("opens the screen for joining a game", () => {
    getElement("#join-btn").click();

    expect(screen()).toBe("join");
  });

  it("is returned to by a back button", () => {
    getElement(".back").click();

    expect(screen()).toBe("menu");
  });
});

describe("the worlds screen", () => {
  it("shows a row for each world", () => {
    expect(screen()).toBe("worlds");
    expect(rows()).toHaveLength(1);
    expect(nameInput().value).toBe(world.name);
    expect(inRow(".details").textContent).toContain(world.seed);
  });

  it("says when there are no worlds", () => {
    vi.mocked(listWorlds).mockReturnValue([]);

    getElement("#worlds-btn").click();

    expect(rows()).toHaveLength(0);
    expect(getElement("#worlds .empty").textContent).not.toBe("");
  });
});

describe("a world's row", () => {
  it("ignores events which are not from its parts", () => {
    const list = getElement("#worlds");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    list.append(icon);

    icon.dispatchEvent(new Event("click", { bubbles: true }));
    list.dispatchEvent(new Event("change"));

    expect(play).not.toHaveBeenCalled();
    expect(updateWorld).not.toHaveBeenCalled();
  });

  it("does not rename a world which is gone", () => {
    vi.mocked(listWorlds).mockReturnValue([]);

    nameInput().dispatchEvent(new Event("change", { bubbles: true }));

    expect(updateWorld).not.toHaveBeenCalled();
  });

  it("plays the world", () => {
    inRow(".play").click();

    expect(play).toHaveBeenCalledExactlyOnceWith({ type: "world", world });
  });

  it("does nothing for a click elsewhere in it", () => {
    inRow(".details").click();
    getElement("#worlds").click();

    expect(play).not.toHaveBeenCalled();
  });

  const rename = (name: string) => {
    const input = nameInput();
    input.value = name;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return input;
  };

  it("renames the world", () => {
    rename("  New name ");

    expect(updateWorld).toHaveBeenCalledExactlyOnceWith(world.id, {
      name: "New name",
    });
  });

  it("puts the old name back in place of an empty one", () => {
    const input = rename(" ");

    expect(updateWorld).not.toHaveBeenCalled();
    expect(input.value).toBe(world.name);
  });

  it("deletes only on the second press", async () => {
    inRow(".delete").click();
    expect(deleteWorld).not.toHaveBeenCalled();

    inRow(".delete").click();

    await vi.waitFor(() => {
      expect(deleteWorld).toHaveBeenCalledExactlyOnceWith(world.id);
    });
  });

  it("keeps a world which is open in another tab", async () => {
    vi.mocked(openWorldId).mockResolvedValue(world.id);

    inRow(".delete").click();
    inRow(".delete").click();

    await vi.waitFor(() => {
      expect(message()).not.toBe("");
    });
    expect(deleteWorld).not.toHaveBeenCalled();
  });
});

describe("the create form", () => {
  it("creates a world with the name and seed given, then clears", () => {
    vi.mocked(createWorld).mockReturnValue(world);
    const name = field("#create-world", "name");
    name.value = " Base ";
    field("#create-world", "seed").value = "seed";

    submit("#create-world");

    expect(createWorld).toHaveBeenCalledExactlyOnceWith("Base", "seed");
    expect(name.value).toBe("");
  });

  it("plays the new world", () => {
    vi.mocked(createWorld).mockReturnValue(world);

    submit("#create-world");

    expect(play).toHaveBeenCalledExactlyOnceWith({ type: "world", world });
  });

  it("takes a field which is not there as empty", () => {
    field("#create-world", "seed").remove();

    submit("#create-world");

    expect(createWorld).toHaveBeenCalledExactlyOnceWith(expect.any(String), "");
  });

  it("names a world which was given no name", () => {
    submit("#create-world");

    const [name, seed] =
      vi.mocked(createWorld).mock.calls[0] ??
      raise(new Error("No world was created"));
    expect(name).not.toBe("");
    expect(seed).toBe("");
  });
});

describe("the join form", () => {
  it("starts with the page's host", () => {
    expect(field("#join-server", "host").value).toBe(location.hostname);
  });

  it("joins the server at the address given", () => {
    field("#join-server", "host").value = "host.test";

    submit("#join-server");

    expect(play).toHaveBeenCalledExactlyOnceWith({
      type: "server",
      host: "host.test",
    });
  });
});
