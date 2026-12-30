// The inputs which seriform has no parser for.
import {
  unsafeRawPassword,
  unsafeRoomCode,
  type RawPassword,
  type RoomCode,
} from "@colony-builder/shared";
import { addListener, getElement, toAttrs, toElement } from "niall-utils/ui";
import { valueParser } from "seriform";

import type { SavedWorld } from "../worlds/index.ts";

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
  host: (world: SavedWorld) => void;
  rename: (world: SavedWorld, name: string) => void;
  remove: (world: SavedWorld) => void;
}

// One saved world, with what can be done with it.
export const worldRowParser = ({ play, host, rename, remove }: WorldActions) =>
  valueParser<SavedWorld>(({ getValue }) => ({
    html: () => {
      const row = toElement(`<div class="world">
        <input class="name" aria-label="World name" maxlength="40">
        <span class="details"></span>
        <button type="button" class="play">Play</button>
        <button type="button" class="host">Host</button>
        <button type="button" class="delete">Delete</button>
      </div>`);
      const { name, seed, lastPlayed } = getValue();
      const input = getElement<HTMLInputElement>(".name", row);
      input.value = name;
      getElement(".details", row).textContent =
        `Seed ${seed}, played ${new Date(lastPlayed).toLocaleDateString()}`;

      addListener(input, "change", () => {
        rename(getValue(), input.value.trim());
      });
      addListener(getElement(".play", row), "click", () => {
        play(getValue());
      });
      addListener(getElement(".host", row), "click", () => {
        host(getValue());
      });
      // Only on the second press.
      const button = getElement(".delete", row);
      addListener(button, "click", () => {
        if (button.dataset["confirm"] != null) {
          remove(getValue());
          return;
        }
        button.dataset["confirm"] = "";
        button.textContent = "Confirm";
      });
      return row;
    },
    getValue,
    // A list draws its rows afresh instead.
    updateValue: () => undefined,
    serialise: () => null,
  }));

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
