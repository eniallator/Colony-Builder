import {
  placeables,
  regionIdsToWorldPos,
  unsafeTaskId,
  type EntityId,
  type Task,
  type World,
} from "@colony-builder/shared";
import { checkExhausted } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { addListener, getElement, toElement } from "niall-utils/ui";

import type { State } from "../state.ts";
import { reconcileRows, setText } from "./dialog.ts";
import { itemLabels } from "./inventory.ts";
import type { PickedTask } from "./picking.ts";

/** The drag data type a task row carries: its task's id. */
const TASK_DRAG_TYPE = "application/x-task-id";

/** The tasks which can be added from the dialog, as its menu names them. */
const newTasks: [label: string, task: PickedTask][] = [
  ["Gather", { type: "gather" }],
  ["Drop inventory", { type: "dropInventory" }],
  ...typedKeys(placeables).map((itemId): [string, PickedTask] => [
    `Place ${itemLabels[itemId]}`,
    { type: "placeItem", itemId },
  ]),
];

/** `what` and the tile it is on, if that's known. */
const placed = (what: string, position: [number, number] | undefined) => {
  const at =
    position != null ? ` at ${position.map(Math.floor).join(", ")}` : "";
  return `${what.replaceAll("_", " ")}${at}`;
};

/** A task's name, and a short description of what it acts on. */
export const describeTask = (
  world: World,
  task: Task
): [name: string, description: string] => {
  switch (task.type) {
    case "gatherTile": {
      const position = task.target.toArray();
      const tile = world.terrain.optTileAt(...position);
      return ["Gather", placed(tile ?? "tile", position)];
    }

    case "gatherEntity": {
      const type = world.entities.optGet(task.id, "type");
      const position = world.entities.optGet(task.id, "position")?.toArray();
      return ["Pick up", placed(type ?? "entity", position)];
    }

    case "gatherStructure": {
      const { regionId, subRegionId } = task;
      const structure = world.structures.optGetStructure(regionId, subRegionId);
      const position = regionIdsToWorldPos(regionId, subRegionId);
      return ["Gather", placed(structure?.type ?? "structure", position)];
    }

    case "dropInventory":
      return [
        "Drop inventory",
        placed("everything held", task.target.toArray()),
      ];

    case "placeItem":
      return ["Place", placed(task.itemId, task.target.toArray())];

    default:
      return checkExhausted(task);
  }
};

const createTaskRow = () =>
  toElement(
    `<li class="task" draggable="true">
      <span class="handle" aria-hidden="true">≡</span>
      <span class="label">
        <span class="name"></span>
        <small class="description"></small>
      </span>
      <button type="button" class="remove" title="Remove" aria-label="Remove task">✕</button>
    </li>`
  );

const getRobotElements = () => {
  const section = getElement('#dialog [data-dialog="robot"]');
  return {
    enabled: getElement<HTMLInputElement>(".enabled input", section),
    repeat: getElement<HTMLInputElement>(".repeat input", section),
    list: getElement<HTMLOListElement>("ol", section),
    menu: getElement(".task-menu", section),
  };
};

/** Shows the robot's live task list. */
export const renderRobotDialog = (world: World, id: EntityId) => {
  const taskList = world.entities.optGet(id, "taskList");
  // The robot has gone, for instance by being gathered.
  if (taskList == null) {
    getElement<HTMLDialogElement>("#dialog").close();
    return;
  }

  const { enabled, repeat, list } = getRobotElements();
  enabled.checked = taskList.enabled;
  repeat.checked = taskList.repeat;
  reconcileRows(
    list,
    [...taskList.tasks],
    "No tasks",
    createTaskRow,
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

/**
 * Sends the changes made in the dialog. It shows them once the server sends the
 * task list back. A new task is sent once its target has been picked.
 */
export const setupRobotDialog = ({
  dialog,
  picking,
  send,
}: Pick<State, "dialog" | "picking" | "send">): void => {
  const { enabled, repeat, list, menu } = getRobotElements();

  for (const [label, task] of newTasks) {
    const option = toElement(
      '<button type="button" popovertarget="task-menu" popovertargetaction="hide"></button>'
    );
    option.textContent = label;
    addListener(option, "click", () => {
      const entityId = dialog.value?.entityId;
      if (entityId == null) return;
      picking.setValue({ ...task, entityId });
      // Out of the way, to show the world to pick in.
      getElement<HTMLDialogElement>("#dialog").close();
    });
    menu.append(option);
  }

  addListener(enabled, "change", () => {
    const id = dialog.value?.entityId;
    if (id != null) {
      send({ type: "enableTasks", id, enabled: enabled.checked });
    }
  });

  addListener(repeat, "change", () => {
    const id = dialog.value?.entityId;
    if (id != null) send({ type: "repeatTasks", id, repeat: repeat.checked });
  });

  addListener(list, "click", ({ target }) => {
    const id = dialog.value?.entityId;
    const key = rowOf(target)?.dataset["key"];
    if (
      id != null &&
      key != null &&
      target instanceof Element &&
      target.closest(".remove") != null
    ) {
      send({ type: "removeTasks", id, ids: [unsafeTaskId(Number(key))] });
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
      type: "reorderTask",
      id,
      taskId: unsafeTaskId(Number(key)),
      index: [...list.children].indexOf(row),
    });
  });
};
