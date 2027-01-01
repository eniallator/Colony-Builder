import {
  unsafeRawPassword,
  unsafeRawToken,
  unsafeRoomCode,
} from "@little-foundry/shared";
import { raise } from "niall-utils/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { forgetRoom, rememberRoom } from "./hosted-room.ts";
import {
  closeRoom,
  getCurrentRoom,
  lockRoom,
  openRoom,
  type Hosting,
} from "./hosting.ts";
import { INVITE_PREFIX } from "./invite.ts";
import type { State } from "./state.ts";
import {
  hostRoom,
  type HostedRoom,
  type HostEvents,
} from "./transport/index.ts";
import { showRoom } from "./ui/index.ts";

vi.mock("./env.ts", () => ({ env: { dispatchUrl: "ws://dispatch" } }));
vi.mock("./hosted-room.ts", () => ({
  forgetRoom: vi.fn(),
  rememberRoom: vi.fn(),
}));
vi.mock("./identity.ts", () => ({ hostSecret: () => "secret" }));
vi.mock("./transport/index.ts", () => ({ hostRoom: vi.fn() }));
vi.mock("./ui/index.ts", () => ({ showRoom: vi.fn() }));

const code = unsafeRoomCode("CODE");
const fakeRoom = () => ({
  code,
  token: unsafeRawToken("token"),
  isLocked: false,
  close: vi.fn<HostedRoom["close"]>(),
  setLocked: vi.fn<HostedRoom["setLocked"]>(),
  setPassword: vi.fn<HostedRoom["setPassword"]>(),
  newInvite: vi.fn<HostedRoom["newInvite"]>(),
});

// What is shown of an open room.
const shownAs = (token: string, isLocked: boolean) => ({
  type: "open",
  code,
  link: expect.stringContaining(`${INVITE_PREFIX}${token}`) as string,
  isLocked,
});

// Only what hosting reads of the state is there.
const stateOf = (partial: Partial<State>) => partial as State;

const hostingState = () => {
  const hosting: Hosting = {
    worldId: "world",
    addGuest: vi.fn(),
    kick: vi.fn(),
    configure: vi.fn(),
    rooms: [],
    isOpening: false,
    isLocked: false,
  };
  return { hosting, state: stateOf({ hosting }) };
};

const events = (): HostEvents =>
  vi.mocked(hostRoom).mock.lastCall?.[2] ??
  raise(new Error("No room was asked for"));

let room = fakeRoom();

beforeEach(() => {
  vi.clearAllMocks();
  room = fakeRoom();
  vi.mocked(hostRoom).mockResolvedValue(room);
});

