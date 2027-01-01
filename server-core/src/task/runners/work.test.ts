import {
  buildingTypes,
  canWork,
  getRecipe,
  getWorldConfig,
  holdsMaterials,
  IDLE_PROCESS,
  isWorkable,
  itemTypes,
  unsafeEntityId,
  World,
  type ActiveProcess,
  type Components,
  type DismantlingProcess,
  type EntityId,
  type EntityType,
  type Inventory,
  type Pos,
  type ProcessAction,
  type WorkProcess,
} from "@little-foundry/shared";
import {
  findRecipeId,
  taskContext,
  taskListOf,
} from "@little-foundry/shared/testing";
import { raise } from "niall-utils/core";
import { typedKeys } from "niall-utils/data";
import { vector } from "vectyped/functional";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  finishDismantling,
  handleProcessAction,
  pacedBy,
  workDurationOf,
} from "../../process/index.ts";
import { workProcessRunner } from "./work.ts";

// What the work does to a process is not under test here, only when it asks.
vi.mock("../../process/index.ts", () => ({
  finishDismantling: vi.fn(),
  handleProcessAction: vi.fn(),
  pacedBy: vi.fn(),
  workDurationOf: vi.fn(),
}));
vi.mock(import("@little-foundry/shared"), async importOriginal => ({
  ...(await importOriginal()),
  canWork: vi.fn(),
  holdsMaterials: vi.fn(),
  isWorkable: vi.fn(),
}));

const duration = 10;
const now = 3;
const spot: Pos = [5.5, 5.5];
const recipe = findRecipeId();
const { inputs } = getRecipe(recipe);

beforeEach(() => {
  vi.mocked(workDurationOf).mockReset().mockReturnValue(duration);
  vi.mocked(pacedBy)
    .mockReset()
    .mockImplementation((process, workers, length, at) => ({
      ...process,
      pace: { at, endsAt: at + length, workers },
    }));
  vi.mocked(handleProcessAction).mockReset();
  vi.mocked(finishDismantling).mockReset();
  vi.mocked(holdsMaterials).mockReset().mockReturnValue(true);
  vi.mocked(canWork).mockReset().mockReturnValue(true);
  vi.mocked(isWorkable).mockReset().mockReturnValue(true);
});

const active: ActiveProcess = { type: "crafting", recipe, progress: 0.5 };

// A processor holding `process`, and a worker beside it, at `from`.
const scene = (
  process: Components["process"],
  {
    from = spot,
    processor: extra = {},
  }: { from?: Pos; processor?: Partial<Components> } = {}
) => {
  const world = new World();
  const processor = world.entities.spawn({
    position: spot,
    inventory: { items: {} },
    process,
    ...extra,
  });
  const worker = world.entities.spawn({
    position: from,
    inventory: { items: {} },
    taskList: taskListOf([], "once"),
  });
  const task: WorkProcess = { type: "workProcess", processor };
  const run = (withTask: WorkProcess = task) =>
    workProcessRunner.run(taskContext(world, worker, withTask, now));
  return { world, processor, worker, task, run };
};

const processOf = (world: World, id: EntityId) =>
  world.entities.get(id, "process");

describe("workProcessRunner.validate", () => {
  // An id no entity in these worlds is given.
  const nobody = unsafeEntityId(1e3);

  const validate = (action?: ProcessAction, repeat = false) =>
    workProcessRunner.validate({
      world: new World(),
      id: nobody,
      task: {
        type: "workProcess",
        processor: nobody,
        ...(action != null && { action }),
      },
      repeat,
    });

  it("repeats plain work, but never the ending of it", () => {
    expect(validate(undefined, true)).toBe(true);
    expect(validate({ type: "end" }, true)).toBe(false);
  });

  it("is allowed for a processor which the entity can work", () => {
    expect(validate()).toBe(true);
  });

  it("is refused for a processor which can't be worked", () => {
    vi.mocked(isWorkable).mockReturnValue(false);

    expect(validate()).toBe(false);
  });

  it("is allowed for one which can't be worked until the action is done", () => {
    vi.mocked(isWorkable).mockReturnValue(false);

    expect(validate({ type: "dismantle" })).toBe(true);
  });

  it("is refused for an entity which can't work it, action or not", () => {
    vi.mocked(canWork).mockReturnValue(false);

    expect(validate()).toBe(false);
    expect(validate({ type: "dismantle" })).toBe(false);
  });
});

