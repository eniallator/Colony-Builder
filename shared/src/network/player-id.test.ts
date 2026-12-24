import { describe, expect, it } from "vitest";

import { encUuid } from "../encoding/index.ts";
import { encPlayerId } from "./player-id.ts";

describe("encPlayerId", () => {
  it("encodes a player id as a UUID", () => {
    expect(encPlayerId).toBe(encUuid);
  });
});
