import {
  encCharacter,
  unsafeColourName,
  unsafeLookName,
  unsafePartName,
  unsafeSlotName,
  type LookJson,
} from "@little-foundry/shared";
import { getElement, toElement } from "niall-utils/ui";
import { SeriForm } from "seriform";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { coloursOf } from "../../art/index.ts";
import { defaultClientConfig, setClientConfig } from "../../config/index.ts";
import { characterFields, characterFrom } from "./character-form.ts";

vi.mock("../../art/index.ts", () => ({ coloursOf: vi.fn() }));

const [body, head] = [unsafeSlotName("body"), unsafeSlotName("head")];
const coat = unsafePartName("coat");
const vest = unsafePartName("vest");
const face = unsafePartName("face");
const cloth = unsafeColourName("cloth");
const skin = unsafeColourName("skin");
const CLOTH = "#111111";
const SKIN = "#222222";
const DEFAULTS = { [cloth]: CLOTH, [skin]: SKIN };

// A slot with a choice, only one of whose parts is coloured, and one without.
const look: LookJson = {
  slots: [
    {
      name: body,
      default: coat,
      parts: { [coat]: { colours: { [cloth]: CLOTH } }, [vest]: {} },
    },
    {
      name: head,
      default: face,
      parts: { [face]: { colours: { [skin]: SKIN } } },
    },
  ],
};
const names = {
  ...defaultClientConfig.localisation.looks[unsafeLookName("player")],
  slots: { [body]: "Body" },
  parts: { [body]: { [coat]: "Coat", [vest]: "Vest" } },
  colours: { [cloth]: "Cloth" },
};

const build = () => {
  const element = toElement("<div></div>");
  const form = new SeriForm(characterFields(look, names), element, {
    query: "",
  });
  const input = (id: string) => getElement<HTMLInputElement>(`#${id}`, element);
  const change = (id: string, value: string) => {
    input(id).value = value;
    input(id).dispatchEvent(new Event("change"));
  };
  return { form, element, input, change };
};
const hidden = (element: Element) =>
  element.querySelectorAll(".config-item > .hidden").length;

beforeEach(() => {
  setClientConfig(defaultClientConfig);
  vi.mocked(coloursOf).mockReturnValue(DEFAULTS);
});

describe("characterFields", () => {
  it("offers a choice only where there is one, by name", () => {
    const { element } = build();

    expect(element.querySelectorAll("select")).toHaveLength(1);
    expect([...element.querySelectorAll("option")].map(o => o.text)).toEqual([
      "Coat",
      "Vest",
    ]);
  });

  it("falls back to an ID which has no name", () => {
    const element = toElement("<div></div>");

    new SeriForm(
      characterFields(look, {
        ...names,
        slots: {},
        parts: {},
        colours: {},
      }),
      element,
      { query: "" }
    );

    expect(element.querySelector("option")?.text).toBe(coat);
  });

  it("shows a colour only while a chosen part has it", () => {
    const { element, change, form } = build();
    expect(hidden(element)).toBe(0);

    change(body, vest);

    expect(hidden(element)).toBe(1);
    expect(form.getValue(`${cloth}-colour`)).toBeUndefined();
    change(body, coat);
    expect(hidden(element)).toBe(0);
  });

  it("starts from the character in force", () => {
    setClientConfig({
      ...defaultClientConfig,
      character: {
        name: "Ada",
        look: { parts: { [body]: vest }, colours: {} },
      },
    });

    const { input, element } = build();

    expect(input("name").value).toBe("Ada");
    expect(input(body).value).toBe(vest);
    expect(hidden(element)).toBe(1);
  });
});

describe("characterFrom", () => {
  const settings = {
    name: "  Ada   Lovelace ",
    [body]: coat,
    [`${cloth}-colour`]: "00ff00",
    [`${skin}-colour`]: SKIN.slice(1),
  };

  it("keeps the parts chosen, and only the colours changed", () => {
    const character = characterFrom(look, settings);

    expect(character).toEqual({
      name: "Ada Lovelace",
      look: { parts: { [body]: coat }, colours: { [cloth]: "#00ff00" } },
    });
    expect(encCharacter.guard(character)).toBe(true);
  });

  it("leaves out what has no value", () => {
    expect(characterFrom(look, {}).look).toEqual({ parts: {}, colours: {} });
  });

  it.each(["", "<b>"])("takes the name in force in place of %j", name => {
    expect(characterFrom(look, { ...settings, name }).name).toBe(
      defaultClientConfig.character.name
    );
  });
});
