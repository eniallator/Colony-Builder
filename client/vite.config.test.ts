import { describe, expect, it, vi } from "vitest";

import config from "./vite.config.ts";

const { init } = vi.hoisted(() => ({ init: vi.fn() }));

vi.mock("browser-sync", () => ({ default: { create: () => ({ init }) } }));
// Only the config itself is under test, not what vite makes of it.
vi.mock("vite", () => ({ defineConfig: (defined: unknown) => defined }));

describe("serving while watching", () => {
  it("never copies what is done in one browser to another", () => {
    const { plugins } = config({ command: "build", mode: "development" });
    const [plugin] = plugins ?? [];
    const { buildStart } = plugin as unknown as {
      buildStart: (this: { meta: { watchMode: boolean } }) => void;
    };

    buildStart.call({ meta: { watchMode: true } });

    // Clicks, scrolling and typing are each players' own.
    expect(init).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ ghostMode: false })
    );
  });
});
