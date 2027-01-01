import type { System } from "@little-foundry/shared";

import type { State } from "../state.ts";

export type ServerSystem = System<State>;
// no-named-type: this is the name; taking the parameter keeps the two in step.
export type ServerSystemContext = Parameters<ServerSystem>[0];
