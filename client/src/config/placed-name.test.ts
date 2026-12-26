import { conduitTypes, type PlacedKind } from "@colony-builder/shared";
import { describe, expect, it } from "vitest";

import { defaultClientConfig } from "./defaults.ts";
import { setClientConfig } from "./holder.ts";
import { placedName } from "./placed-name.ts";

const { localisation } = defaultClientConfig;
const [conduit] = conduitTypes;

describe("placedName", () => {
  setClientConfig(defaultClientConfig);

  it("names an entity from the entity names", () => {
    expect(placedName({ domain: "entity", type: "robot" })).toBe(
      localisation.entities.robot
    );
  });

  it("names a structure from the structure names", () => {
    expect(placedName({ domain: "structure", type: conduit })).toBe(
      localisation.structures[conduit]
    );
  });

  it("names a pump from the structure names", () => {
    expect(placedName({ domain: "pump", type: "pump" })).toBe(
      localisation.structures.pump
    );
  });

  it.each(["input", "output"] as const)(
    "names an %s port from the item names",
    type => {
      const kind: PlacedKind = { domain: "port", type };

      expect(placedName(kind)).toBe(localisation.items[`${type}_port`]);
    }
  );

  it("throws on a kind it does not know", () => {
    // as-never-needed: it has to be outside `PlacedKind`, so no typed value fits.
    const unknownKind = { domain: "unknown" } as never;

    expect(() => placedName(unknownKind)).toThrow("Value not exhausted");
  });
});
