import { unsafeEntityId } from "@colony-builder/shared";
import { testCharacter } from "@colony-builder/shared/testing";
import { getElement } from "niall-utils/ui";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupPlayers, showPlayers } from "./players.ts";
import { loadPage } from "#test/page";

vi.mock("../settings/preview.ts", () => ({ paintPreview: vi.fn() }));

const [self, other] = [unsafeEntityId(1), unsafeEntityId(2)];
const players = [
  { id: self, character: testCharacter },
  { id: other, character: { ...testCharacter, name: "Other" } },
];
const kick = vi.fn();

const rows = () => [...document.querySelectorAll<HTMLElement>(".player")];
const buttons = () =>
  rows().map(row => getElement<HTMLButtonElement>(".kick", row));

beforeEach(() => {
  kick.mockClear();
  loadPage();
  setupPlayers(kick);
});

describe("showPlayers", () => {
  it("lists everyone, letting a host remove all but themself", () => {
    showPlayers(players, self, true);

    expect(rows().map(row => getElement(".name", row).textContent)).toEqual(
      players.map(({ character }) => character.name)
    );
    expect(buttons().map(button => button.hidden)).toEqual([true, false]);

    buttons()[1]?.click();
    expect(kick).toHaveBeenCalledExactlyOnceWith(other);
  });

  it("gives nobody else a way to remove anyone", () => {
    showPlayers(players, self, false);

    expect(buttons().every(button => button.hidden)).toBe(true);
  });

  it("replaces who was listed", () => {
    showPlayers(players, self, false);

    showPlayers([], undefined, false);

    expect(rows()).toHaveLength(0);
  });

  it("fails before the list is set up", async () => {
    vi.resetModules();
    const fresh = await import("./players.ts");

    expect(() => {
      fresh.showPlayers([], undefined, false);
    }).toThrow("not set up");
  });
});
