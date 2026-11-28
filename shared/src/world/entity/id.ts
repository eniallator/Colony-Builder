import { unsafeTag, type Tagged } from "niall-utils/core";

import { encNumber, encTagged } from "../../encoding/index.ts";

// Apart from the other entity types so that components can refer to entities.

export type EntityId = Tagged<number, "EntityId">;
export const unsafeEntityId = unsafeTag<EntityId>();

export const encEntityId = encTagged<EntityId>(encNumber("u32"));
