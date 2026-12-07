import {
  addTasks,
  createPile,
  createPlayer,
  createRobot,
  defaultDataConfig,
  getRecipe,
  IDLE_PROCESS,
  itemTypes,
  regionPosToId,
  TASK_MODES,
  unsafeEntityId,
  unsafeTaskId,
  World,
  type ActiveProcess,
  type ClientMessage,
  type EntityId,
  type RecipeId,
  type RegionId,
  type Task,
  type Time,
} from "@colony-builder/shared";
import { findRecipeId } from "@colony-builder/shared/testing";
import { raise } from "niall-utils/core";
import { Vector } from "vectyped";
import { describe, expect, it, vi } from "vitest";

import type { State } from "../state.ts";
import { messageHandler } from "./handler.ts";

const origin = regionPosToId(0, 0);
const east = regionPosToId(1, 0);
const north = regionPosToId(0, -1);

const stateWith = (
  world: World,
  ...players: [EntityId, RegionId[]][]
): State => ({
  world,
  time: { start: 0, lastFrame: 0, now: 0, delta: 0 } satisfies Time,
  players: new Map(
    players.map(([id, regions]) => [
      id,
      {
        send: vi.fn(),
        loadedRegions: new Set(regions),
        loadedEntities: new Set(),
      },
    ])
  ),
  lastPositions: new Map(),
});

