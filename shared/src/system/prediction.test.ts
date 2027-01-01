import { describe, expect, it } from "vitest";

import { getWorldConfig } from "../config/index.ts";
import type { Pos } from "../geometry/pos.ts";
import { World } from "../world/index.ts";
import { predictionSystems } from "./prediction.ts";
import type { Time } from "./time.ts";
import type { System } from "./types.ts";

const time: Time = { start: 0, lastFrame: 0, now: 0, delta: 0 };

const runTick = (world: World, systems: System[], dt: number) => {
  for (const system of systems) {
    system({ world, time: { ...time, delta: dt } });
  }
};

const type = "player";
const speed = getWorldConfig().entities.speeds[type];
const dt = 1;
// Far enough that one tick never reaches it.
const destination: Pos = [10 * speed * dt, 0];
const oneTickOfTravel: Pos = [speed * dt, 0];

describe("predictionSystems", () => {
  it("moves an entity towards its destination", () => {
    const world = new World();
    const id = world.entities.spawn({
      type,
      position: [0, 0],
      destination: destination,
    });

    runTick(world, predictionSystems(), dt);

    expect(world.entities.get(id, "position")).toEqual(oneTickOfTravel);
  });

  it("applies a destination set by a given system on the same tick", () => {
    const world = new World();
    const id = world.entities.spawn({ type, position: [0, 0] });
    const sendAway: System = ({ world }) => {
      world.entities.add(id, "destination", destination);
    };

    runTick(world, predictionSystems(sendAway), dt);

    expect(world.entities.get(id, "position")).toEqual(oneTickOfTravel);
  });
});
