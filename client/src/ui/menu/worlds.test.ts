import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { openWorldId } from "../../transport/local.ts";
import {
  createWorld,
  deleteWorld,
  listWorlds,
  updateWorld,
  type SavedWorld,
} from "../../worlds/index.ts";
import { setupHostDialog } from "./host.ts";
import { setupWorlds } from "./worlds.ts";

vi.mock("../../transport/local.ts", () => ({ openWorldId: vi.fn() }));
// How worlds are kept is not under test here, only what the menu does to them.
vi.mock("../../worlds/index.ts", () => ({
  createWorld: vi.fn(),
  deleteWorld: vi.fn(),
  listWorlds: vi.fn(),
  updateWorld: vi.fn(),
}));
vi.mock("./host.ts", () => ({ setupHostDialog: vi.fn() }));

const world: SavedWorld = {
  id: "a",
  name: "Home",
  seed: "seed",
  lastPlayed: 0,
};
const play = vi.fn();
const askToHost = vi.fn();

const rows = () => [...document.querySelectorAll("#worlds .world")];
const inRow = (selector: string) => getElement(`#worlds .world ${selector}`);
const nameInput = () => getElement<HTMLInputElement>("#worlds .world .name");
const message = () => getElement("#menu-message").textContent;
const field = (id: string) => getElement<HTMLInputElement>(`#${id}`);
const type = (id: string, value: string) => {
  field(id).value = value;
  field(id).dispatchEvent(new Event("change"));
};
const create = () => {
  getElement("#create-world").dispatchEvent(new SubmitEvent("submit"));
};
const created = () =>
  vi.mocked(createWorld).mock.calls[0] ??
  raise(new Error("No world was created"));
const rename = (name: string) => {
  nameInput().value = name;
  nameInput().dispatchEvent(new Event("change"));
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(listWorlds).mockReturnValue([world]);
  vi.mocked(createWorld).mockReturnValue(world);
  vi.mocked(setupHostDialog).mockReturnValue(askToHost);
  document.body.innerHTML = `
    <main data-screen="loading">
      <button id="worlds-btn"></button>
      <div id="worlds"></div>
      <p id="no-worlds"></p>
      <form id="create-world"></form>
      <output id="menu-message"></output>
    </main>`;
  setupWorlds(play, () => "seed");
  getElement("#worlds-btn").click();
});

describe("the worlds screen", () => {
  it("shows a row for each world", () => {
    expect(getElement("main").dataset["screen"]).toBe("worlds");
    expect(rows()).toHaveLength(1);
    expect(nameInput().value).toBe(world.name);
    expect(getElement("#no-worlds").hidden).toBe(true);
  });

  it("says when there are no worlds", () => {
    vi.mocked(listWorlds).mockReturnValue([]);

    getElement("#worlds-btn").click();

    expect(rows()).toHaveLength(0);
    expect(getElement("#no-worlds").hidden).toBe(false);
  });
});

describe("a world's row", () => {
  it("plays the world", () => {
    inRow(".play").click();

    expect(play).toHaveBeenCalledExactlyOnceWith({ type: "world", world });
  });

  it("asks about hosting the world", () => {
    inRow(".host").click();

    expect(askToHost).toHaveBeenCalledExactlyOnceWith(world);
    expect(play).not.toHaveBeenCalled();
  });

  it("renames the world, and shows the list afresh", () => {
    const renamed = { ...world, name: "New name" };
    vi.mocked(listWorlds).mockReturnValue([renamed]);

    rename("New name");

    expect(updateWorld).toHaveBeenCalledExactlyOnceWith(world.id, {
      name: "New name",
    });
    expect(nameInput().value).toBe(renamed.name);
  });

  it("puts the old name back in place of an empty one", () => {
    rename(" ");

    expect(updateWorld).not.toHaveBeenCalled();
    expect(nameInput().value).toBe(world.name);
  });

  it("deletes the world", async () => {
    inRow(".delete").click();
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
  it("creates and plays a world with the name and seed, then clears", () => {
    type("new-name", " Base ");

    create();

    expect(createWorld).toHaveBeenCalledExactlyOnceWith("Base", "seed");
    expect(play).toHaveBeenCalledExactlyOnceWith({ type: "world", world });
    expect(field("new-name").value).toBe("");
  });

  it("names a world which was given no name", () => {
    create();

    const [name] = created();
    expect(name).not.toBe("");
  });
});
