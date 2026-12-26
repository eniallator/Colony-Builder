import {
  buildingTypes,
  defaultWorldConfig,
  regionPosToId,
  TASK_MODES,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  unsafeTaskId,
  unsafeTilePos,
  World,
  worldPosToRegionIds,
  type ClientMessage,
  type EntityId,
  type Task,
  type TaskMode,
} from "@colony-builder/shared";
import { taskListOf } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { placedName } from "../../../config/index.ts";
import type { Picking } from "../../../input/picking.ts";
import type { State } from "../../../state.ts";
import { createStateful, type Stateful } from "../../types.ts";
import type { Dialog } from "../dialog.ts";
import { describeTask, tasksTab } from "./robot.ts";
import { addTestDialog } from "#test/dialog";
import { createSystemArgs } from "#test/render";

const [tile] = tiles;

const drop = (x: number): Task => ({
  type: "dropInventory",
  target: [x, 0],
});

let element: HTMLDialogElement;

beforeEach(() => {
  document.body.replaceChildren();
  element = addTestDialog();
});

const list = () => getElement("ol", element);
const modeButton = (mode: TaskMode) =>
  getElement(`[data-mode="${mode}"]`, element);
const rows = () => [...list().querySelectorAll<HTMLElement>("li[data-key]")];
const row = (i: number) => rows()[i] ?? raise(new Error(`No row ${i}`));

