import { itemTypes } from "@colony-builder/shared";
import { toElement } from "niall-utils/ui";
import { describe, expect, it } from "vitest";

import { amountOf, itemLabels } from "./item.ts";

const [itemType] = itemTypes;

describe("itemLabels", () => {
  it.each(itemTypes)("names %s", tpe => {
    expect(itemLabels[tpe]).not.toBe("");
  });

  it("gives each item a different name", () => {
    expect(new Set(Object.values(itemLabels)).size).toBe(itemTypes.length);
  });
});

describe("amountOf", () => {
  const amount = toElement(
    `<div>${amountOf({ type: itemType, count: 3 })}</div>`
  );

  it("shows the count, then the icon, then the name", () => {
    expect(
      [...amount.querySelectorAll("span")].map(({ className }) => className)
    ).toEqual(["count", "icon", "label"]);
  });

  it("says how many, as Nx", () => {
    expect(amount.querySelector(".count")?.textContent).toBe("3x");
  });

  it("names the item", () => {
    expect(amount.querySelector(".label")?.textContent).toBe(
      itemLabels[itemType]
    );
  });
});
