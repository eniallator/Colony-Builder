import { itemTypes } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { createParsers, listParser, SeriForm } from "seriform";
import { describe, expect, it, vi } from "vitest";

import { paintItemIcon } from "../widgets/item.ts";
import { itemCountParser } from "./item-count.ts";

vi.mock("../../render/atlas.ts", () => ({
  requestAtlas: vi.fn(() => Promise.resolve()),
}));
vi.mock("../widgets/item.ts", () => ({ paintItemIcon: vi.fn() }));

const [first, second] = itemTypes;
const none = [first, second].map(type => ({ type, count: 0 }));

// A list of two items, with `query` read into it.
const build = (query: string = "") => {
  const element = toElement("<div></div>");
  const form = new SeriForm(
    createParsers({
      items: listParser({ default: none, field: itemCountParser(99) }),
    }),
    element,
    { query }
  );
  const input = (type: string) =>
    getElement<HTMLInputElement>(`[data-item="${type}"] input`, element);
  const change = (type: string, value: string) => {
    input(type).value = value;
    input(type).dispatchEvent(new Event("change"));
  };
  return { element, form, input, change };
};

describe("itemCountParser", () => {
  it("shows each row's item, with its count", () => {
    const { element, input } = build();

    expect(element.querySelectorAll("[data-item] .icon")).toHaveLength(2);
    expect(input(first).value).toBe("0");
  });

  it("has each row's icon painted once the atlas answers", async () => {
    vi.clearAllMocks();

    const { element } = build();

    await vi.waitFor(() => {
      expect(vi.mocked(paintItemIcon).mock.calls).toEqual(
        [...element.querySelectorAll("[data-item]")].map((row, i) => [
          row,
          none[i]?.type,
        ])
      );
    });
  });

  it("holds the count filled in", () => {
    const { form, change } = build();

    change(second, "3");

    expect(form.getValue("items")).toEqual([
      { type: first, count: 0 },
      { type: second, count: 3 },
    ]);
  });

  it("reads back the counts it wrote to a query", () => {
    const written = build();
    written.change(first, "5");

    const read = build(written.form.serialiseToUrlParams());

    expect(read.input(first).value).toBe("5");
    expect(read.input(second).value).toBe("0");
  });

  it("shows counts set from outside", () => {
    const { form, input } = build();

    form.setValue("items", [
      { type: first, count: 7 },
      { type: second, count: 0 },
    ]);

    expect(input(first).value).toBe("7");
  });

  it("redraws a row with the count it holds", () => {
    let held = { type: first, count: 0 };
    const row = itemCountParser(99).methods({
      id: null,
      onChange: () => undefined,
      getValue: () => held,
      externalCfg: { initial: null, default: held },
    });
    const element = row.html(null, null, false);
    held = { type: first, count: 4 };

    row.updateValue(element, false);

    expect(row.getValue(element)).toEqual(held);
  });

  it("fails without a default to say which item it is", () => {
    const form = createParsers({ item: itemCountParser(99) });

    expect(
      () => new SeriForm(form, toElement("<div></div>"), { query: "" })
    ).toThrow("default item");
  });
});
