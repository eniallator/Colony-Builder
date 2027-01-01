import { tuple } from "niall-utils/core";
import { typedFromEntries, typedToEntries } from "niall-utils/data";
import { addListener, toElement } from "niall-utils/ui";
import { valueParser } from "seriform";

import type { KeyBinding } from "../../config/index.ts";
import { modifiersOf, type Modifiers } from "../../input/keyboard.ts";

// The name of each modifier, in the order they are written.
const MODIFIERS = { ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Meta" };

// Codes whose names don't read as what is on the key.
const KEY_NAMES: Partial<Record<string, string>> = { Equal: "=", Minus: "-" };

// The codes of the modifiers themselves.
const MODIFIER_CODE = /^(Control|Alt|Shift|Meta)/;

const modifiersIn = (binding: KeyBinding): (keyof Modifiers)[] =>
  typedToEntries(MODIFIERS)
    .map(([modifier]) => modifier)
    .filter(modifier => binding[modifier] === true);

const bindingOf = (
  code: string,
  modifiers: (keyof Modifiers)[]
): KeyBinding => {
  const held: Partial<Record<keyof Modifiers, true>> = typedFromEntries(
    modifiers.map(modifier => tuple(modifier, true))
  );
  return { code, ...held };
};

const keyName = (code: string): string =>
  KEY_NAMES[code] ??
  code.replace(/^(Key|Digit)/, "").replace(/([a-z])([A-Z0-9])/g, "$1 $2");

// What a binding reads as.
const labelOf = (binding: KeyBinding): string =>
  [
    ...modifiersIn(binding).map(modifier => MODIFIERS[modifier]),
    keyName(binding.code),
  ].join(" + ");

const serialiseBinding = (binding: KeyBinding): string =>
  [...modifiersIn(binding), binding.code].join("-");

const parseBinding = (text: string): KeyBinding => {
  const parts = new Set(text.split("-"));
  const modifiers = typedToEntries(MODIFIERS)
    .map(([modifier]) => modifier)
    .filter(modifier => parts.has(modifier));
  return bindingOf(text.slice(text.lastIndexOf("-") + 1), modifiers);
};

/**
 * A button showing the key bound to a control. Once pressed, it takes the next
 * key, with the modifiers held, as the new one. Escape gives up. A fixed one
 * only shows its key.
 */
export const keyBindingParser = (
  label: string,
  initial: KeyBinding,
  isFixed = false
) =>
  valueParser<KeyBinding>(({ onChange, getValue }) => {
    // What the button shows, apart from while it records.
    let bound = initial;
    const show = (button: HTMLElement, binding: KeyBinding) => {
      bound = binding;
      button.textContent = labelOf(binding);
      delete button.dataset["recording"];
    };

    return {
      html: (id, query) => {
        const button = toElement(
          `<button type="button" id="${id ?? ""}"></button>`
        );
        show(button, query == null ? initial : parseBinding(query));
        button.toggleAttribute("disabled", isFixed);
        // The code last recorded, whose release mustn't press the button.
        let recorded: string | undefined;

        addListener(button, "click", () => {
          button.dataset["recording"] = "";
          button.textContent = "Press a key";
        });
        addListener(button, "blur", () => {
          show(button, bound);
        });
        addListener(button, "keydown", evt => {
          if (button.dataset["recording"] == null) return;
          // The key is only being recorded, so does nothing else.
          evt.preventDefault();
          evt.stopPropagation();
          if (MODIFIER_CODE.test(evt.code)) return;

          recorded = evt.code;
          if (evt.code === "Escape") {
            show(button, bound);
          } else {
            const held = typedToEntries(modifiersOf(evt))
              .filter(([, down]) => down)
              .map(([modifier]) => modifier);
            const binding = bindingOf(evt.code, held);
            show(button, binding);
            onChange(binding);
          }
        });
        addListener(button, "keyup", evt => {
          if (evt.code === recorded) evt.preventDefault();
        });
        return button;
      },
      getValue: () => bound,
      updateValue: button => {
        show(button, getValue());
      },
      serialise: () => serialiseBinding(getValue()),
    };
  }, label);
