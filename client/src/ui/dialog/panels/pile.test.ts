import {
  defaultWorldConfig,
  getRecipe,
  IDLE_PROCESS,
  plantTypes,
  setWorldConfig,
  unsafeEntityId,
  World,
  type ClientMessage,
  type EntityId,
  type Inventory,
  type Process,
  type RecipeId,
} from "@colony-builder/shared";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultClientConfig } from "../../../config/index.ts";
import type { State } from "../../../state.ts";
import { createStateful } from "../../types.ts";
import type { Dialog } from "../dialog.ts";
import { recipesTab } from "./pile.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

vi.mock("../../../render/atlas.ts", () => ({ getAtlas: vi.fn() }));

const { items: itemLabels, entities: entityLabels } =
  defaultClientConfig.localisation;

const offered = defaultWorldConfig.processing.processors.pile?.recipes ?? [];
const recipe = offered[0] ?? raise(new Error("A pile has no recipes"));
const other = offered[1] ?? raise(new Error("A pile has only one recipe"));
const [made = raise(new Error("A recipe makes nothing"))] =
  getRecipe(recipe).outputs;
const firstInput =
  getRecipe(recipe).inputs[0] ?? raise(new Error("A recipe takes nothing"));

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren();
  element = addTestDialog();
});

const rows = () => [
  ...element.querySelectorAll<HTMLElement>("section[data-tab=recipes] li"),
];
const rowOf = (id: RecipeId) =>
  rows().find(row => row.dataset["key"] === `${id}`) ??
  raise(new Error(`No row for ${id}`));
const choose = (id: RecipeId) =>
  getElement<HTMLButtonElement>(".choose", rowOf(id));
const endButton = () => getElement<HTMLButtonElement>(".end-process", element);
const text = (el: Element) => el.textContent.replaceAll(/\s+/g, " ").trim();

// A pile in the process, holding what is given, which the dialog shows.
const shown = (process: Process, held: Inventory["items"] = {}) => {
  const world = new World();
  const id = world.entities.spawn({
    type: "pile",
    position: [0, 0],
    process,
    inventory: { items: held },
  });
  recipesTab.render(world, id, undefined, 0);
  return { world, id };
};

const { recipe: siteRecipe } =
  defaultWorldConfig.processing.construction.carpenter ??
  raise(new Error("A carpenter can't be built"));

// A site waiting for what it is built from, holding nothing yet.
const spawnSite = (world: World) =>
  world.entities.spawn({
    type: "site",
    position: [0, 0],
    process: { type: "queued", recipe: siteRecipe },
    result: { type: "carpenter" },
    inventory: { items: {} },
  });

