// The player's character, as a form made from what the atlas has to choose.
import {
  encPlayerName,
  MAX_NAME_LENGTH,
  unsafePartName,
  type Character,
  type ColourName,
  type LookJson,
  type LookName,
  type PartName,
} from "@colony-builder/shared";
import { tuple } from "niall-utils/core";
import { typedKeys, typedToEntries } from "niall-utils/data";
import {
  colorParser,
  dependency,
  derived,
  textParser,
  when,
  type InitParser,
  type InitParserObject,
  type Parser,
} from "seriform";

import { coloursOf } from "../../art/index.ts";
import { getClientConfig, type ClientConfig } from "../../config/index.ts";
import { partParser } from "../parsers.ts";

export type CharacterSettings = Record<string, string | undefined>;

type LookNames = ClientConfig["localisation"]["looks"][LookName];

type Slot = LookJson["slots"][number];

// Colour fields are kept apart from the slot of the same name.
const colourField = (colour: ColourName): string => `${colour}-colour`;

const partsOwning = ({ parts }: Slot, colour: ColourName): PartName[] =>
  typedToEntries(parts)
    .filter(([, part]) => part.colours?.[colour] != null)
    .map(([name]) => name);

const hasChoice = ({ parts }: Slot): boolean => Object.keys(parts).length > 1;

// Shown only while a chosen part owns the colour.
const colourParser = (
  { slots }: LookJson,
  colour: ColourName,
  label: string,
  initial: string
): InitParser<Parser<string | undefined>> => {
  // Colour values are held without their `#`.
  const parser = colorParser({ label, default: initial.slice(1) });
  const owners = slots
    .map(slot => ({ slot, parts: partsOwning(slot, colour) }))
    .filter(({ parts }) => parts.length > 0);

  // A slot without a choice always has its part.
  return owners.some(({ slot }) => !hasChoice(slot))
    ? parser
    : when({
        label,
        condition: derived(
          (...picked) =>
            owners.some(({ parts }, i) =>
              parts.includes(picked[i] as PartName)
            ),
          ...owners.map(({ slot }) => dependency<PartName>()(slot.name))
        ),
        parser,
      });
};

// Each slot's choice, followed by the colours which most of its parts use.
export const characterFields = (
  look: LookJson,
  names: LookNames
): InitParserObject<CharacterSettings> => {
  const { name, look: chosen } = getClientConfig().character;
  const colours = coloursOf(look, chosen);
  const share = (slot: Slot, colour: ColourName) =>
    partsOwning(slot, colour).length / Object.keys(slot.parts).length;
  const homes = typedToEntries(colours).map(([colour, initial]) => ({
    colour,
    initial,
    home: look.slots.reduce((best, slot) =>
      share(slot, colour) > share(best, colour) ? slot : best
    ),
  }));

  return Object.fromEntries<InitParser<Parser<string | undefined>>>([
    tuple(
      "name",
      textParser({
        label: "Name",
        default: name,
        attrs: { maxlength: MAX_NAME_LENGTH, autocomplete: "off" },
      })
    ),
    ...look.slots.flatMap(slot => {
      const [first = slot.default, ...rest] = typedKeys(slot.parts);
      return [
        ...(hasChoice(slot)
          ? [
              tuple(
                slot.name,
                partParser(
                  names.slots[slot.name] ?? slot.name,
                  names.parts[slot.name] ?? {},
                  [first, ...rest],
                  chosen.parts[slot.name] ?? slot.default
                )
              ),
            ]
          : []),
        ...homes
          .filter(({ home }) => home === slot)
          .map(({ colour, initial }) =>
            tuple(
              colourField(colour),
              colourParser(
                look,
                colour,
                names.colours[colour] ?? colour,
                initial
              )
            )
          ),
      ];
    }),
  ]);
};

// Only what differs from the atlas's defaults is kept as chosen.
export const characterFrom = (
  look: LookJson,
  settings: CharacterSettings
): Character => {
  const parts = Object.fromEntries(
    look.slots.filter(hasChoice).flatMap(({ name }) => {
      const part = settings[name];
      return part != null ? [tuple(name, unsafePartName(part))] : [];
    })
  );
  const defaults = coloursOf(look, { parts, colours: {} });
  const spaced = (settings["name"] ?? "").trim().replace(/\s+/g, " ");

  return {
    // A name which can't be used gives way to the one in force.
    name: encPlayerName.guard(spaced)
      ? spaced
      : getClientConfig().character.name,
    look: {
      parts,
      colours: Object.fromEntries(
        typedToEntries(defaults).flatMap(([colour, fallback]) => {
          const value = settings[colourField(colour)];
          return value != null && `#${value}` !== fallback
            ? [tuple(colour, `#${value}`)]
            : [];
        })
      ),
    },
  };
};