describe("describeTask", () => {
  const loaded = () => {
    const world = new World();
    world.terrain.add(
      regionPosToId(unsafeRegionPos([0, 0])),
      Array.from(
        { length: defaultWorldConfig.world.regionSideLength ** 2 },
        () => tileToId(tile)
      )
    );
    return world;
  };
  const gatherTile: Task = {
    type: "gather",
    target: { domain: "tile", pos: unsafeTilePos([3, 4]) },
    endsAt: undefined,
  };
  const gatherEntity = (id: EntityId): Task => ({
    type: "gather",
    target: { domain: "entity", id },
    endsAt: undefined,
  });

  it("names the tile to gather and where it is", () => {
    expect(describeTask(loaded(), gatherTile)).toEqual([
      "Gather",
      `${tile.replaceAll("_", " ")} at 3, 4`,
    ]);
  });

  it("does without the name of a tile which is not loaded", () => {
    expect(describeTask(new World(), gatherTile)).toEqual([
      "Gather",
      "tile at 3, 4",
    ]);
  });

  it("names the entity to pick up and where it is", () => {
    const world = new World();
    const id = world.entities.spawn({ type: "robot", position: [-1.5, 2] });

    expect(describeTask(world, gatherEntity(id))).toEqual([
      "Pick up",
      "robot at -2, 2",
    ]);
  });

  it("does without an entity which is not there", () => {
    const id = unsafeEntityId(1);

    expect(describeTask(new World(), gatherEntity(id))).toEqual([
      "Pick up",
      "entity",
    ]);
  });

  it("says when only some items are dropped, where the entity stands", () => {
    expect(
      describeTask(new World(), { type: "dropInventory", items: [] })
    ).toEqual(["Drop inventory", "some items"]);
  });

  it.each([
    ["give", undefined, "everything to robot at -2, 2"],
    ["take", [], "some items from robot at -2, 2"],
  ] as const)(
    "says what a transfer which is a %s moves",
    (direction, items, description) => {
      const world = new World();
      const targetId = world.entities.spawn({
        type: "robot",
        position: [-1.5, 2],
      });

      expect(
        describeTask(world, {
          type: "transferInventory",
          targetId,
          direction,
          items: items && [...items],
        })
      ).toEqual(["Transfer", description]);
    }
  );

  it("does without a transfer's target which is not there", () => {
    expect(
      describeTask(new World(), {
        type: "transferInventory",
        targetId: unsafeEntityId(1),
        direction: "give",
      })
    ).toEqual(["Transfer", "everything to entity"]);
  });

  const [regionId, subTileId] = worldPosToRegionIds([30, 40]);
  const gatherStructure: Task = {
    type: "gather",
    target: { domain: "structure", regionId, subTileId },
    endsAt: undefined,
  };

  it("names the structure to gather and where it is", () => {
    const world = new World();
    world.structures.addStructureAt([30, 40], { type: "tree" });

    expect(describeTask(world, gatherStructure)).toEqual([
      "Gather",
      "tree at 30, 40",
    ]);
  });

  it("does without the name of a structure which is not there", () => {
    expect(describeTask(new World(), gatherStructure)).toEqual([
      "Gather",
      "structure at 30, 40",
    ]);
  });

  it("says a port will be gathered, and where its building stands", () => {
    const world = new World();
    const id = world.entities.spawn({ position: [-1.5, 2] });

    expect(
      describeTask(world, {
        type: "gather",
        target: { domain: "port", id, spot: { tile: [0, 0], side: "up" } },
        endsAt: undefined,
      })
    ).toEqual(["Gather", "port at -2, 2"]);
  });

  it("says where the inventory will be dropped", () => {
    expect(describeTask(new World(), drop(7))).toEqual([
      "Drop inventory",
      "everything held at 7, 0",
    ]);
  });

  it("says what will be placed, and where", () => {
    expect(
      describeTask(new World(), {
        type: "place",
        kind: { domain: "entity", type: "robot" },
        target: [7.5, 0],
      })
    ).toEqual(["Place", "robot at 7, 0"]);
  });

  it("says a run of belt will be placed, and where it starts", () => {
    expect(
      describeTask(new World(), {
        type: "place",
        kind: { domain: "structure", type: "conveyor" },
        target: [7.5, 0],
        end: [9.5, 0],
      })
    ).toEqual(["Place", "conveyor at 7, 0"]);
  });

  it("says which building will be built, and where", () => {
    const [building] = buildingTypes;

    expect(
      describeTask(new World(), {
        type: "place",
        kind: { domain: "entity", type: building },
        target: [7.5, 0],
      })
    ).toEqual(["Build", `${building} at 7, 0`]);
  });

  it("names the processor to work and where it is", () => {
    const world = new World();
    const processor = world.entities.spawn({
      type: "pile",
      position: [7.5, 0],
    });

    expect(describeTask(world, { type: "workProcess", processor })).toEqual([
      "Work",
      "pile at 7, 0",
    ]);
  });

  it("does without a processor which is not there", () => {
    const processor = unsafeEntityId(1);

    expect(
      describeTask(new World(), { type: "workProcess", processor })
    ).toEqual(["Work", "processor"]);
  });

  it("throws on a task it does not know", () => {
    // as-never-needed: it has to be outside `Task`, so no typed value fits.
    const unknownTask = { type: "unknown" } as never;

    expect(() => describeTask(new World(), unknownTask)).toThrow(
      "Value not exhausted"
    );
  });

  it("throws on a gather target it does not know", () => {
    // as-never-needed: it has to be outside `GameRef`, so no typed value fits.
    const target = { domain: "unknown" } as never;

    expect(() => describeTask(new World(), { type: "gather", target })).toThrow(
      "Value not exhausted"
    );
  });
});

