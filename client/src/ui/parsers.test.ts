import { unsafeRoomCode } from "@colony-builder/shared";
import { getElement, toElement } from "niall-utils/ui";
import { createParsers, SeriForm } from "seriform";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { passwordParser, roomCodeParser, worldRowParser } from "./parsers.ts";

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
    host: vi.fn(),
    rename: vi.fn(),
    remove: vi.fn(),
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
    const name = () => getElement<HTMLInputElement>(".name", element);
    return { parser, element, part, name };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the world, and gives it back", () => {
    const { parser, element, part, name } = row();

    expect(name().value).toBe(world.name);
    expect(part(".details").textContent).toContain(world.seed);
    expect(parser.getValue(element)).toBe(world);
    // Nothing is kept of a row, and a list draws it afresh.
    expect(parser.serialise(false)).toBeNull();
    expect(() => {
      parser.updateValue(element, false);
    }).not.toThrow();
  });

  it.each(["play", "host"] as const)("can %s it", action => {
    row().part(`.${action}`).click();

    expect(actions[action]).toHaveBeenCalledExactlyOnceWith(world);
  });

  it("renames it, without the space around the name", () => {
    const input = row().name();
    input.value = "  New name ";

    input.dispatchEvent(new Event("change"));

    expect(actions.rename).toHaveBeenCalledExactlyOnceWith(world, "New name");
  });

  it("removes it only on the second press", () => {
    const button = row().part(".delete");

    button.click();
    expect(actions.remove).not.toHaveBeenCalled();

    button.click();
    expect(actions.remove).toHaveBeenCalledExactlyOnceWith(world);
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
