// The inputs which seriform has no parser for.
import {
  unsafePartName,
  unsafeRawPassword,
  unsafeRoomCode,
  type EntityId,
  type PartName,
  type PlayerInfo,
  type RawPassword,
  type RoomCode,
} from "@little-foundry/shared";
import { addListener, getElement, toAttrs, toElement } from "niall-utils/ui";
import {
  selectParser,
  valueParser,
  type InitParser,
  type Parser,
} from "seriform";

import type { SavedWorld } from "../worlds/index.ts";
import { paintPreview } from "./settings/preview.ts";

// A masked field, whose value is never kept.
export const passwordParser = (label: string) =>
  valueParser<RawPassword | undefined>(({ onChange, getValue }) => {
    const read = (el: HTMLElement): RawPassword | undefined =>
      el instanceof HTMLInputElement && el.value !== ""
        ? unsafeRawPassword(el.value)
        : undefined;

    return {
      html: id => {
        const input = toElement(
          `<input type="password" id="${id ?? ""}" autocomplete="off">`
        );
        addListener(input, "change", () => {
          onChange(read(input));
        });
        return input;
      },
      getValue: read,
      updateValue: el => {
        if (el instanceof HTMLInputElement) el.value = getValue() ?? "";
      },
      serialise: () => null,
    };
  }, label);

export interface WorldActions {
  play: (world: SavedWorld) => void;
  remove: (world: SavedWorld) => void;
  // The URL of its picture, if it has one.
  picture: (world: SavedWorld) => Promise<string | undefined>;
}

// One saved world, with what can be done with it.
export const worldRowParser = ({ play, remove, picture }: WorldActions) =>
  valueParser<SavedWorld>(({ getValue }) => ({
    html: () => {
      const row = toElement(`<div class="world" tabindex="0">
        <output class="name"></output>
        <button type="button" class="delete" data-tip="Delete" aria-label="Delete">
          <span class="px-icon"></span>
        </button>
        <span class="details"></span>
      </div>`);
      const { name, seed, lastPlayed } = getValue();
      getElement(".name", row).textContent = name;
      const details = getElement(".details", row);
      for (const [label, value] of [
        ["Seed", seed],
        ["Played", new Date(lastPlayed).toLocaleDateString()],
      ] as const) {
        const item = toElement(
          '<span class="meta"><span class="meta-label"></span> <span class="meta-value"></span></span>'
        );
        // Set as text, as a seed is whatever was typed.
        getElement(".meta-label", item).textContent = label;
        getElement(".meta-value", item).textContent = value;
        details.append(item);
      }

      void picture(getValue()).then(url => {
        if (url != null) row.style.setProperty("--thumbnail", `url("${url}")`);
      });

      const button = getElement(".delete", row);
      // Anywhere but delete.
      addListener(row, "click", ({ target }) => {
        if (target instanceof Node && !button.contains(target)) {
          play(getValue());
        }
      });
      // Only with the row itself in focus.
      addListener(row, "keydown", evt => {
        if (evt.target !== row || !["Enter", " "].includes(evt.key)) return;
        evt.preventDefault();
        play(getValue());
      });
      // Only on the second press.
      addListener(button, "click", () => {
        if (button.dataset["confirm"] != null) {
          remove(getValue());
          return;
        }
        button.dataset["confirm"] = "";
        button.dataset["tip"] = "Confirm delete";
        button.setAttribute("aria-label", "Confirm delete");
      });
      return row;
    },
    getValue,
    // A list draws its rows afresh instead.
    updateValue: () => undefined,
    serialise: () => null,
  }));

// Someone in the world, and whether they can be removed from it.
export type PlayerRow = PlayerInfo & { canKick: boolean };

// One player: how they look, their name and what can be done to them.
export const playerRowParser = (kick: (id: EntityId) => void) =>
  valueParser<PlayerRow>(({ getValue }) => ({
    html: () => {
      const row = toElement(`<div class="player">
        <canvas></canvas>
        <output class="name"></output>
        <button type="button" class="kick" data-tip="Kick" aria-label="Kick">
          <span class="px-icon"></span>
        </button>
      </div>`);
      const { id, character, canKick } = getValue();
      getElement(".name", row).textContent = character.name;
      paintPreview(
        getElement<HTMLCanvasElement>("canvas", row),
        character.look,
        ["down"]
      );

      const button = getElement(".kick", row);
      button.hidden = !canKick;
      addListener(button, "click", () => {
        kick(id);
      });
      return row;
    },
    getValue,
    // A list draws its rows afresh instead.
    updateValue: () => undefined,
    serialise: () => null,
  }));

// A choice of parts, each shown by its name.
export const partParser = (
  label: string,
  names: Partial<Record<PartName, string>>,
  options: readonly [PartName, ...PartName[]],
  initial: PartName
): InitParser<Required<Parser<PartName>>> => {
  const select = selectParser({ label, options, default: initial });
  return {
    ...select,
    methods: context => {
      const parser = select.methods(context);
      return {
        ...parser,
        html: (id, query, shortUrl) => {
          const element = parser.html(id, query, shortUrl);
          for (const option of element.querySelectorAll("option")) {
            option.textContent =
              names[unsafePartName(option.value)] ?? option.value;
          }
          return element;
        },
      };
    },
  };
};

// A field for a room's code, which is all capitals.
export const roomCodeParser = (label: string) =>
  valueParser<RoomCode>(({ onChange, getValue }) => {
    const read = (el: HTMLElement): RoomCode =>
      unsafeRoomCode(
        el instanceof HTMLInputElement ? el.value.trim().toUpperCase() : ""
      );

    return {
      html: id => {
        const attrs = toAttrs({
          id: id ?? "",
          autocomplete: "off",
          autocapitalize: "characters",
          required: "",
        });
        const input = toElement(`<input type="text" ${attrs}>`);
        addListener(input, "change", () => {
          onChange(read(input));
        });
        return input;
      },
      getValue: read,
      updateValue: el => {
        if (el instanceof HTMLInputElement) el.value = getValue();
      },
      serialise: () => null,
    };
  }, label);