describe("recipesTab render", () => {
  it("lists a row for each recipe the processor offers", () => {
    shown(IDLE_PROCESS);

    expect(rows().map(row => row.dataset["key"])).toEqual(offered.map(String));
  });

  it("shows what a recipe makes as Nx and its name", () => {
    shown(IDLE_PROCESS);

    expect(text(getElement(".made", rowOf(recipe)))).toBe(
      `${made.count}x ${itemLabels[made.type]}`
    );
  });

  it("shows each material below it as a chip of Nx and its name", () => {
    shown(IDLE_PROCESS);

    const chips = [...rowOf(recipe).querySelectorAll<HTMLElement>(".chip")].map(
      text
    );

    expect(chips).toEqual(
      getRecipe(recipe).inputs.map(
        ({ type: tpe, count }) => `${count}x ${itemLabels[tpe]}`
      )
    );
  });

  it("marks no recipe while idle", () => {
    shown(IDLE_PROCESS);

    expect(offered.map(id => choose(id).getAttribute("aria-pressed"))).toEqual(
      offered.map(() => "false")
    );
  });

  it.each([
    ["queued", { type: "queued", recipe }],
    ["crafting", { type: "crafting", recipe, progress: 0.5 }],
  ] as const)("marks only the recipe which is %s", (_state, process) => {
    shown(process);

    expect(
      offered.filter(id => choose(id).getAttribute("aria-pressed") === "true")
    ).toEqual([recipe]);
  });

  it("marks the materials which are held", () => {
    const { type: itemType, count } = firstInput;
    shown(IDLE_PROCESS, { [itemType]: { count } });

    const chip = getElement(`.chip[data-item="${itemType}"]`, rowOf(recipe));
    expect(chip.classList.contains("met")).toBe(true);
  });

  it("leaves the materials which aren't held unmarked", () => {
    const { type: itemType, count } = firstInput;
    shown(IDLE_PROCESS, { [itemType]: { count: count - 1 } });

    const chip = getElement(`.chip[data-item="${itemType}"]`, rowOf(recipe));
    expect(chip.classList.contains("met")).toBe(false);
  });

  it("treats a pile with no inventory as holding nothing", () => {
    const { world, id } = shown(IDLE_PROCESS);
    world.entities.delete(id, "inventory");

    recipesTab.render(world, id, undefined, 0);

    expect(element.querySelector(".chip.met")).toBeNull();
  });

  it.each([
    ["idle", IDLE_PROCESS, false],
    ["queued", { type: "queued", recipe }, false],
    ["crafting", { type: "crafting", recipe, progress: 0 }, true],
  ] as const)(
    "lets a recipe be chosen unless work is under way: %s",
    (_state, process, locked) => {
      shown(process);

      expect(choose(other).disabled).toBe(locked);
    }
  );

  it.each([
    ["idle", IDLE_PROCESS, true, "Clear"],
    ["queued", { type: "queued", recipe }, false, "Clear"],
    ["crafting", { type: "crafting", recipe, progress: 0 }, false, "Stop"],
  ] as const)(
    "has an end button for a %s process",
    (_state, process, disabled, label) => {
      shown(process);

      expect(endButton().disabled).toBe(disabled);
      expect(endButton().textContent).toBe(label);
    }
  );

  it("says when the processor can make nothing", () => {
    const world = new World();
    const id = world.entities.spawn({
      type: "robot",
      position: [0, 0],
      process: IDLE_PROCESS,
    });

    recipesTab.render(world, id, undefined, 0);

    expect(rows().map(text)).toEqual(["No recipes"]);
  });

  it("closes the dialog once the pile has gone", () => {
    element.open = true;

    recipesTab.render(new World(), unsafeEntityId(1), undefined, 0);

    expect(element.open).toBe(false);
  });
});

// A pile and a player, each holding what is given, which the dialog shows.
const shownTo = (own: Inventory["items"], held: Inventory["items"] = {}) => {
  const { world, id } = shown(IDLE_PROCESS, held);
  const playerId = world.entities.spawn({ inventory: { items: own } });
  recipesTab.render(world, id, playerId, 0);
  return { world, id, playerId };
};

const firstChip = () =>
  getElement<HTMLButtonElement>(
    `.chip[data-item="${firstInput.type}"]`,
    rowOf(recipe)
  );
const label = itemLabels[firstInput.type];

describe("recipesTab chips", () => {
  it("can move a material the player has enough of, saying so", () => {
    shownTo({ [firstInput.type]: { count: firstInput.count } });

    expect(firstChip().disabled).toBe(false);
    expect(firstChip().dataset["tip"]).toBe(
      `Move ${firstInput.count} ${label} in. The ${entityLabels.pile} holds 0`
    );
  });

  it("can't move one the player is short of, saying what's missing", () => {
    shownTo({}, { [firstInput.type]: { count: 1 } });

    expect(firstChip().disabled).toBe(true);
    expect(firstChip().dataset["tip"]).toBe(
      `Need ${firstInput.count} more ${label}. The ${entityLabels.pile} holds 1`
    );
  });

  it.each(["the player", "the pile"])(
    "lists a recipe first once %s has its materials",
    holder => {
      // One whose materials aren't enough for the recipe listed first.
      const ready =
        offered.find(id =>
          getRecipe(id).inputs.some(
            input =>
              !getRecipe(recipe).inputs.some(({ type }) => type === input.type)
          )
        ) ?? raise(new Error("Every recipe takes the same materials"));
      const materials: Inventory["items"] = {};
      for (const { type, count } of getRecipe(ready).inputs) {
        materials[type] = { count };
      }

      if (holder === "the player") shownTo(materials);
      else shownTo({}, materials);

      expect(rows()[0]).toBe(rowOf(ready));
    }
  );
});