describe("openRoom", () => {
  it("makes a room for the game, and shows its code", async () => {
    const { state, hosting } = hostingState();
    const password = unsafeRawPassword("p");

    await openRoom(state, password);

    expect(hostRoom).toHaveBeenCalledExactlyOnceWith(
      "ws://dispatch",
      { password, secret: "secret" },
      expect.objectContaining({ addGuest: hosting.addGuest })
    );
    expect(hosting.rooms).toEqual([room]);
    expect(showRoom).toHaveBeenLastCalledWith(shownAs("token", false));
  });

  it("shows and remembers the new token of the current room", async () => {
    const { state } = hostingState();
    await openRoom(state, undefined);
    room.token = unsafeRawToken("new");

    events().invited(room);

    expect(showRoom).toHaveBeenLastCalledWith(shownAs("new", false));
    expect(rememberRoom).toHaveBeenLastCalledWith({
      worldId: "world",
      code,
      token: room.token,
    });
  });

  it("remembers the room, for a reload", async () => {
    const { state } = hostingState();

    await openRoom(state, undefined);

    expect(rememberRoom).toHaveBeenCalledExactlyOnceWith({
      worldId: "world",
      code,
      token: room.token,
    });
  });

  it("takes back a room, as locked as it was", async () => {
    const { state, hosting } = hostingState();
    const reclaim = { worldId: "world", code, token: room.token };
    room.isLocked = true;

    await openRoom(state, undefined, reclaim);

    expect(hostRoom).toHaveBeenCalledExactlyOnceWith(
      "ws://dispatch",
      { password: undefined, secret: "secret", reclaim },
      expect.anything()
    );
    expect(hosting.isLocked).toBe(true);
    expect(showRoom).toHaveBeenLastCalledWith(shownAs("token", true));
  });

  it("forgets a room it can't take back", async () => {
    const { state } = hostingState();
    vi.mocked(hostRoom).mockResolvedValue("refused");

    await openRoom(state, undefined, {
      worldId: "world",
      code,
      token: room.token,
    });

    expect(forgetRoom).toHaveBeenCalledOnce();
  });

  it("says nothing of the token of another room", async () => {
    const { state } = hostingState();
    await openRoom(state, undefined);
    vi.mocked(showRoom).mockClear();

    events().invited(fakeRoom());
    delete state.hosting;
    events().invited(room);

    expect(showRoom).not.toHaveBeenCalled();
  });

  it("does nothing for a game which can't be hosted", async () => {
    await openRoom(stateOf({}), undefined);

    expect(hostRoom).not.toHaveBeenCalled();
  });

  it("makes one room at a time", async () => {
    const { state } = hostingState();

    await Promise.all([openRoom(state, undefined), openRoom(state, undefined)]);

    expect(hostRoom).toHaveBeenCalledOnce();
  });

  it("says why a room can't be made", async () => {
    const { state, hosting } = hostingState();
    vi.mocked(hostRoom).mockResolvedValue("unreachable");

    await openRoom(state, undefined);

    expect(hosting.isOpening).toBe(false);
    expect(showRoom).toHaveBeenLastCalledWith({
      type: "failed",
      error: "unreachable",
    });
  });

  it("says when the room is lost", async () => {
    const { state } = hostingState();
    await openRoom(state, undefined);

    events().closed();

    expect(showRoom).toHaveBeenLastCalledWith({
      type: "failed",
      error: "roomLost",
    });
  });

  describe("once the game has been left", () => {
    const leftWhileOpening = async () => {
      const { state } = hostingState();
      const opening = openRoom(state, undefined);
      delete state.hosting;
      await opening;
    };

    it("closes a room made for it", async () => {
      await leftWhileOpening();

      expect(room.close).toHaveBeenCalledOnce();
      expect(showRoom).toHaveBeenCalledExactlyOnceWith({ type: "opening" });
    });

    it("says nothing of a room not made", async () => {
      vi.mocked(hostRoom).mockResolvedValue("failed");

      await leftWhileOpening();

      expect(showRoom).toHaveBeenCalledOnce();
    });

    it("says nothing of a room lost", async () => {
      const { state } = hostingState();
      await openRoom(state, undefined);
      delete state.hosting;
      vi.mocked(showRoom).mockClear();

      events().closed();

      expect(showRoom).not.toHaveBeenCalled();
    });
  });
});

describe("getCurrentRoom", () => {
  it("gives the last room made, if any", () => {
    const { hosting } = hostingState();
    expect(getCurrentRoom(hosting)).toBeUndefined();
    expect(getCurrentRoom(undefined)).toBeUndefined();

    hosting.rooms = [fakeRoom(), room];

    expect(getCurrentRoom(hosting)).toBe(room);
  });
});

describe("lockRoom", () => {
  it.each([true, false])("locks the room or not: %o", async isLocked => {
    const { state } = hostingState();
    await openRoom(state, undefined);

    lockRoom(state, isLocked);

    expect(room.setLocked).toHaveBeenCalledExactlyOnceWith(isLocked);
    expect(showRoom).toHaveBeenLastCalledWith(shownAs("token", isLocked));
  });

  it("does nothing without a room", () => {
    lockRoom(hostingState().state, true);
    lockRoom(stateOf({}), true);

    expect(showRoom).not.toHaveBeenCalled();
  });
});

describe("closeRoom", () => {
  it("closes every room, lost ones too", async () => {
    const { state, hosting } = hostingState();
    const lost = fakeRoom();
    hosting.rooms = [lost];
    await openRoom(state, undefined);

    closeRoom(state);

    expect(lost.close).toHaveBeenCalledOnce();
    expect(room.close).toHaveBeenCalledOnce();
    expect(hosting.rooms).toEqual([]);
    expect(forgetRoom).toHaveBeenCalledOnce();
    expect(showRoom).toHaveBeenLastCalledWith({ type: "closed" });
  });

  it("does nothing for a game which can't be hosted", () => {
    closeRoom(stateOf({}));

    expect(showRoom).not.toHaveBeenCalled();
  });
});
