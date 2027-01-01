import { unsafeRawToken, unsafeRoomCode } from "@colony-builder/shared";
import { beforeEach, describe, expect, it } from "vitest";

import { forgetRoom, recallRoom, rememberRoom } from "./hosted-room.ts";

const room = {
  worldId: "world",
  code: unsafeRoomCode("ABCDEF"),
  token: unsafeRawToken("token"),
};

beforeEach(() => {
  sessionStorage.clear();
});

describe("recallRoom", () => {
  it("gives the room which was remembered", () => {
    rememberRoom(room);

    expect(recallRoom()).toEqual(room);
  });

  it("gives nothing once it is forgotten", () => {
    rememberRoom(room);
    forgetRoom();

    expect(recallRoom()).toBeUndefined();
  });

  it.each(["not json", "{}"])("gives nothing for %o", stored => {
    rememberRoom(room);
    for (const key of Object.keys(sessionStorage)) {
      sessionStorage.setItem(key, stored);
    }

    expect(recallRoom()).toBeUndefined();
  });
});
