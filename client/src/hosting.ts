// Opening the game being played to others, running the room, and closing it.
import type { EntityId, RawPassword } from "@little-foundry/shared";

import { env } from "./env.ts";
import {
  forgetRoom,
  rememberRoom,
  type RememberedRoom,
} from "./hosted-room.ts";
import { hostSecret } from "./identity.ts";
import { INVITE_PREFIX } from "./invite.ts";
import type { State } from "./state.ts";
import {
  hostRoom,
  type HostedRoom,
  type LocalTransport,
} from "./transport/index.ts";
import { showRoom } from "./ui/index.ts";

// What a game which can be hosted from here holds.
export interface Hosting {
  worldId: string;
  addGuest: (port: MessagePort) => void;
  kick: (id: EntityId) => void;
  configure: LocalTransport["configure"];
  // The last is the current one. A lost one still holds its guests.
  rooms: HostedRoom[];
  isOpening: boolean;
  // Whether the current room is letting nobody else in.
  isLocked: boolean;
}

// The room others can now join by, if one has been made.
export const getCurrentRoom = (
  hosting: Hosting | undefined
): HostedRoom | undefined => hosting?.rooms.at(-1);

// Shows an open room as it now is.
const showOpenRoom = ({ code, token }: HostedRoom, isLocked: boolean): void => {
  const page = `${location.origin}${location.pathname}`;
  const link = `${page}${INVITE_PREFIX}${token}`;
  showRoom({ type: "open", code, link, isLocked });
};

export const closeRoom = ({ hosting }: State): void => {
  if (hosting == null) return;

  for (const room of hosting.rooms) room.close();
  hosting.rooms = [];
  forgetRoom();
  showRoom({ type: "closed" });
};

// Opens a new room, or takes back the one given.
export const openRoom = async (
  state: State,
  password: RawPassword | undefined,
  reclaim?: RememberedRoom
): Promise<void> => {
  const { hosting } = state;
  if (hosting == null || hosting.isOpening) return;

  hosting.isOpening = true;
  showRoom({ type: "opening" });
  const room = await hostRoom(
    env.dispatchUrl,
    { password, secret: hostSecret(), reclaim },
    {
      addGuest: hosting.addGuest,
      closed: () => {
        if (state.hosting === hosting) {
          showRoom({ type: "failed", error: "roomLost" });
        }
      },
      invited: invitedTo => {
        if (
          state.hosting === hosting &&
          getCurrentRoom(hosting) === invitedTo
        ) {
          const { code, token } = invitedTo;
          rememberRoom({ worldId: hosting.worldId, code, token });
          showOpenRoom(invitedTo, hosting.isLocked);
        }
      },
    }
  );
  hosting.isOpening = false;

  if (state.hosting !== hosting) {
    // The game was left while the room was being made.
    if (typeof room !== "string") room.close();
  } else if (typeof room === "string") {
    // One which could not be taken back is not asked for again.
    if (reclaim != null) forgetRoom();
    showRoom({ type: "failed", error: room });
  } else {
    hosting.rooms.push(room);
    hosting.isLocked = room.isLocked;
    const { code, token } = room;
    rememberRoom({ worldId: hosting.worldId, code, token });
    showOpenRoom(room, room.isLocked);
  }
};

export const lockRoom = ({ hosting }: State, isLocked: boolean): void => {
  const room = getCurrentRoom(hosting);
  if (hosting == null || room == null) return;

  room.setLocked(isLocked);
  hosting.isLocked = isLocked;
  showOpenRoom(room, isLocked);
};
