import {
  unsafeEntityId,
  unsafePartName,
  unsafeRoomCode,
} from "@colony-builder/shared";
import { testCharacter } from "@colony-builder/shared/testing";
import { getElement, toElement } from "niall-utils/ui";
import { createParsers, SeriForm } from "seriform";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  partParser,
  passwordParser,
  playerRowParser,
  roomCodeParser,
  worldRowParser,
} from "./parsers.ts";
import { paintPreview } from "./settings/preview.ts";

vi.mock("./settings/preview.ts", () => ({ paintPreview: vi.fn() }));

const build = () => {
  const container = toElement("<div></div>");
  const form = new SeriForm(
    createParsers({
      secret: passwordParser("Password"),
      code: roomCodeParser("Code"),
    }),
    container,
    { query: "" }
  );
  const input = (id: string) =>
    getElement<HTMLInputElement>(`#${id}`, container);
  const type = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event("change"));
  };
  return { form, input, type };
};

describe("partParser", () => {
  const named = unsafePartName("named");
  const other = unsafePartName("other");
  const parts = () => {
    const container = toElement("<div></div>");
    const form = new SeriForm(
      createParsers({
        part: partParser("Part", { [named]: "Named" }, [named, other], other),
      }),
      container,
      { query: "" }
    );
    return { form, container };
  };

  it("shows each part by its name, or else its ID", () => {
    const { container } = parts();

    expect(
      [...container.querySelectorAll("option")].map(option => [
        option.value,
        option.text,
      ])
    ).toEqual([
      [named, "Named"],
      [other, other],
    ]);
  });

  it("starts on the part given", () => {
    expect(parts().form.getValue("part")).toBe(other);
  });
});

describe("passwordParser", () => {
  it("is a masked field, starting with no password", () => {
    const { form, input } = build();

    expect(input("secret").type).toBe("password");
    expect(form.getValue("secret")).toBeUndefined();
  });

  it("gives what is typed, spaces and all, until it is emptied", () => {
    const { form, type } = build();

    type("secret", " p ");
    expect(form.getValue("secret")).toBe(" p ");

    type("secret", "");
    expect(form.getValue("secret")).toBeUndefined();
  });

  it("can be set", () => {
    const { form, input, type } = build();
    type("secret", "p");

    form.setValue("secret", undefined);

    expect(input("secret").value).toBe("");
  });

  it("is never kept", () => {
    const { form, type } = build();

    type("secret", "p");

    expect(form.serialiseToUrlParams()).toBe("");
  });
});

describe("worldRowParser", () => {
  const world = { id: "a", name: "Home", seed: "seed", lastPlayed: 0 };
  const actions = {
    play: vi.fn(),
    remove: vi.fn(),
    picture: vi.fn<() => Promise<string | undefined>>(),
  };

  const row = () => {
    // Drawn from a value, as each row of a list is.
    const parser = worldRowParser(actions).methods({
      id: null,
      onChange: vi.fn(),
      getValue: () => world,
      siblings: undefined,
    });
    const element = parser.html(null, null, false);
    const part = (selector: string) => getElement(selector, element);
    return { parser, element, part };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    actions.picture.mockResolvedValue(undefined);
  });

  it("puts the world's picture behind it", async () => {
    actions.picture.mockResolvedValue("data:picture");

    const { element } = row();

    expect(actions.picture).toHaveBeenCalledExactlyOnceWith(world);
    await vi.waitFor(() => {
      expect(element.style.getPropertyValue("--thumbnail")).toBe(
        'url("data:picture")'
      );
    });
  });

  it("is left plain without a picture", async () => {
    const { element } = row();

    await Promise.resolve();

    expect(element.style.getPropertyValue("--thumbnail")).toBe("");
  });

  it("shows the world, and gives it back", () => {
    const { parser, element, part } = row();

    expect(part(".name").textContent).toBe(world.name);
    expect(part(".details").textContent).toContain(world.seed);
    expect(parser.getValue(element)).toBe(world);
    // Nothing is kept of a row, and a list draws it afresh.
    expect(parser.serialise(false)).toBeNull();
    expect(() => {
      parser.updateValue(element, false);
    }).not.toThrow();
  });

  it.each([".name", ".details"])("plays it on a click of %s", on => {
    row().part(on).click();

    expect(actions.play).toHaveBeenCalledExactlyOnceWith(world);
  });

  const press = (on: HTMLElement, key: string) =>
    on.dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
    );

  it.each(["Enter", " "])("plays it on %o with the row in focus", key => {
    const unhandled = press(row().element, key);

    expect(unhandled).toBe(false);
    expect(actions.play).toHaveBeenCalledExactlyOnceWith(world);
  });

  it("leaves other keys, and those on its button, alone", () => {
    const { element, part } = row();

    press(element, "a");
    press(part(".delete"), "Enter");

    expect(actions.play).not.toHaveBeenCalled();
  });

  it("plays it on a click of the row itself", () => {
    row().element.click();

    expect(actions.play).toHaveBeenCalledExactlyOnceWith(world);
  });

  it("removes it only on the second press", () => {
    const button = row().part(".delete");

    button.click();
    expect(actions.remove).not.toHaveBeenCalled();
    // Shown as a tick, and said to be one which confirms.
    expect(button.dataset["confirm"]).toBeDefined();
    expect(button.getAttribute("aria-label")).toBe(button.dataset["tip"]);

    button.click();
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith(world);
    expect(actions.play).not.toHaveBeenCalled();
  });
});