describe("messageHandler", () => {
  describe("move", () => {
    it("sets the destination of the player", () => {
      const world = new World();
      const player = createPlayer(world);

      messageHandler(stateWith(world, [player, []]), player, {
        type: "move",
        position: Vector.create(3, 4),
      });

      expect(world.entities.get(player, "destination").toArray()).toEqual([
        3, 4,
      ]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = createPlayer(world);
      const other = createPlayer(world);

      messageHandler(stateWith(world, [player, []], [other, []]), player, {
        type: "move",
        position: Vector.create(3, 4),
      });

      expect(world.entities.optGet(other, "destination")).toBeUndefined();
    });
  });

  describe("unload", () => {
    const loadedOf = (state: State, id: EntityId) => [
      ...(state.players.get(id)?.loadedRegions ?? []),
    ];

    it("forgets the unloaded regions of the player", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWith(world, [player, [origin, east, north]]);

      messageHandler(state, player, { type: "unload", ids: [origin, north] });

      expect(loadedOf(state, player)).toEqual([east]);
    });

    it("ignores ids the player has not loaded", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWith(world, [player, [origin]]);

      messageHandler(state, player, { type: "unload", ids: [east] });

      expect(loadedOf(state, player)).toEqual([origin]);
    });

    it("leaves everything loaded for an empty unload", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWith(world, [player, [origin, east]]);

      messageHandler(state, player, { type: "unload", ids: [] });

      expect(loadedOf(state, player)).toEqual([origin, east]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = createPlayer(world);
      const other = createPlayer(world);
      const state = stateWith(
        world,
        [player, [origin, east]],
        [other, [origin, east]]
      );

      messageHandler(state, player, { type: "unload", ids: [origin] });

      expect(loadedOf(state, player)).toEqual([east]);
      expect(loadedOf(state, other)).toEqual([origin, east]);
    });

    it("throws for a player that is not connected", () => {
      const world = new World();
      const player = createPlayer(world);

      expect(() => {
        messageHandler(stateWith(world), player, { type: "unload", ids: [] });
      }).toThrow(`Player ${player} not found`);
    });
  });

  describe("unloadEntities", () => {
    const first = unsafeEntityId(1);
    const second = unsafeEntityId(2);
    const third = unsafeEntityId(3);

    // A connected player that the server has already sent `entities` to.
    const stateWithLoaded = (
      world: World,
      ...players: [EntityId, EntityId[]][]
    ): State => {
      const state = stateWith(world);
      for (const [id, entities] of players) {
        state.players.set(id, {
          send: vi.fn(),
          loadedRegions: new Set(),
          loadedEntities: new Set(entities),
        });
      }
      return state;
    };

    const loadedEntitiesOf = (state: State, id: EntityId) => [
      ...(state.players.get(id)?.loadedEntities ?? []),
    ];

    it("forgets the unloaded entities of the player", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWithLoaded(world, [player, [first, second, third]]);

      messageHandler(state, player, {
        type: "unloadEntities",
        ids: [first, third],
      });

      expect(loadedEntitiesOf(state, player)).toEqual([second]);
    });

    it("ignores ids the player has not loaded", () => {
      const world = new World();
      const player = createPlayer(world);
      const state = stateWithLoaded(world, [player, [first]]);

      messageHandler(state, player, { type: "unloadEntities", ids: [second] });

      expect(loadedEntitiesOf(state, player)).toEqual([first]);
    });

    it("only affects the given player", () => {
      const world = new World();
      const player = createPlayer(world);
      const other = createPlayer(world);
      const state = stateWithLoaded(
        world,
        [player, [first, second]],
        [other, [first, second]]
      );

      messageHandler(state, player, { type: "unloadEntities", ids: [first] });

      expect(loadedEntitiesOf(state, player)).toEqual([second]);
      expect(loadedEntitiesOf(state, other)).toEqual([first, second]);
    });

    it("throws for a player that is not connected", () => {
      const world = new World();
      const player = createPlayer(world);

      expect(() => {
        messageHandler(stateWith(world), player, {
          type: "unloadEntities",
          ids: [],
        });
      }).toThrow(`Player ${player} not found`);
    });
  });

  describe("task messages", () => {
    const drop = (x: number): Task => ({
      type: "dropInventory",
      target: Vector.create(x, 0),
    });
    const gatherEntity = (id: EntityId, endsAt?: number): Task => ({
      type: "gatherEntity",
      id,
      endsAt,
    });
    // Nothing is there to gather in an empty world.
    const impossible: Task = {
      type: "gatherTile",
      target: Vector.create(3, 4),
      endsAt: undefined,
    };

    // A player and a robot, with a way for the player to send task messages.
    const setup = () => {
      const world = new World();
      const player = createPlayer(world);
      const robot = createRobot(world);

      const listOf = (id: EntityId) => world.entities.get(id, "taskList");
      const tasksOf = (id: EntityId) => [...listOf(id).tasks.values()];
      const idsOf = (id: EntityId) => [...listOf(id).tasks.keys()];
      const send = (message: ClientMessage) => {
        messageHandler(stateWith(world, [player, []]), player, message);
      };
      const add = (id: EntityId, ...tasks: Task[]) => {
        send({ type: "addTasks", id, tasks });
      };

      /** Gives `id` the tasks as they are, and has it walking somewhere. */
      const busy = (id: EntityId, ...tasks: Task[]) => {
        addTasks(listOf(id), tasks);
        const destination = Vector.create(1, 1);
        world.entities.add(id, "destination", destination);
        world.entities.flushDirtyEntities();
        return destination;
      };

      return { world, player, robot, tasksOf, idsOf, listOf, send, add, busy };
    };

    describe("addTasks", () => {
      it("replaces the player's tasks", () => {
        const { player, add, tasksOf } = setup();
        add(player, drop(1));

        add(player, drop(2), drop(3));

        expect(tasksOf(player)).toEqual([drop(2), drop(3)]);
      });

      it("adds to the end of a robot's tasks", () => {
        const { player, robot, add, tasksOf } = setup();
        add(robot, drop(1));

        add(robot, drop(2), drop(3));

        expect(tasksOf(robot)).toEqual([drop(1), drop(2), drop(3)]);
        expect(tasksOf(player)).toEqual([]);
      });

      it("gives a replacement task a new id", () => {
        const { player, add, idsOf } = setup();
        add(player, drop(1));
        const [before] = idsOf(player);

        add(player, drop(1));

        expect(idsOf(player)).not.toContain(before);
      });

      it("marks the entity dirty, so the change is sent", () => {
        const { world, robot, add } = setup();
        world.entities.flushDirtyEntities();

        add(robot, drop(1));

        expect(world.entities.flushDirtyEntities()).toEqual([robot]);
      });

      it("leaves out the tasks which cannot be carried out", () => {
        const { player, add, tasksOf } = setup();

        add(player, drop(1), impossible, drop(2));

        expect(tasksOf(player)).toEqual([drop(1), drop(2)]);
      });

      it.each([
        ["nothing which can be carried out", [impossible]],
        ["no tasks", []],
      ])("keeps the player's tasks on an order with %s", (_name, tasks) => {
        const { player, add, busy, world, tasksOf } = setup();
        const destination = busy(player, drop(1));

        add(player, ...tasks);

        expect(tasksOf(player)).toEqual([drop(1)]);
        expect(world.entities.get(player, "destination")).toBe(destination);
      });

      it("queues gathering a robot", () => {
        const { player, robot, add, tasksOf } = setup();

        add(player, gatherEntity(robot));

        expect(tasksOf(player)).toEqual([gatherEntity(robot)]);
      });

      it("does not let a player or a robot gather a player", () => {
        const { world, player, robot, add, tasksOf } = setup();

        add(player, gatherEntity(createPlayer(world)));
        add(robot, gatherEntity(player));

        expect(tasksOf(player)).toEqual([]);
        expect(tasksOf(robot)).toEqual([]);
      });

      it("does not let a robot gather itself", () => {
        const { robot, add, tasksOf } = setup();

        add(robot, gatherEntity(robot));

        expect(tasksOf(robot)).toEqual([]);
      });

      it("lets a player or a robot pick a pile up", () => {
        const { world, player, robot, add, tasksOf } = setup();
        const pile = createPile(world, Vector.create(3, 4));

        add(player, gatherEntity(pile));
        add(robot, gatherEntity(pile));

        expect(tasksOf(player)).toEqual([gatherEntity(pile)]);
        expect(tasksOf(robot)).toEqual([gatherEntity(pile)]);
      });

      it("does not take the requested progress on trust", () => {
        const { player, robot, add, tasksOf } = setup();

        add(player, gatherEntity(robot, 0));

        expect(tasksOf(player)).toEqual([gatherEntity(robot)]);
      });

      it("stops the player walking to the task it replaces", () => {
        const { world, player, add, busy } = setup();
        busy(player, drop(1));

        add(player, drop(2));

        expect(world.entities.optGet(player, "destination")).toBeUndefined();
      });

      it("lets an entity with no tasks finish walking where it was going", () => {
        const { world, player, add, busy } = setup();
        const destination = busy(player);

        add(player, drop(1));

        expect(world.entities.get(player, "destination")).toBe(destination);
      });
    });

    describe("removeTasks", () => {
      it("removes the tasks with the given ids", () => {
        const { robot, send, busy, tasksOf, idsOf } = setup();
        busy(robot, drop(1), drop(2), drop(3));
        const [first, , third] = idsOf(robot);

        send({
          type: "removeTasks",
          id: robot,
          ids: [first, third].filter(id => id != null),
        });

        expect(tasksOf(robot)).toEqual([drop(2)]);
      });

      it("ignores an id which is not in the list", () => {
        const { robot, send, busy, tasksOf } = setup();
        busy(robot, drop(1));

        send({ type: "removeTasks", id: robot, ids: [unsafeTaskId(99)] });

        expect(tasksOf(robot)).toEqual([drop(1)]);
      });

      it("stops the entity walking to a removed first task", () => {
        const { world, robot, send, busy, idsOf } = setup();
        busy(robot, drop(1), drop(2));

        send({ type: "removeTasks", id: robot, ids: idsOf(robot).slice(0, 1) });

        expect(world.entities.optGet(robot, "destination")).toBeUndefined();
      });

      it("keeps the first task going while others are removed", () => {
        const { world, player, robot, send, busy, tasksOf, idsOf } = setup();
        const destination = busy(robot, gatherEntity(player, 5), drop(1));

        send({ type: "removeTasks", id: robot, ids: idsOf(robot).slice(1) });

        expect(tasksOf(robot)).toEqual([gatherEntity(player, 5)]);
        expect(world.entities.get(robot, "destination")).toBe(destination);
      });
    });

    describe("reorderTask", () => {
      const moveLast = (index: number) => {
        const context = setup();
        const { robot, send, busy, idsOf } = context;
        busy(robot, drop(1), drop(2), drop(3));
        const taskId = idsOf(robot).at(-1) ?? raise(new Error("No tasks"));

        send({ type: "reorderTask", id: robot, taskId, index });

        return context;
      };

      it("moves the task to the index, keeping its id", () => {
        const { robot, tasksOf, listOf } = moveLast(1);

        expect(tasksOf(robot)).toEqual([drop(1), drop(3), drop(2)]);
        expect(listOf(robot).tasks.get(unsafeTaskId(2))).toEqual(drop(3));
      });

      it("moves a task to the end given an index past it", () => {
        const { robot, send, busy, tasksOf, idsOf } = setup();
        busy(robot, drop(1), drop(2));
        const [taskId = unsafeTaskId(0)] = idsOf(robot);

        send({ type: "reorderTask", id: robot, taskId, index: 99 });

        expect(tasksOf(robot)).toEqual([drop(2), drop(1)]);
      });

      it("ignores an id which is not in the list", () => {
        const { robot, send, busy, tasksOf } = setup();
        busy(robot, drop(1), drop(2));

        send({
          type: "reorderTask",
          id: robot,
          taskId: unsafeTaskId(99),
          index: 0,
        });

        expect(tasksOf(robot)).toEqual([drop(1), drop(2)]);
      });

      it("loses the progress and destination of a task moved from first", () => {
        const { world, player, robot, send, busy, tasksOf, idsOf } = setup();
        busy(robot, gatherEntity(player, 5), drop(1));
        const [taskId = unsafeTaskId(0)] = idsOf(robot);

        send({ type: "reorderTask", id: robot, taskId, index: 1 });

        expect(tasksOf(robot)).toEqual([drop(1), gatherEntity(player)]);
        expect(world.entities.optGet(robot, "destination")).toBeUndefined();
      });
    });

    describe("setTaskMode", () => {
      it.each(TASK_MODES)("sets the mode to %s, and sends it", mode => {
        const { world, robot, send, listOf } = setup();
        world.entities.flushDirtyEntities();

        send({ type: "setTaskMode", id: robot, mode });

        expect(listOf(robot).mode).toBe(mode);
        expect(world.entities.flushDirtyEntities()).toEqual([robot]);
      });

      it("sets it on the player's own list", () => {
        const { player, send, listOf } = setup();

        send({ type: "setTaskMode", id: player, mode: "once" });

        expect(listOf(player).mode).toBe("once");
      });

      it.each(["once", "loop"] as const)(
        "keeps the tasks, and the first one going, on %s",
        mode => {
          const { world, player, robot, send, busy, tasksOf } = setup();
          const destination = busy(robot, gatherEntity(player, 5), drop(1));

          send({ type: "setTaskMode", id: robot, mode });

          expect(tasksOf(robot)).toEqual([gatherEntity(player, 5), drop(1)]);
          expect(world.entities.get(robot, "destination")).toBe(destination);
        }
      );

      it("loses the progress and destination of the first task on rest", () => {
        const { world, player, robot, send, busy, tasksOf } = setup();
        busy(robot, gatherEntity(player, 5), drop(1));

        send({ type: "setTaskMode", id: robot, mode: "rest" });

        expect(tasksOf(robot)).toEqual([gatherEntity(player), drop(1)]);
        expect(world.entities.optGet(robot, "destination")).toBeUndefined();
      });

      it("leaves a list already resting as it is", () => {
        const { world, robot, send, busy } = setup();
        send({ type: "setTaskMode", id: robot, mode: "rest" });
        const destination = busy(robot, drop(1));

        send({ type: "setTaskMode", id: robot, mode: "rest" });

        expect(world.entities.get(robot, "destination")).toBe(destination);
      });
    });

    it.each([
      ["addTasks", { type: "addTasks", tasks: [drop(2)] }],
      ["removeTasks", { type: "removeTasks", ids: [unsafeTaskId(0)] }],
      [
        "reorderTask",
        { type: "reorderTask", taskId: unsafeTaskId(1), index: 0 },
      ],
      ["setTaskMode", { type: "setTaskMode", mode: "rest" }],
    ] as const)(
      "does not let %s touch another player's tasks",
      (_name, message) => {
        const { world, send, busy, listOf } = setup();
        const other = createPlayer(world);
        busy(other, drop(0), drop(1));
        const { mode } = listOf(other);
        const tasks = [...listOf(other).tasks];

        send({ ...message, id: other } as ClientMessage);

        expect([...listOf(other).tasks]).toEqual(tasks);
        expect(listOf(other).mode).toBe(mode);
        expect(world.entities.flushDirtyEntities()).toEqual([]);
      }
    );

    it("ignores an entity with no task list", () => {
      const { world, add } = setup();
      const id = world.entities.spawn({ type: "robot" });
      world.entities.flushDirtyEntities();

      add(id, drop(1));

      expect(world.entities.optGet(id, "taskList")).toBeUndefined();
      expect(world.entities.flushDirtyEntities()).toEqual([]);
    });
  });

  describe("dropItem", () => {
    const feet = Vector.create(5.25, 6.25);

    /** A player holding `count` of an item, who can drop one of it. */
    const holder = (count: number) => {
      const world = new World();
      const player = createPlayer(world, feet.copy());
      const inventory = world.entities.get(player, "inventory");
      // Not one a new player starts with, so all that's held is set here.
      const itemType =
        itemTypes.find(tpe => inventory[tpe] == null) ??
        raise(new Error("New players hold every item"));
      inventory[itemType] = { count };
      world.entities.flushDirtyEntities();

      const drop = () => {
        messageHandler(stateWith(world, [player, []]), player, {
          type: "dropItem",
          itemType,
        });
      };
      const held = () => inventory[itemType];
      const lying = () => world.entities.query("canPickup");
      return { world, player, itemType, drop, held, lying };
    };

    it("puts one of the item on the ground at the player's feet", () => {
      const { world, player, itemType, drop, held, lying } = holder(2);

      drop();

      expect(held()).toEqual({ count: 1 });
      const [item = player, ...others] = lying();
      expect(others).toEqual([]);
      expect(world.entities.get(item, "inventory")).toEqual({
        [itemType]: { count: 1 },
      });
      expect(world.entities.get(item, "position").distTo(feet)).toBeLessThan(
        Math.sqrt(defaultDataConfig.items.pickupSqrRadius)
      );
      expect(world.entities.get(item, "pickupDenied")).toBe(player);
      expect(world.entities.flushDirtyEntities()).toEqual(
        expect.arrayContaining([player, item])
      );
    });

    it("empties the slot with the last one", () => {
      const { drop, held } = holder(1);

      drop();

      expect(held()).toBeUndefined();
    });

    it("adds it to the pile the player is standing on", () => {
      const { world, itemType, drop, lying } = holder(2);
      const pile = createPile(world, feet);
      world.entities.flushDirtyEntities();

      drop();

      expect(world.entities.flushDirtyEntities()).toContain(pile);

      drop();

      expect(world.entities.get(pile, "inventory")).toEqual({
        [itemType]: { count: 2 },
      });
      expect(lying()).toEqual([]);
    });

    it("drops nothing once none are held", () => {
      const { world, drop, lying } = holder(1);
      drop();
      world.entities.flushDirtyEntities();

      drop();

      expect(lying()).toHaveLength(1);
      expect(world.entities.flushDirtyEntities()).toEqual([]);
    });
  });

  describe("chooseRecipe", () => {
    const recipe = findRecipeId(
      id =>
        defaultDataConfig.processing.processors.get("pile")?.recipes.has(id) ===
        true
    );

    const choose = (
      world: World,
      processor: EntityId,
      id: RecipeId = recipe
    ) => {
      const player = createPlayer(world);
      messageHandler(stateWith(world, [player, []]), player, {
        type: "chooseRecipe",
        processor,
        recipe: id,
      });
    };

    it("queues the recipe on an idle pile", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));

      choose(world, pile);

      expect(world.entities.get(pile, "process")).toEqual({
        type: "queued",
        recipe,
      });
    });

    it("swaps the recipe already queued", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      choose(world, pile);
      const other = [
        ...(defaultDataConfig.processing.processors.get("pile")?.recipes ?? []),
      ].find(id => id !== recipe);

      choose(world, pile, other);

      expect(world.entities.get(pile, "process")).toEqual({
        type: "queued",
        recipe: other,
      });
    });

    it("leaves work under way alone", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      const active: ActiveProcess = { type: "active", recipe, progress: 0.5 };
      world.entities.add(pile, "process", active);

      choose(world, pile);

      expect(world.entities.get(pile, "process")).toEqual(active);
    });

    it("leaves a processor which can't make the recipe alone", () => {
      const world = new World();
      const processor = world.entities.spawn({
        type: "robot",
        position: Vector.zero(2),
        process: IDLE_PROCESS,
      });

      choose(world, processor);

      expect(world.entities.get(processor, "process")).toBe(IDLE_PROCESS);
    });

    it("does nothing for something which can't process", () => {
      const world = new World();
      const id = world.entities.spawn({ position: Vector.zero(2) });

      choose(world, id);
      choose(world, unsafeEntityId(99));

      expect(world.entities.optGet(id, "process")).toBeUndefined();
    });
  });

  describe("endProcess", () => {
    const recipe = findRecipeId();

    const end = (world: World, processor: EntityId) => {
      const player = createPlayer(world);
      messageHandler(stateWith(world, [player, []]), player, {
        type: "endProcess",
        processor,
      });
    };

    it("drops the materials of work under way, going idle", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      world.entities.add(pile, "process", {
        type: "active",
        recipe,
        progress: 0.5,
      });

      end(world, pile);

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
      expect(
        world.entities
          .query("canPickup")
          .map(id => world.entities.get(id, "inventory"))
      ).toEqual(
        getRecipe(recipe).inputs.map(({ type: tpe, count }) => ({
          [tpe]: { count },
        }))
      );
    });

    it("clears a queued recipe, dropping nothing", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      world.entities.add(pile, "process", { type: "queued", recipe });

      end(world, pile);

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
      expect(world.entities.query("canPickup")).toEqual([]);
    });

    it("does nothing for an idle pile or something which can't process", () => {
      const world = new World();
      const pile = createPile(world, Vector.zero(2));
      const id = world.entities.spawn({ position: Vector.zero(2) });

      end(world, pile);
      end(world, id);
      end(world, unsafeEntityId(99));

      expect(world.entities.get(pile, "process")).toBe(IDLE_PROCESS);
      expect(world.entities.optGet(id, "process")).toBeUndefined();
    });
  });

  it("throws on a message it does not know", () => {
    const world = new World();
    const player = createPlayer(world);

    expect(() => {
      // @ts-expect-error the message type is not part of the protocol
      messageHandler(stateWith(world), player, { type: "unknown" });
    }).toThrow("Value not exhausted");
  });
});