describe("recipesTab on a site", () => {
  const { recipe: building } =
    defaultWorldConfig.processing.construction.carpenter ??
    raise(new Error("A carpenter can't be built"));
  const [needed = raise(new Error("Building takes nothing"))] =
    getRecipe(building).inputs;

  // A site holding `inside` of what it needs, shown to a player with `own`.
  const showSite = (inside: number, own: number) => {
    const world = new World();
    const id = spawnSite(world);
    world.entities.add(id, "inventory", {
      items: { [needed.type]: { count: inside } },
    });
    const playerId = world.entities.spawn({
      inventory: { items: { [needed.type]: { count: own } } },
    });
    recipesTab.render(world, id, playerId, 0);
    return getElement<HTMLButtonElement>(
      `.chip[data-item="${needed.type}"]`,
      rowOf(building)
    );
  };

  it("lists just what it is building, with nothing to choose or end", () => {
    showSite(0, 0);

    expect(rows()).toHaveLength(1);
    expect(text(getElement(".made", rowOf(building)))).toBe(
      `Build ${entityLabels.carpenter}`
    );
    expect(choose(building).disabled).toBe(true);
    expect(endButton().hidden).toBe(true);
  });

  it("asks only for what it still lacks", () => {
    const chip = showSite(1, needed.count);

    expect(text(getElement(".count", chip))).toBe(`${needed.count - 1}x`);
    expect(chip.dataset["count"]).toBe(`${needed.count - 1}`);
    expect(chip.disabled).toBe(false);
  });

  it("asks for nothing while it is being built", () => {
    const world = new World();
    const id = spawnSite(world);
    world.entities.add(id, "process", {
      type: "crafting",
      recipe: building,
      progress: 0,
    });
    const playerId = world.entities.spawn({
      inventory: { items: { [needed.type]: { count: needed.count } } },
    });

    recipesTab.render(world, id, playerId, 0);

    expect(
      getElement<HTMLButtonElement>(
        `.chip[data-item="${needed.type}"]`,
        rowOf(building)
      ).disabled
    ).toBe(true);
  });

  it("asks for no more once it has enough", () => {
    const chip = showSite(needed.count, needed.count);

    expect(chip.disabled).toBe(true);
    expect(chip.dataset["tip"]).toBe(
      `Enough ${itemLabels[needed.type]}. The ${entityLabels.site} holds ${needed.count}`
    );
  });
});

describe("recipesTab while being taken apart", () => {
  const progressBar = () =>
    getElement<HTMLProgressElement>("progress", element);

  const dismantling = (
    previous: Extract<Process, { type: "dismantling" }>["previous"]
  ): Process => ({ type: "dismantling", progress: 0.5, previous });

  it("shows how far the dismantling is, over a bar which is greyed out otherwise", () => {
    shown(IDLE_PROCESS);
    expect(progressBar().classList.contains("idle")).toBe(true);
    expect(progressBar().value).toBe(0);

    shown(dismantling({ type: "idle" }));

    expect(progressBar().classList.contains("idle")).toBe(false);
    expect(progressBar().value).toBe(0.5);
  });

  it("goes on showing what was under way, with nothing to choose or move in", () => {
    const { world, id } = shown(dismantling({ type: "queued", recipe }));
    const playerId = world.entities.spawn({
      inventory: {
        items: { [firstInput.type]: { count: firstInput.count } },
      },
    });

    recipesTab.render(world, id, playerId, 0);

    expect(choose(recipe).getAttribute("aria-pressed")).toBe("true");
    expect(choose(other).disabled).toBe(true);
    expect(firstChip().disabled).toBe(true);
  });

  it("locks the end button of the work which was under way", () => {
    shown(dismantling({ type: "crafting", recipe, progress: 0.5 }));

    expect(endButton().disabled).toBe(true);
    expect(endButton().textContent).toBe("Stop");
  });

  it("keeps the end button of a site hidden", () => {
    const world = new World();
    const id = spawnSite(world);
    world.entities.add(id, "process", dismantling({ type: "idle" }));

    recipesTab.render(world, id, undefined, 0);

    expect(endButton().hidden).toBe(true);
  });
});