describe("workProcessRunner.run", () => {
  describe("joining the work", () => {
    it("sets the pace with itself among the workers", () => {
      const { world, processor, worker, run } = scene(active);

      const result = run();

      expect(result).toEqual({ done: false });
      expect(pacedBy).toHaveBeenCalledExactlyOnceWith(
        active,
        new Set([worker]),
        duration,
        now
      );
      expect(processOf(world, processor)).toEqual(
        vi.mocked(pacedBy).mock.results[0]?.value
      );
    });

    it("joins the workers already on it", () => {
      const other = unsafeEntityId(1e3);
      const working: ActiveProcess = {
        ...active,
        pace: { at: 0, endsAt: duration, workers: new Set([other]) },
      };
      const { worker, run } = scene(working);

      run();

      expect(pacedBy).toHaveBeenCalledExactlyOnceWith(
        working,
        new Set([other, worker]),
        duration,
        now
      );
    });

    it("sets nothing again once it is among the workers", () => {
      const { world, processor, worker, run } = scene(active);
      const working: ActiveProcess = {
        ...active,
        pace: { at: 0, endsAt: duration, workers: new Set([worker]) },
      };
      world.entities.add(processor, "process", working);

      const result = run();

      expect(result).toEqual({ done: false });
      expect(pacedBy).not.toHaveBeenCalled();
      expect(processOf(world, processor)).toBe(working);
    });

    it("walks to the processor first, adding nothing yet", () => {
      const { world, worker, run } = scene(active, {
        from: vector.add(spot, [getWorldConfig().tasks.radius + 1, 0]),
      });

      const result = run();

      expect(result).toEqual({ done: false });
      expect(world.entities.optGet(worker, "destination")).toBeDefined();
      expect(pacedBy).not.toHaveBeenCalled();
    });

    it("joins a dismantling which is not yet finished", () => {
      const dismantling: DismantlingProcess = {
        type: "dismantling",
        progress: 0.5,
        previous: { type: "idle" },
      };
      const { run } = scene(dismantling);

      run();

      expect(pacedBy).toHaveBeenCalledOnce();
      expect(finishDismantling).not.toHaveBeenCalled();
    });
  });

  describe("starting a queued recipe", () => {
    const queued = { type: "queued", recipe } as const;
    const stocked = (extra: Partial<Components> = {}) => {
      const inventory: Inventory = { items: {} };
      for (const { type } of inputs) inventory.items[type] = { count: 10 };
      return scene(queued, { processor: { inventory, ...extra } });
    };

    it("takes the materials, and starts the recipe from the beginning", () => {
      const { world, processor, run } = stocked();

      const result = run();

      expect(result).toEqual({ done: false });
      expect(pacedBy).toHaveBeenCalledWith(
        { type: "crafting", recipe, progress: 0 },
        expect.any(Set),
        duration,
        now
      );
      const held = world.entities.get(processor, "inventory");
      for (const { type, count } of inputs) {
        expect(held.items[type]?.count).toBe(10 - count);
      }
    });

    it("leaves a site no room for more materials", () => {
      const built =
        typedKeys(getWorldConfig().processing.construction).find(
          (type): type is Exclude<EntityType, "site"> => type !== "site"
        ) ?? raise(new Error("Nothing can be built"));
      const { world, processor, run } = stocked({
        result: { type: built },
      });

      run();

      expect(world.entities.get(processor, "inventory").types).toEqual([]);
    });

    it("is done, starting nothing, when its materials are not held", () => {
      vi.mocked(holdsMaterials).mockReturnValue(false);
      const { world, processor, run } = stocked();

      const result = run();

      expect(result).toEqual({ done: true });
      expect(processOf(world, processor)).toEqual(queued);
      expect(pacedBy).not.toHaveBeenCalled();
    });

    it("waits when its materials are not held, for a building", () => {
      vi.mocked(holdsMaterials).mockReturnValue(false);
      const { run } = stocked({ type: buildingTypes[0] });

      expect(run()).toEqual({ done: false });
    });
  });

  describe("with a full inventory", () => {
    const [building] = buildingTypes;
    const capacity =
      getWorldConfig().entities.capacities[building] ??
      raise(new Error(`A ${building} has no capacity`));
    const [type] = itemTypes;
    const holding = (count: number): Partial<Components> => ({
      type: building,
      inventory: { items: { [type]: { count } } },
    });
    const full = holding(capacity);

    it("waits, starting nothing, at a building", () => {
      const { run } = scene(active, { processor: full });

      expect(run()).toEqual({ done: false });
      expect(pacedBy).not.toHaveBeenCalled();
    });

    it.each<[string, Partial<Components>]>([
      ["with room left", holding(capacity - 1)],
      ["at what has no capacity", { ...full, type: "pile" }],
      [
        "where the inventory has limits of its own",
        {
          type: building,
          inventory: {
            items: { [type]: { count: capacity } },
            limits: { maxPerItem: new Map() },
          },
        },
      ],
    ])("carries on %s", (_name, processor) => {
      const { run } = scene(active, { processor });

      run();

      expect(pacedBy).toHaveBeenCalledOnce();
    });

    it("still takes a building apart", () => {
      const { run } = scene(
        { type: "dismantling", progress: 0, previous: { type: "idle" } },
        { processor: full }
      );

      run();

      expect(pacedBy).toHaveBeenCalledOnce();
    });
  });

  describe("with nothing to work", () => {
    it("is done for something which is idle", () => {
      const { run } = scene(IDLE_PROCESS);

      expect(run()).toEqual({ done: true });
    });

    it("waits when idle, for a building", () => {
      const { run } = scene(IDLE_PROCESS, {
        processor: { type: buildingTypes[0] },
      });

      expect(run()).toEqual({ done: false });
    });

    it("is done when the processor works nothing", () => {
      vi.mocked(workDurationOf).mockReturnValue(undefined);
      const { run } = scene(active);

      expect(run()).toEqual({ done: true });
      expect(pacedBy).not.toHaveBeenCalled();
    });

    it("is done when the processor has gone", () => {
      const { world, processor, run } = scene(active);
      world.entities.despawn(processor);

      expect(run()).toEqual({ done: true });
    });
  });

  describe("finishing a dismantling", () => {
    const finished: DismantlingProcess = {
      type: "dismantling",
      progress: 1,
      previous: { type: "idle" },
    };

    it("takes the processor apart, giving it to the worker, and is done", () => {
      const { world, processor, worker, run } = scene(finished);

      const result = run();

      expect(result).toEqual({ done: true });
      expect(finishDismantling).toHaveBeenCalledExactlyOnceWith(
        world,
        processor,
        finished,
        expect.objectContaining({ id: worker })
      );
      expect(pacedBy).not.toHaveBeenCalled();
    });

    it("waits to be there before taking it apart", () => {
      const { run } = scene(finished, {
        from: vector.add(spot, [getWorldConfig().tasks.radius + 1, 0]),
      });

      expect(run()).toEqual({ done: false });
      expect(finishDismantling).not.toHaveBeenCalled();
    });
  });

  describe("with an action", () => {
    const action: ProcessAction = { type: "choose", recipe };

    const acting = (from?: Pos) => {
      const scenery = scene(IDLE_PROCESS, from == null ? {} : { from });
      const task: WorkProcess = {
        type: "workProcess",
        processor: scenery.processor,
        action,
      };
      return { ...scenery, task };
    };

    it("changes the process once the worker is there, then is done", () => {
      const { world, processor, worker, task, run } = acting();
      world.entities.flushDirtyEntities();

      const result = run(task);

      expect(result).toEqual({ done: true });
      expect(handleProcessAction).toHaveBeenCalledExactlyOnceWith(
        world,
        processor,
        action,
        now
      );
      // The action is spent, and the list marked changed for it.
      expect(task.action).toBeUndefined();
      expect(world.entities.flushDirtyEntities().keys()).toContain(worker);
    });

    it("does none of the work under way once it has ended it", () => {
      const { processor, run } = scene(active);

      const task: WorkProcess = {
        type: "workProcess",
        processor,
        action: { type: "end" },
      };

      const result = run(task);

      expect(result).toEqual({ done: true });
      expect(pacedBy).not.toHaveBeenCalled();
      // Kept, so that it isn't looped.
      expect(task.action).toBeDefined();
    });

    it("carries on to the work after any other action", () => {
      const { processor, run } = scene(active);

      const result = run({
        type: "workProcess",
        processor,
        action: { type: "dismantle" },
      });

      expect(result).toEqual({ done: false });
      expect(pacedBy).toHaveBeenCalledOnce();
    });

    it("leaves the process as it is while the worker is on its way", () => {
      const { world, worker, task, run } = acting(
        vector.add(spot, [getWorldConfig().tasks.radius + 1, 0])
      );

      const result = run(task);

      expect(result).toEqual({ done: false });
      expect(handleProcessAction).not.toHaveBeenCalled();
      expect(task.action).toBe(action);
      expect(world.entities.optGet(worker, "destination")).toBeDefined();
    });

    it("is done at once when the processor has gone", () => {
      const { world, processor, task, run } = acting();
      world.entities.despawn(processor);

      expect(run(task)).toEqual({ done: true });
      expect(handleProcessAction).not.toHaveBeenCalled();
    });
  });
});
