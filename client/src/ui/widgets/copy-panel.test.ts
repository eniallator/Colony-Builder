import { getElement, toElement } from "niall-utils/ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setupCopyPanel } from "./copy-panel.ts";

const writeText = vi.fn(() => Promise.resolve());

beforeEach(() => {
  vi.clearAllMocks();
  document.body.replaceChildren(toElement("<div><output></output></div>"));
  setupCopyPanel(getElement("div"), "Copy it");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const press = () => {
  getElement("button").click();
};

describe("setupCopyPanel", () => {
  it("names its button", () => {
    expect(getElement("button").getAttribute("aria-label")).toBe("Copy it");
  });

  it("copies what the panel says at the time", () => {
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    getElement("output").textContent = "said";

    press();

    expect(writeText).toHaveBeenCalledExactlyOnceWith("said");
  });

  it("copies nothing where there is no clipboard", () => {
    vi.stubGlobal("navigator", {});

    expect(press).not.toThrow();
    expect(writeText).not.toHaveBeenCalled();
  });
});
