import { describe, expect, it, vi } from "vitest";

import { clickableCallback, clickableSelect } from "./clickable.ts";

describe("clickableCallback", () => {
  it("wraps the callback", () => {
    const onClick = vi.fn();
    const run = clickableCallback(onClick);

    expect(run.type).toBe("callback");
    run.onClick();
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("clickableSelect", () => {
  it("keeps the options and passes the picked value to the handler", () => {
    const onSelect = vi.fn<(value: string) => void>();
    const options = [
      { label: "Follow", value: "follow" },
      { label: "Stop", value: "stop" },
    ];
    const run = clickableSelect("Pick one", options, onSelect);

    expect(run.type).toBe("select");
    expect(run.title).toBe("Pick one");
    expect(run.options).toEqual(options);
    run.onSelect("stop");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("stop");
  });
});