describe.each([
  ["passwordParser", passwordParser("Password"), undefined],
  ["roomCodeParser", roomCodeParser("Code"), ""],
])("%s's edges", (_, field, empty) => {
  const parser = () =>
    field.methods({
      id: null,
      onChange: vi.fn(),
      getValue: () => unsafeRoomCode("ABC") as never, // as-never-needed: either parser's value
      siblings: undefined,
    });

  it("can be drawn without an ID, and set", () => {
    const methods = parser();
    const element = methods.html(null, null, false);

    methods.updateValue(element, false);

    expect(methods.getValue(element)).toBe("ABC");
  });

  it("has nothing to say of an element which isn't its own", () => {
    const methods = parser();
    const other = document.createElement("div");

    methods.updateValue(other, false);

    expect(methods.getValue(other) ?? "").toBe(empty ?? "");
  });
});

describe("playerRowParser", () => {
  const player = {
    id: unsafeEntityId(2),
    character: testCharacter,
    canKick: true,
  };

  const row = (shown = player) => {
    const parser = playerRowParser(vi.fn()).methods({
      id: null,
      onChange: vi.fn(),
      getValue: () => shown,
      siblings: undefined,
    });
    const element = parser.html(null, null, false);
    return { parser, element, button: getElement(".kick", element) };
  };

  it("shows the player, pictured facing down", () => {
    const { parser, element } = row();

    expect(getElement(".name", element).textContent).toBe(testCharacter.name);
    expect(paintPreview).toHaveBeenLastCalledWith(
      getElement("canvas", element),
      testCharacter.look,
      ["down"]
    );
    expect(parser.getValue(element)).toBe(player);
    expect(parser.serialise(false)).toBeNull();
    expect(() => {
      parser.updateValue(element, false);
    }).not.toThrow();
  });

  it("removes them on a press of its button", () => {
    const kick = vi.fn();
    const element = playerRowParser(kick)
      .methods({
        id: null,
        onChange: vi.fn(),
        getValue: () => player,
        siblings: undefined,
      })
      .html(null, null, false);

    getElement(".kick", element).click();

    expect(kick).toHaveBeenCalledExactlyOnceWith(player.id);
  });

  it.each([true, false])("offers to remove them or not: %o", canKick => {
    expect(row({ ...player, canKick }).button.hidden).toBe(!canKick);
  });
});

describe("roomCodeParser", () => {
  it("gives the code in capitals, without the space around it", () => {
    const { form, type } = build();

    type("code", " abc ");

    expect(form.getValue("code")).toBe("ABC");
  });

  it("can be set", () => {
    const { form, input, type } = build();
    type("code", "abc");
    const code = form.getValue("code");
    type("code", "");

    form.setValue("code", code);

    expect(input("code").value).toBe("ABC");
  });

  it("is never kept", () => {
    const { form, type } = build();

    type("code", "abc");

    expect(form.serialiseToUrlParams()).toBe("");
  });
});
