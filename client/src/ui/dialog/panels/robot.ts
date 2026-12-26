import {
  encBuildingType,
  getWorldConfig,
  regionIdsToWorldPos,
  TASK_MODES,
  unsafeTaskId,
  type EntityId,
  type Pos,
  type Task,
  type TaskMode,
  type World,
} from "@colony-builder/shared";
import { checkExhausted, tuple } from "niall-utils/core";
import { addListener, getElement, toElement } from "niall-utils/ui";

import { placedName } from "../../../config/index.ts";
import type { PickedTask } from "../../../input/picking.ts";
import type { State } from "../../../state.ts";
import { reconcileRows, setText } from "../../widgets/rows.ts";
import type { DialogConfig, DialogTab } from "../dialog.ts";
import { inventoryTab } from "./inventory.ts";

// The drag data type a task row carries: its task's id.
const TASK_DRAG_TYPE = "application/x-task-id";

// The tasks which can be added from the dialog, as its menu names them.
const newTasks = (): [label: string, task: PickedTask][] => [
  ["Gather", { type: "gather" }],
  ["Drop inventory", { type: "dropInventory" }],
  ["Work", { type: "workProcess" }],
  // Putting down piles is for the player, so robots aren't offered it.
  ...Object.values(getWorldConfig().placing.placeables)
    .filter(placeable => placeable.kind.type !== "pile")
    .map(({ kind }): [string, PickedTask] => [
      `Place ${placedName(kind)}`,
      { type: "place", kind },
    ]),
];

// What each task mode has the robot do.
const modeDetails: Record<TaskMode, string> = {
  rest: "The robot waits. Its tasks are kept.",
  once: "Works through the list, then stops.",
  loop: "Works through the list again and again.",
};

// `what` and the tile it is on, if that's known.
const placed = (what: string, position: Pos | undefined) => {
  const at =
    position != null ? ` at ${position.map(Math.floor).join(", ")}` : "";
  return `${what.replaceAll("_", " ")}${at}`;
};

// A task's name, and a short description of what it acts on.
export const describeTask = (
  world: World,
  task: Task
): [name: string, description: string] => {
  switch (task.type) {
    case "gather": {
      const { target } = task;
      switch (target.domain) {
        case "tile": {
          const tile = world.terrain.optTileAt(target.pos);
          return ["Gather", placed(tile ?? "tile", target.pos)];
        }

        case "entity": {
          const type = world.entities.optGet(target.id, "type");
          const position = world.entities.optGet(target.id, "position");
          return ["Pick up", placed(type ?? "entity", position)];
        }

        case "structure": {
          const { regionId, subTileId } = target;
          const structure = world.structures.optGetStructure(
            regionId,
            subTileId
          );
          const position = regionIdsToWorldPos(regionId, subTileId);
          return ["Gather", placed(structure?.type ?? "structure", position)];
        }

        case "port": {
          const position = world.entities.optGet(target.id, "position");
          return ["Gather", placed("port", position)];
        }

        default:
          return checkExhausted(target);
      }
    }

    case "dropInventory":
      return [
        "Drop inventory",
        placed(
          task.items == null ? "everything held" : "some items",
          task.target
        ),
      ];

    case "transferInventory": {
      const type = world.entities.optGet(task.targetId, "type");
      const position = world.entities.optGet(task.targetId, "position");
      const what = task.items == null ? "everything" : "some items";
      const way = task.direction === "give" ? "to" : "from";
      return [
        "Transfer",
        placed(`${what} ${way} ${type ?? "entity"}`, position),
      ];
    }

    case "place": {
      const { kind, target } = task;
      // A building is raised, and the rest are put down.
      return [
        kind.domain === "entity" && encBuildingType.guard(kind.type)
          ? "Build"
          : "Place",
        placed(kind.type, target),
      ];
    }

    case "workProcess": {
      const type = world.entities.optGet(task.processor, "type");
      const position = world.entities.optGet(task.processor, "position");
      return ["Work", placed(type ?? "processor", position)];
    }

    default:
      return checkExhausted(task);
  }
};

const getRobotElements = () => {
  const section = getElement('#dialog section[data-tab="tasks"]');
  return {
    modes: TASK_MODES.map(mode =>
      tuple(mode, getElement(`[data-mode="${mode}"]`, section))
    ),
    detail: getElement(".mode-detail", section),
    list: getElement<HTMLOListElement>("ol", section),
    menu: getElement(".task-menu", section),
  };
};

