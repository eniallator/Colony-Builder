import { itemTypes } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultClientConfig } from "../../config/index.ts";
import { getAtlas, type Atlas } from "../../render/atlas.ts";
import { amountOf, paintItemIcon } from "./item.ts";
import { atlasOf, spriteOf } from "#test/render";

vi.mock("../../render/atlas.ts", () => ({ getAtlas: vi.fn() }));

const [itemType] = itemTypes;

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
      defaultClientConfig.localisation.items[itemType]
    );
  });
});

describe("paintItemIcon", () => {
  const sprite = spriteOf({ cells: [[2, 1]] });
  const base = atlasOf({ [`item_${itemType}`]: sprite });
  // Four tiles across and two down.
  const atlas: Atlas = {
    ...base,
    sheet: {
      width: base.tileSize * 4,
      height: base.tileSize * 2,
    } as ImageBitmap,
  };
  let container: HTMLElement;
  const icon = () => getElement(".icon", container);

  beforeEach(() => {
    vi.mocked(getAtlas).mockReset();
    container = toElement(`<div><span class="icon"></span></div>`);
  });

  it.each<[string, Atlas | undefined]>([
    ["until the atlas loads", undefined],
    ["when the atlas has no sprite for the item", atlasOf({})],
  ])("leaves the icon blank %s", (_, loaded) => {
    vi.mocked(getAtlas).mockReturnValue(loaded);

    paintItemIcon(container, itemType);

    expect(icon().dataset["painted"]).toBeUndefined();
  });

  it("offsets the atlas sheet to the item's cell and tints the container", () => {
    vi.mocked(getAtlas).mockReturnValue(atlas);

    paintItemIcon(container, itemType);

    const { style, dataset } = icon();
    expect(dataset["painted"]).toBe("");
    expect(style.getPropertyValue("--atlas-url")).toBe(
      `url("${defaultClientConfig.textures.baseUrl}atlas.png")`
    );
    expect(style.getPropertyValue("--cell-x")).toBe("2");
    expect(style.getPropertyValue("--cell-y")).toBe("1");
    expect(style.getPropertyValue("--sheet-cols")).toBe("4");
    expect(style.getPropertyValue("--sheet-rows")).toBe("2");
    expect(container.style.getPropertyValue("--item-color")).toBe(
      sprite.colour
    );
  });

  it("paints only once", () => {
    vi.mocked(getAtlas).mockReturnValue(atlas);

    paintItemIcon(container, itemType);
    paintItemIcon(container, itemType);

    expect(getAtlas).toHaveBeenCalledOnce();
  });
});
