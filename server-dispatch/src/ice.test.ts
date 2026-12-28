import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { sharedSecretIce } from "./ice.ts";

const stunUrls = ["stun:a"];

afterEach(() => {
  vi.useRealTimers();
});

describe("sharedSecretIce", () => {
  it("gives only STUN without TURN", async () => {
    const servers = await sharedSecretIce(stunUrls, undefined).issue("a");

    expect(servers).toEqual([{ urls: stunUrls }]);
  });

  it("signs a TURN credential which expires", async () => {
    vi.useFakeTimers({ now: 100_000 });
    const turn = { urls: ["turn:a"], secret: "secret", ttlSec: 60 };

    const servers = await sharedSecretIce(stunUrls, turn).issue("conn");

    const username = "160:conn";
    expect(servers).toEqual([
      { urls: stunUrls },
      {
        urls: turn.urls,
        username,
        credential: createHmac("sha1", turn.secret)
          .update(username)
          .digest("base64"),
      },
    ]);
  });
});