// Shows the robot's live task mode and list.
const renderTasks = (world: World, id: EntityId) => {
  const taskList = world.entities.optGet(id, "taskList");
  // The robot has gone.
  if (taskList == null) {
    getElement<HTMLDialogElement>("#dialog").close();
    return;
  }

  const { modes, detail, list } = getRobotElements();
  for (const [mode, button] of modes) {
    button.setAttribute("aria-pressed", `${mode === taskList.mode}`);
  }
  setText(detail, modeDetails[taskList.mode]);
  list.classList.toggle("resting", taskList.mode === "rest");
  reconcileRows(
    list,
    [...taskList.tasks],
    "No tasks",
    () =>
      toElement(
        `<li class="task" draggable="true">
          <span class="handle" aria-hidden="true">≡</span>
          <span class="label">
            <span class="name"></span>
            <small class="description"></small>
          </span>
          <button type="button" class="remove" data-tip="Remove" aria-label="Remove task">✕</button>
        </li>`
      ),
    (row, _id, task) => {
      const [name, description] = describeTask(world, task);
      setText(getElement(".name", row), name);
      setText(getElement(".description", row), description);
    }
  );
};

const rowOf = (target: EventTarget | null) =>
  target instanceof Element
    ? target.closest<HTMLElement>("li[data-key]")
    : null;

// Offers each new task in the menu, once the config says what they are.
const fillTaskMenu = (): void => {
  const { menu } = getRobotElements();
  if (menu.childElementCount > 0) return;
  for (const [index, [label]] of newTasks().entries()) {
    menu.append(
      toElement(`
        <button type="button" popovertarget="task-menu" popovertargetaction="hide" data-index="${index}">${label}</button>
      `)
    );
  }
};

/**
 * Sends the changes made in the dialog. It shows them once the server sends the
 * task list back. A new task is sent once its target has been picked.
 */
const setupTasks = ({ dialog, picking, send }: State): void => {
  const { modes, list, menu } = getRobotElements();

  addListener(menu, "click", ({ target }) => {
    const index =
      target instanceof Element
        ? target.closest("button")?.dataset["index"]
        : undefined;
    const entry = index != null ? newTasks()[Number(index)] : undefined;
    const entityId = dialog.value?.entityId;
    if (entry == null || entityId == null) return;
    picking.setValue({ ...entry[1], entityId });
    // Out of the way, to show the world to pick in.
    getElement<HTMLDialogElement>("#dialog").close();
  });

  for (const [mode, button] of modes) {
    addListener(button, "click", () => {
      const id = dialog.value?.entityId;
      if (id != null) {
        send({ type: "taskAction", id, action: { type: "setMode", mode } });
      }
    });
  }

  addListener(list, "click", ({ target }) => {
    const id = dialog.value?.entityId;
    const key = rowOf(target)?.dataset["key"];
    if (
      id != null &&
      key != null &&
      target instanceof Element &&
      target.closest(".remove") != null
    ) {
      send({
        type: "taskAction",
        id,
        action: { type: "remove", ids: [unsafeTaskId(Number(key))] },
      });
    }
  });

  addListener(list, "dragstart", ({ target, dataTransfer }) => {
    const key = rowOf(target)?.dataset["key"];
    if (key != null) dataTransfer?.setData(TASK_DRAG_TYPE, key);
  });
  // A drop is only allowed where dragging over has its default prevented.
  addListener(list, "dragover", evt => {
    const isTask = evt.dataTransfer?.types.includes(TASK_DRAG_TYPE) === true;
    if (isTask && rowOf(evt.target) != null) evt.preventDefault();
  });
  addListener(list, "drop", evt => {
    const id = dialog.value?.entityId;
    const key = evt.dataTransfer?.getData(TASK_DRAG_TYPE) ?? "";
    const row = rowOf(evt.target);
    if (id == null || key === "" || row == null) return;

    evt.preventDefault();
    if (row.dataset["key"] === key) return;
    // The dragged task takes the place of the one it is dropped on.
    send({
      type: "taskAction",
      id,
      action: {
        type: "reorder",
        taskId: unsafeTaskId(Number(key)),
        index: [...list.children].indexOf(row),
      },
    });
  });
};

// A robot's tasks: how it works through them, and what they are.
export const tasksTab: DialogTab = {
  id: "tasks",
  label: "Tasks",
  html: `<fieldset class="task-modes" aria-label="Task mode">
      <button type="button" data-mode="rest">
        <span class="px-icon"></span>
        Rest
      </button>
      <button type="button" data-mode="once">
        <span class="px-icon"></span>
        Once
      </button>
      <button type="button" data-mode="loop">
        <span class="px-icon"></span>
        Loop
      </button>
    </fieldset>
    <p class="mode-detail"></p>
    <ol></ol>
    <div class="task-controls">
      <button type="button" popovertarget="task-menu">New task</button>
      <div id="task-menu" class="click-popover task-menu" popover></div>
    </div>`,
  render: (world, id) => {
    fillTaskMenu();
    renderTasks(world, id);
  },
  setup: setupTasks,
};

export const robotDialog: DialogConfig = { tabs: [tasksTab, inventoryTab] };
