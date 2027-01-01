// One connection: what it says is read and dealt with in turn.
import {
  isDispatchRequest,
  isMemberRequest,
  type DispatchError,
  type DispatchRequest,
  type MemberRequest,
} from "@little-foundry/shared";
import { attempt } from "niall-utils/core";

import {
  createRoom,
  joinRoom,
  reclaimRoom,
  type Connection,
  type Member,
  type RoomConnection,
  type Services,
} from "./room/index.ts";

export interface Session {
  receive: (text: string) => Promise<void>;
  close: () => Promise<void>;
}

export const createSession = (
  services: Services,
  connection: Connection
): Session => {
  const { broker } = services;
  const { id, send } = connection;
  // The place it has in a room, if it is in one.
  let member: Member | undefined;
  const fail = (error: DispatchError) => {
    send({ type: "error", error });
  };
  const room: RoomConnection = {
    ...connection,
    fail,
    enter: next => {
      member = next;
    },
  };

  const enterRoom = async (
    request: Exclude<DispatchRequest, MemberRequest>
  ) => {
    if (member != null) fail("alreadyInRoom");
    else if (request.type === "create") {
      await createRoom(services, room, request);
    } else if (request.type === "reclaim") {
      await reclaimRoom(services, room, request);
    } else await joinRoom(services, room, request);
  };

  const handle = async (text: string) => {
    const request = attempt<unknown>(() => JSON.parse(text));
    if (!isDispatchRequest(request)) fail("badMessage");
    else if (!isMemberRequest(request)) await enterRoom(request);
    else if (member == null) fail("badMessage");
    else await member.handle(request);
  };

  // Each thing is dealt with before the next is begun.
  const listening = broker.subscribe(id, send);
  let queue: Promise<unknown> = listening;
  const after = (task: () => Promise<void>): Promise<void> => {
    const done = queue.then(task).catch((error: unknown) => {
      console.error(error);
      fail("failed");
    });
    queue = done;
    return done;
  };

  return {
    receive: text => after(() => handle(text)),
    close: () =>
      after(async () => {
        const stop = await listening;
        await stop();
        await member?.leave();
      }),
  };
};
