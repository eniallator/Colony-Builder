import { describe, expect, it } from "vitest";

import { defaultWorldConfig, setWorldConfig } from "../../../config/index.ts";
import { itemTypes } from "../../../item/types.ts";
import { World } from "../../index.ts";
import { createPlayer } from "./player.ts";

describe("createPlayer", () => {
  it("spawns a player at the origin by default", () => {
    const world = new World();
    const id = createPlayer(world);

    expect(world.entities.get(id, "type")).toBe("player");
    expect(world.entities.get(id, "position")).toEqual([0, 0]);
    expect(world.entities.get(id, "speed")).toBe(
      defaultWorldConfig.player.speed
    );
    expect(world.entities.optGet(id, "conveyable")).toBeUndefined();
  });

  it("gives each player an inventory and task list of their own", () => {
    const world = new World();
    const [first, second] = [createPlayer(world), createPlayer(world)];
    const inventory = world.entities.get(first, "inventory");
    const other = world.entities.get(second, "inventory");
    const asSpawned = structuredClone(other);

    expect(inventory).not.toBe(other);
    expect(inventory.items).not.toBe(other.items);
    expect(world.entities.get(first, "taskList").tasks).not.toBe(
      world.entities.get(second, "taskList").tasks
    );
    // Neither does any stack in one change along with the other.
    for (const stack of Object.values(inventory.items)) stack.count += 1;
    expect(other).toEqual(asSpawned);
  });

  it("starts a player with the inventory the config gives", () => {
    const [type] = itemTypes;
    setWorldConfig({
      ...defaultWorldConfig,
      player: {
        ...defaultWorldConfig.player,
        startingInventory: { [type]: 3 },
      },
    });
    const world = new World();

    const id = createPlayer(world);

    expect(world.entities.get(id, "inventory").items).toEqual({
      [type]: { count: 3 },
    });
    setWorldConfig(defaultWorldConfig);
  });

  it("spawns at the given position", () => {
    const world = new World();
    const id = createPlayer(world, [4, 5]);

    expect(world.entities.get(id, "position")).toEqual([4, 5]);
  });
});