describe("recipesTab setup", () => {
  const processor: EntityId = unsafeEntityId(5);

  const player = unsafeEntityId(6);

  const setup = (
    open: Dialog | null = { type: "process", entityId: processor },
    playerId: EntityId | null = player
  ) => {
    const send = vi.fn<(message: ClientMessage) => void>();
    const state: State = {
      ...createSystemArgs(),
      playerId: playerId ?? undefined,
      dialog: createStateful<Dialog | null>(open),
      send,
    };
    recipesTab.setup?.(state);
    return send;
  };

  const click = (target: Element) => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };

  it("has the player move in what a clicked chip takes", () => {
    const send = setup();
    shownTo({ [firstInput.type]: { count: firstInput.count } });

    click(getElement(".label", firstChip()));

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: player,
      action: {
        type: "add",
        index: 0,
        tasks: [
          {
            type: "transferInventory",
            targetId: processor,
            direction: "give",
            items: [firstInput],
          },
        ],
      },
    });
  });

  it("chooses nothing for a recipe no processor makes", () => {
    const send = setup();
    const world = new World();
    const site = spawnSite(world);
    recipesTab.render(world, site, undefined, 0);
    const button = getElement<HTMLButtonElement>(".choose", element);
    button.disabled = false;

    click(button);

    expect(send).not.toHaveBeenCalled();
  });

  it("moves nothing before the player is known", () => {
    const send = setup({ type: "process", entityId: processor }, null);
    shownTo({ [firstInput.type]: { count: firstInput.count } });

    click(firstChip());

    expect(send).not.toHaveBeenCalled();
  });

  it("sends the recipe whose row is clicked", () => {
    const send = setup();
    shown(IDLE_PROCESS);

    click(getElement(".made", rowOf(other)));

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: player,
      action: {
        type: "add",
        index: 0,
        tasks: [
          {
            type: "workProcess",
            processor,
            action: { type: "choose", recipe: other },
          },
        ],
      },
    });
  });

  it("sends no action before the player is known", () => {
    const send = setup({ type: "process", entityId: processor }, null);
    shown({ type: "queued", recipe });

    click(getElement(".made", rowOf(other)));
    click(endButton());

    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing for a recipe which can't be chosen now", () => {
    const send = setup();
    shown({ type: "crafting", recipe, progress: 0 });

    click(getElement(".made", rowOf(other)));

    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing for a click which isn't on a recipe", () => {
    const send = setup();
    shown(IDLE_PROCESS);
    const text = document.createTextNode("text");
    rows()[0]?.after(text);

    click(getElement("section[data-tab=recipes] ul", element));
    text.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(send).not.toHaveBeenCalled();
  });

  it("sends the ending of the work when the end button is clicked", () => {
    const send = setup();
    shown({ type: "queued", recipe });

    click(endButton());

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: player,
      action: {
        type: "add",
        index: 0,
        tasks: [{ type: "workProcess", processor, action: { type: "end" } }],
      },
    });
  });

  describe("on a farm", () => {
    const [plant] = plantTypes;
    const farming: Process = { type: "farming", plant, progress: 0 };

    // A farm in the process, which the dialog shows.
    const shownFarm = (process: Process) => {
      const world = new World();
      const id = world.entities.spawn({
        type: "farm",
        position: [0, 0],
        process,
      });
      recipesTab.render(world, id, undefined, 0);
    };
    const plantButton = () =>
      getElement<HTMLButtonElement>(
        `section[data-tab=recipes] li[data-key="${plant}"] .choose`,
        element
      );

    it("offers each plant which gives something", () => {
      setup();

      shownFarm(IDLE_PROCESS);

      expect(rows().map(row => row.dataset["key"])).toEqual(
        plantTypes.filter(
          type => defaultWorldConfig.drops.structures[type] != null
        )
      );
    });

    it("leaves out a plant which gives nothing", () => {
      setup();
      setWorldConfig({
        ...defaultWorldConfig,
        drops: { ...defaultWorldConfig.drops, structures: {} },
      });

      shownFarm(IDLE_PROCESS);

      expect(rows().filter(row => row.dataset["key"] === plant)).toEqual([]);
      setWorldConfig(defaultWorldConfig);
    });

    it("marks the plant being grown, which can be stopped", () => {
      setup();

      shownFarm(farming);

      expect(plantButton().getAttribute("aria-pressed")).toBe("true");
      expect(endButton().textContent).toBe("Stop");
    });

    it("can't be sown while being taken apart", () => {
      setup();

      shownFarm({ type: "dismantling", progress: 0, previous: farming });

      expect(plantButton().disabled).toBe(true);
    });

    it("sends the plant whose row is clicked", () => {
      const send = setup();
      shownFarm(IDLE_PROCESS);

      click(plantButton());

      expect(send).toHaveBeenCalledExactlyOnceWith({
        type: "taskAction",
        id: player,
        action: {
          type: "add",
          index: 0,
          tasks: [
            {
              type: "workProcess",
              processor,
              action: { type: "sow", plant },
            },
          ],
        },
      });
    });
  });

  it("sends nothing while the dialog is not showing anything", () => {
    const send = setup(null);
    shown({ type: "queued", recipe });

    click(getElement(".made", rowOf(other)));
    click(endButton());

    expect(send).not.toHaveBeenCalled();
  });
});
