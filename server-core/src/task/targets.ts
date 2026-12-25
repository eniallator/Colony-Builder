import {
  regionPosToId,
  worldToRegionPos,
  type Pos,
  type RegionId,
  type Task,
  type World,
} from "@colony-builder/shared";

// The entity a task is aimed at, if any, along with the task itself.
const aimOf = (task: Task) => {
  if (task.type === "transferInventory") return { id: task.targetId, task };
  if (task.type === "workProcess") return { id: task.processor, task };
  if (task.type === "gather" && "id" in task.target) {
    return { id: task.target.id, task };
  }
  return undefined;
};

// Notes on a task where its entity is, while that can be seen.
export const noteTarget = (world: World, task: Task): void => {
  const aim = aimOf(task);
  if (aim == null) return;

  const position = world.entities.optGet(aim.id, "position");
  if (position != null) aim.task.seenAt = position;
};

// The regions which have to be loaded to tell how a task stands.
const regionsOf = (world: World, task: Task): RegionId[] => {
  const regionAt = (pos: Pos) => regionPosToId(worldToRegionPos(pos));

  const aim = aimOf(task);
  if (aim != null) {
    // An entity which is here is loaded, wherever it was before.
    const { seenAt } = aim.task;
    return world.entities.optGet(aim.id, "position") == null && seenAt != null
      ? [regionAt(seenAt)]
      : [];
  }
  if (task.type === "gather") {
    const { target } = task;
    return [
      ...("pos" in target ? [regionAt(target.pos)] : []),
      ...("regionId" in target ? [target.regionId] : []),
    ];
  }
  if (task.type === "place") {
    return [task.target, ...(task.end != null ? [task.end] : [])].map(regionAt);
  }
  // What is left only needs somewhere to be loaded if it names a spot.
  return "target" in task && task.target != null ? [regionAt(task.target)] : [];
};

export const isTargetLoaded = (world: World, task: Task): boolean =>
  regionsOf(world, task).every(id => world.terrain.optGet(id) != null);
