import type { World } from "../world/index.ts";
import type { Time } from "./time.ts";

export interface SystemContext {
  world: World;
  time: Time;
}

export type System<Ctx = unknown> = (ctx: SystemContext & Ctx) => void;