describe("tasksTab render", () => {
  const withRobot = (...tasks: Task[]) => {
    const world = new World();
    const id = world.entities.spawn({
      type: "robot",
      position: [0, 0],
      taskList: taskListOf(tasks),
    });
    return { world, id };
  };
  const descriptions = () =>
    rows().map(item => getElement(".description", item).textContent);

  it("lists the robot's tasks in order", () => {
    const { world, id } = withRobot(drop(1), drop(2));

    tasksTab.render(world, id, undefined, 0);

    expect(descriptions()).toEqual([
      "everything held at 1, 0",
      "everything held at 2, 0",
    ]);
    expect(getElement(".name", row(0)).textContent).toBe("Drop inventory");
    expect(row(0).draggable).toBe(true);
  });

  it("moves a task's row along with the task", () => {
    const { world, id } = withRobot(drop(1), drop(2));
    tasksTab.render(world, id, undefined, 0);
    const [first, second] = rows();
    const { tasks } = world.entities.get(id, "taskList");
    const [entry] = tasks;
    const [taskId, task] = entry ?? raise(new Error("No task"));

    tasks.delete(taskId);
    tasks.set(taskId, task);
    tasksTab.render(world, id, undefined, 0);

    expect(rows()).toEqual([second, first]);
  });

  it("says when the robot has no tasks", () => {
    const { world, id } = withRobot();

    tasksTab.render(world, id, undefined, 0);

    expect(list().textContent).toBe("No tasks");
  });

  // Renders a robot whose task list is in `mode`.
  const renderIn = (mode: TaskMode) => {
    const { world, id } = withRobot();
    world.entities.add(id, "taskList", {
      ...world.entities.get(id, "taskList"),
      mode,
    });
    tasksTab.render(world, id, undefined, 0);
  };
  const pressed = () =>
    TASK_MODES.filter(
      mode => modeButton(mode).getAttribute("aria-pressed") === "true"
    );
  const detail = () => getElement(".mode-detail", element).textContent;

  it.each(TASK_MODES)("presses the button of the %s mode only", mode => {
    renderIn(mode);

    expect(pressed()).toEqual([mode]);
  });

  it.each(TASK_MODES)("dims the list only while resting: %s", mode => {
    renderIn(mode);

    expect(list().classList.contains("resting")).toBe(mode === "rest");
  });

  it("describes each mode differently", () => {
    const details = TASK_MODES.map(mode => {
      renderIn(mode);
      return detail();
    });

    expect(details).not.toContain("");
    expect(new Set(details).size).toBe(TASK_MODES.length);
  });

  it("closes the dialog once the robot has gone", () => {
    element.open = true;

    tasksTab.render(new World(), unsafeEntityId(1), undefined, 0);

    expect(element.open).toBe(false);
  });
});

