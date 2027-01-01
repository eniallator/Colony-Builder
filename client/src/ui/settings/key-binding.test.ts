import { getElement, toElement } from "niall-utils/ui";
import { createParsers, listParser, SeriForm } from "seriform";
import { describe, expect, it, vi } from "vitest";

import type { KeyBinding } from "../../config/index.ts";
import { keyBindingParser } from "./key-binding.ts";

const initial: KeyBinding = { code: "KeyA" };

const build = (query: string = "") => {
  const element = toElement("<div></div>");
  const form = new SeriForm(
    createParsers({ bind: keyBindingParser("Bind", initial) }),
    element,
    { query }
  );
  const changed = vi.fn();
  form.addListener(changed);
  const button = getElement<HTMLButtonElement>("#bind", element);
  const key = (type: string, code: string, init: KeyboardEventInit = {}) => {
    const evt = new KeyboardEvent(type, {
      code,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    button.dispatchEvent(evt);
    return evt;
  };
  const record = (code: string, init?: KeyboardEventInit) => {
    button.click();
    return key("keydown", code, init);
  };
  return { element, form, changed, button, key, record };
};

describe("keyBindingParser", () => {
  it("shows the key it starts with", () => {
    const { form, button } = build();

    expect(button.textContent).toBe("A");
    expect(form.getValue("bind")).toEqual(initial);
  });

  it.each([
    [false, false],
    [true, true],
  ])("can't be pressed only if fixed: %s", (isFixed, disabled) => {
    const element = toElement("<div></div>");
    new SeriForm(
      createParsers({ bind: keyBindingParser("Bind", initial, isFixed) }),
      element,
      { query: "" }
    );

    expect(getElement<HTMLButtonElement>("#bind", element).disabled).toBe(
      disabled
    );
  });

  it("takes the next key pressed, with its modifiers", () => {
    const { form, button, record, changed } = build();

    const evt = record("KeyK", { ctrlKey: true, shiftKey: true });

    expect(evt.defaultPrevented).toBe(true);
    expect(form.getValue("bind")).toStrictEqual({
      code: "KeyK",
      ctrl: true,
      shift: true,
    });
    expect(button.textContent).toBe("Ctrl + Shift + K");
    expect(changed).toHaveBeenCalled();
  });

  it.each([
    ["Equal", "="],
    ["Digit4", "4"],
    ["NumpadAdd", "Numpad Add"],
  ])("shows %s as %s", (code, label) => {
    const { button, record } = build();

    record(code);

    expect(button.textContent).toBe(label);
  });

  it("waits past a modifier for the key", () => {
    const { button, record, key } = build();

    record("ControlLeft", { ctrlKey: true });
    expect(button.textContent).not.toBe("A");

    key("keydown", "KeyB", { ctrlKey: true });
    expect(button.textContent).toBe("Ctrl + B");
  });

  it("keeps the key from anything around it while recording", () => {
    const { element, record } = build();
    const heard = vi.fn();
    element.addEventListener("keydown", heard);

    record("KeyB");

    expect(heard).not.toHaveBeenCalled();
  });

  it("lets keys be until it is pressed", () => {
    const { form, key } = build();

    expect(key("keydown", "KeyB").defaultPrevented).toBe(false);
    expect(form.getValue("bind")).toEqual(initial);
  });

  it("swallows the release of only the key recorded", () => {
    const { record, key } = build();

    record("Space");

    expect(key("keyup", "Space").defaultPrevented).toBe(true);
    expect(key("keyup", "KeyB").defaultPrevented).toBe(false);
  });

  it("gives up on Escape", () => {
    const { button, record, changed } = build();

    record("Escape");

    expect(button.textContent).toBe("A");
    expect(changed).not.toHaveBeenCalled();
  });

  it("gives up on losing focus", () => {
    const { button, changed } = build();

    button.click();
    button.dispatchEvent(new Event("blur"));

    expect(button.textContent).toBe("A");
    expect(changed).not.toHaveBeenCalled();
  });

  it("shows a binding it is given", () => {
    const { form, button } = build();

    form.setValue("bind", { code: "KeyB", alt: true });

    expect(button.textContent).toBe("Alt + B");
  });

  it("works as a row of a list", () => {
    const element = toElement("<div></div>");
    const form = new SeriForm(
      createParsers({
        binds: listParser({
          default: [initial],
          field: keyBindingParser("Bind", initial),
        }),
      }),
      element,
      { query: "" }
    );

    expect(form.getValue("binds")).toEqual([initial]);
  });

  it("reads back the binding it wrote to a query", () => {
    const written = build();
    written.record("KeyK", { altKey: true, metaKey: true });

    const read = build(written.form.serialiseToUrlParams());

    expect(read.form.getValue("bind")).toStrictEqual(
      written.form.getValue("bind")
    );
  });
});
