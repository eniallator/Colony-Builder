import {
  createPile,
  defaultDataConfig,
  getRecipe,
  IDLE_PROCESS,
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
import { Vector } from "vectyped";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { State } from "../state.ts";
import type { Dialog } from "./dialog.ts";
import { itemLabels } from "./item.ts";
import { recipesTab } from "./pile.ts";
import { createStateful } from "./types.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

vi.mock("../render/atlas.ts", () => ({ getAtlas: vi.fn() }));

const offered = [
  ...(defaultDataConfig.processing.processors.get("pile")?.recipes ?? []),
];
const recipe = offered[0] ?? raise(new Error("A pile has no recipes"));
const other = offered[1] ?? raise(new Error("A pile has only one recipe"));
const [made] = getRecipe(recipe).outputs;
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

/** A pile in the process, holding what is given, which the dialog shows. */
const shown = (process: Process, held: Inventory = {}) => {
  const world = new World();
  const id = createPile(world, Vector.zero(2));
  world.entities.add(id, "process", process);
  world.entities.add(id, "inventory", held);
  recipesTab.render(world, id, true);
  return { world, id };
};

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
    ["active", { type: "active", recipe, progress: 0.5 }],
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

    recipesTab.render(world, id, true);

    expect(element.querySelector(".chip.met")).toBeNull();
  });

  it.each([
    ["idle", IDLE_PROCESS, false],
    ["queued", { type: "queued", recipe }, false],
    ["active", { type: "active", recipe, progress: 0 }, true],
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
    ["active", { type: "active", recipe, progress: 0 }, false, "Stop"],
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
      position: Vector.zero(2),
      process: IDLE_PROCESS,
    });

    recipesTab.render(world, id, true);

    expect(rows().map(text)).toEqual(["No recipes"]);
  });

  it("closes the dialog once the pile has gone", () => {
    element.open = true;

    recipesTab.render(new World(), unsafeEntityId(1), true);

    expect(element.open).toBe(false);
  });
});

describe("recipesTab setup", () => {
  const processor: EntityId = unsafeEntityId(5);

  const setup = (
    open: Dialog | null = { type: "pile", entityId: processor }
  ) => {
    const send = vi.fn<(message: ClientMessage) => void>();
    const state: State = {
      ...createSystemArgs(),
      dialog: createStateful<Dialog | null>(open),
      send,
    };
    recipesTab.setup?.(state);
    return send;
  };

  const click = (target: Element) => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };

  it("sends the recipe whose row is clicked", () => {
    const send = setup();
    shown(IDLE_PROCESS);

    click(getElement(".made", rowOf(other)));

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "chooseRecipe",
      processor,
      recipe: other,
    });
  });

  it("sends nothing for a recipe which can't be chosen now", () => {
    const send = setup();
    shown({ type: "active", recipe, progress: 0 });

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
      type: "endProcess",
      processor,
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
