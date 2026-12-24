import { unsafeEntityId, uuidV7, type PlayerId } from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import { encIds } from "./ids.ts";

describe("encIds", () => {
  it("round-trips the next entity id and the players", () => {
    const ids = {
      nextEntityId: unsafeEntityId(7),
      players: new Map([
        [uuidV7() as PlayerId, { pos: [1.5, -2], id: unsafeEntityId(3) }],
      ] as const),
    };

    expect(encIds.decode(encIds.encode(ids))).toEqual(ids);
  });
});
