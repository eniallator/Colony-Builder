import { describe, expect, it } from "vitest";

import { readConfig } from "./config.ts";

describe("readConfig", () => {
  it("has defaults, with a STUN server and no TURN", () => {
    const config = readConfig({});

    expect(config.stunUrls).not.toEqual([]);
    expect(config.turn).toBeUndefined();
    expect(config.trustProxy).toBe(false);
    expect(config.port).toBeGreaterThan(0);
  });

  it("takes what the environment sets", () => {
    const config = readConfig({
      DISPATCH_PORT: "1234",
      TRUST_PROXY: "true",
      STUN_URLS: "stun:a, stun:b,",
      TURN_URLS: "turn:a",
      TURN_SECRET: "secret",
      TURN_TTL_SEC: "60",
    });

    expect(config).toMatchObject({
      port: 1234,
      trustProxy: true,
      stunUrls: ["stun:a", "stun:b"],
      turn: { urls: ["turn:a"], secret: "secret", ttlSec: 60 },
    });
  });

  it("gives TURN credentials a lifetime of their own", () => {
    const { turn } = readConfig({ TURN_URLS: "turn:a", TURN_SECRET: "s" });

    expect(turn?.ttlSec).toBeGreaterThan(0);
  });

  it.each([{ TURN_URLS: "turn:a" }, { TURN_SECRET: "secret" }])(
    "leaves TURN off with only %o",
    env => {
      expect(readConfig(env).turn).toBeUndefined();
    }
  );
});
