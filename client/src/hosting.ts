// Opening the game being played to others, and closing it again.
import type { RawPassword } from "@colony-builder/shared";

import { env } from "./env.ts";
import { hostSecret } from "./identity.ts";
import type { State } from "./state.ts";
import { hostRoom, type HostedRoom } from "./transport/index.ts";
import { showRoom } from "./ui/index.ts";

// What a game which can be hosted from here holds.
export interface Hosting {
  addGuest: (port: MessagePort) => void;
  // The last is the current one. A lost one still holds its guests.
  rooms: HostedRoom[];
  isOpening: boolean;
}

export const closeRoom = ({ hosting }: State): void => {
  if (hosting == null) return;

  for (const room of hosting.rooms) room.close();
  hosting.rooms = [];
  showRoom({ type: "closed" });
};

export const openRoom = async (
  state: State,
  password: RawPassword | undefined
): Promise<void> => {
  const { hosting } = state;
  if (hosting == null || hosting.isOpening) return;

  hosting.isOpening = true;
  showRoom({ type: "opening" });
  const room = await hostRoom(
    env.dispatchUrl,
    { password, secret: hostSecret() },
    {
      addGuest: hosting.addGuest,
      closed: () => {
        if (state.hosting === hosting) {
          showRoom({ type: "failed", error: "roomLost" });
        }
      },
    }
  );
  hosting.isOpening = false;

  if (state.hosting !== hosting) {
    // The game was left while the room was being made.
    if (typeof room !== "string") room.close();
  } else if (typeof room === "string") {
    showRoom({ type: "failed", error: room });
  } else {
    hosting.rooms.push(room);
    showRoom({ type: "open", code: room.code });
  }
};
