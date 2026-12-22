import { beforeEach, describe, expect, it, vi } from "vitest";

import { fbm } from "./noise.ts";
import { createShareAt } from "./share.ts";

vi.mock("./noise.ts", () => ({ fbm: vi.fn() }));

const noise = () => 0;
const shape = { scale: 1, octaves: 1, lacunarity: 2, persistence: 0.5 };
const sampling = { side: 8, step: 1 };

describe("createShareAt", () => {
  beforeEach(() => {
    // The noise rises from left to right.
    vi.mocked(fbm)
      .mockReset()
      .mockImplementation((_noise, [x]) => x);
  });

  it("splits what it samples into equal shares, lowest first", () => {
    const shareAt = createShareAt(noise, shape, sampling, 4);

    const shares = [-4, -3, -2, -1, 0, 1, 2, 3].map(x => shareAt([x, 0]));

    expect(shares).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it("gives everywhere the one share there is", () => {
    const shareAt = createShareAt(noise, shape, sampling, 1);

    expect([shareAt([-10, 0]), shareAt([10, 0])]).toEqual([0, 0]);
  });

  it("samples the noise it is given, in its shape", () => {
    createShareAt(noise, shape, sampling, 2);

    expect(fbm).toHaveBeenCalledTimes(sampling.side ** 2);
    expect(fbm).toHaveBeenCalledWith(noise, expect.anything(), shape);
  });
});