describe("tasksTab setup", () => {
  const entityId = unsafeEntityId(5);

  let picking: Stateful<Picking | null>;

  const setup = (shown: Dialog | null = { type: "robot", entityId }) => {
    const send = vi.fn<(message: ClientMessage) => void>();
    const world = new World();
    const id = world.entities.spawn({
      type: "robot",
      position: [0, 0],
      taskList: taskListOf([drop(1), drop(2), drop(3)]),
    });
    tasksTab.render(world, id, undefined, 0);
    picking = createStateful<Picking | null>(null);
    const state: State = {
      ...createSystemArgs(),
      dialog: createStateful<Dialog | null>(shown),
      picking,
      send,
    };
    tasksTab.setup?.(state);
    return send;
  };

  const options = () => [
    ...element.querySelectorAll<HTMLButtonElement>(".task-menu button"),
  ];
  const choose = (label: string) => {
    options()
      .find(option => option.textContent === label)
      ?.click();
  };
  // What a robot can be told to place: anything but a pile.
  const forRobots = Object.values(defaultWorldConfig.placing.placeables)
    .filter(({ kind }) => kind.type !== "pile")
    .map(({ kind }) => kind);
  const [placed = raise(new Error("Robots can place nothing"))] = forRobots;
  const placeLabel = `Place ${placedName(placed)}`;

  it("offers each kind of new task, and each item but a pile's", () => {
    setup();

    const [gather, dropInventory, work, ...place] = options().map(
      option => option.textContent
    );
    expect([gather, dropInventory, work]).toEqual([
      "Gather",
      "Drop inventory",
      "Work",
    ]);
    expect(place.toSorted()).toEqual(
      forRobots.map(found => `Place ${placedName(found)}`).toSorted()
    );
    for (const option of options()) {
      expect(option.getAttribute("popovertargetaction")).toBe("hide");
    }
  });

  it.each([
    ["Gather", { type: "gather" }],
    ["Drop inventory", { type: "dropInventory" }],
    ["Work", { type: "workProcess" }],
    [placeLabel, { type: "place", kind: placed }],
  ])("has the player pick a target for %s", (label, task) => {
    const send = setup();
    element.open = true;

    choose(label);

    expect(picking.value).toEqual({ ...task, entityId });
    expect(element.open).toBe(false);
    expect(send).not.toHaveBeenCalled();
  });

  it("does nothing for a click which is on no option", () => {
    setup();
    const menu = getElement(".task-menu", element);
    const text = document.createTextNode("");
    menu.append(text);

    menu.click();
    text.dispatchEvent(new Event("click", { bubbles: true }));

    expect(picking.value).toBeNull();
  });

  it("does nothing when no robot is shown", () => {
    setup(null);

    choose("Gather");

    expect(picking.value).toBeNull();
  });

  // Just enough of the data a drag carries, which jsdom lacks.
  const dragData = () => {
    const data = new Map<string, string>();
    return {
      get types() {
        return [...data.keys()];
      },
      setData: (type: string, value: string) => {
        data.set(type, value);
      },
      getData: (type: string) => data.get(type) ?? "",
    };
  };

  const fire = (
    type: string,
    target: Element,
    dataTransfer = dragData()
  ): Event => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
    target.dispatchEvent(event);
    return event;
  };

  const dragOnto = (from: Element, to: Element) => {
    const data = dragData();
    fire("dragstart", from, data);
    fire("dragover", to, data);
    return fire("drop", to, data);
  };

  it.each(TASK_MODES)("sends the %s mode when its button is clicked", mode => {
    const send = setup();

    modeButton(mode).click();

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: entityId,
      action: { type: "setMode", mode },
    });
  });

  it("removes the task whose remove button is clicked", () => {
    const send = setup();

    getElement(".remove", row(1)).click();

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: entityId,
      action: { type: "remove", ids: [unsafeTaskId(1)] },
    });
  });

  it("removes nothing on a click elsewhere", () => {
    const send = setup();

    getElement(".name", row(0)).click();
    list().click();

    expect(send).not.toHaveBeenCalled();
  });

  it("moves a dragged task to the place of the one it is dropped on", () => {
    const send = setup();

    dragOnto(row(0), getElement(".name", row(2)));

    expect(send).toHaveBeenCalledExactlyOnceWith({
      type: "taskAction",
      id: entityId,
      action: { type: "reorder", taskId: unsafeTaskId(0), index: 2 },
    });
  });

  it("allows a dragged task to be dropped on a row", () => {
    setup();
    const data = dragData();
    fire("dragstart", row(0), data);

    expect(fire("dragover", row(1), data).defaultPrevented).toBe(true);
    expect(fire("dragover", list(), data).defaultPrevented).toBe(false);
  });

  it("does not take drops of anything but a task", () => {
    const send = setup();

    expect(fire("dragover", row(1)).defaultPrevented).toBe(false);
    fire("drop", row(1));
    // A drag can carry no data at all.
    row(1).dispatchEvent(new Event("drop", { bubbles: true }));

    expect(send).not.toHaveBeenCalled();
  });

  it("does nothing when a task is dropped on itself", () => {
    const send = setup();

    dragOnto(row(1), row(1));

    expect(send).not.toHaveBeenCalled();
  });

  it("ignores a drag which starts or ends outside a row", () => {
    const send = setup();

    dragOnto(list(), row(1));
    dragOnto(row(1), list());
    // Dragging selected text comes from a text node, which is not an element.
    const text = document.createTextNode("text");
    list().append(text);
    text.dispatchEvent(new Event("dragstart", { bubbles: true }));

    expect(send).not.toHaveBeenCalled();
  });

  it("sends nothing while the dialog is not showing anything", () => {
    const send = setup(null);

    modeButton(TASK_MODES[0]).click();
    getElement(".remove", row(0)).click();
    dragOnto(row(0), row(1));
    choose("Gather");

    expect(send).not.toHaveBeenCalled();
    expect(picking.value).toBeNull();
  });
});
