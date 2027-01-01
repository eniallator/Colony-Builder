import {
  getWorldConfig,
  itemTypes,
  type WorldConfig,
} from "@colony-builder/shared";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { paintItemIcon } from "../widgets/item.ts";
import { setupWorldMenu } from "./world-menu.ts";
import { worldRulesFrom } from "./world-rules.ts";
import { loadPage } from "#test/page";

vi.mock("../widgets/item.ts", () => ({ paintItemIcon: vi.fn() }));
// A form of one number and one item stands in for the rules.
vi.mock("./world-rules.ts", async () => {
  const { createParsers, listParser, numberParser } = await import("seriform");
  const { itemTypes } = await import("@colony-builder/shared");
  const { itemCountParser } = await import("./item-count.ts");

  return {
    worldRulesFrom: vi.fn(),
    worldRuleParsers: () =>
      createParsers({
        "save-seconds": numberParser({ label: "Number", default: 0 }),
        starting: listParser({
          default: [{ type: itemTypes[0], count: 1 }],
          field: itemCountParser(9),
        }),
      }),
  };
});

const configure = vi.fn<(config: WorldConfig) => void>();

const open = () => {
  getElement("#world-link").click();
};
const apply = () => getElement<HTMLButtonElement>("#world-apply");
const alert = () => getElement('[data-page="world"] .page-alert');
const type = (value: string) => {
  const input = getElement<HTMLInputElement>("#host-save-seconds");
  input.value = value;
  input.dispatchEvent(new Event("change"));
};

// What the number typed adds to the time between saves.
const addTyped = () => {
  vi.mocked(worldRulesFrom).mockImplementation((values, base) => ({
    ...base,
    save: {
      ...base.save,
      interval: base.save.interval + values["save-seconds"],
    },
  }));
};

beforeEach(() => {
  vi.clearAllMocks();
  loadPage();
  addTyped();
  setupWorldMenu(configure);
});

describe("setupWorldMenu", () => {
  it("fills the page as it is opened, with nothing to apply", () => {
    open();

    expect(getElement("#world-rules").childElementCount).toBe(1);
    expect(paintItemIcon).toHaveBeenCalledExactlyOnceWith(
      expect.any(HTMLElement),
      itemTypes[0]
    );
    expect(apply().disabled).toBe(true);
    expect(alert().hidden).toBe(true);
  });

  it("keeps each label with its own field", () => {
    open();

    expect(
      getElement<HTMLLabelElement>('label[for="host-save-seconds"]').control
    ).toBe(getElement("#host-save-seconds"));
  });

  it("offers to apply only while the rules differ from those in force", () => {
    open();

    type("1");

    expect(apply().disabled).toBe(false);
    expect(alert().hidden).toBe(false);
    expect(alert().textContent).not.toBe("");

    type("0");

    expect(apply().disabled).toBe(true);
    expect(alert().hidden).toBe(true);
  });

  it.each<[string, (base: WorldConfig) => WorldConfig]>([
    [
      "a list of another length",
      base => ({
        ...base,
        drops: { ...base.drops, ports: { input: [] } },
      }),
    ],
    [
      "a position moved",
      base => ({ ...base, world: { ...base.world, spawnPos: [1, 2] } }),
    ],
    [
      "an entry added",
      base => ({
        ...base,
        player: { startingInventory: { [itemTypes[0]]: 1 } },
      }),
    ],
  ])("counts %s as a difference", (_name, change) => {
    vi.mocked(worldRulesFrom).mockImplementation((_, base) => change(base));
    open();

    type("1");

    expect(apply().disabled).toBe(false);
  });

  it.each([
    ["the page's button", apply],
    [
      "the alert's button",
      () => getElement<HTMLButtonElement>("button", alert()),
    ],
  ])("does nothing with a change until applied by %s", (_name, button) => {
    open();

    type("1");

    expect(configure).not.toHaveBeenCalled();

    button().click();

    expect(configure).toHaveBeenCalledOnce();
    expect(configure.mock.lastCall?.[0].save.interval).toBe(
      getWorldConfig().save.interval + 1
    );
    expect(apply().disabled).toBe(true);
    expect(alert().hidden).toBe(true);
  });

  it("applies what the latest opening holds, once", () => {
    open();
    open();

    type("1");
    apply().click();

    expect(configure).toHaveBeenCalledOnce();
  });
});
