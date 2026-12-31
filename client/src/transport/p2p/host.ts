import {
  encServerMessage,
  MAX_MESSAGE_BYTES,
  PROTOCOL_VERSION,
  type ConnectionId,
  type DispatchReply,
  type HostSecret,
  type IceServer,
  type RawPassword,
  type RawToken,
  type RoomCode,
} from "@colony-builder/shared";

import { bridgeGuest } from "./bridge.ts";
import { connectDispatch } from "./dispatch.ts";
import type { JoinFailure } from "./guest.ts";
import { channelLink, type Link } from "./link.ts";
import { createPeer, type Peer } from "./peer.ts";

export interface HostedRoom {
  code: RoomCode;
  // What an invite link lets someone in with.
  token: RawToken;
  // Ends the room, and everyone's connection to it.
  close: () => void;
  setLocked: (locked: boolean) => void;
  setPassword: (password: RawPassword | undefined) => void;
  // Replaces the token, which is told of once the server has it.
  newInvite: () => void;
}

export interface RoomOptions {
  password: RawPassword | undefined;
  // Which host this is, whatever room they are in.
  secret: HostSecret;
}

export interface HostEvents {
  // Connects a player to the game over the port.
  addGuest: (port: MessagePort) => void;
  // The room has been lost, though those already connected stay.
  closed: () => void;
  // The room has a new token.
  invited: (room: HostedRoom) => void;
}

interface Guest {
  peer: Peer;
  // Made once the two ends have connected.
  link?: Link;
}

// Makes a room for others to join this tab's game through.
export const hostRoom = (
  url: string,
  { password, secret }: RoomOptions,
  { addGuest, closed, invited }: HostEvents
): Promise<HostedRoom | JoinFailure> =>
  new Promise(resolve => {
    const guests = new Map<ConnectionId, Guest>();
    // There once the server has made the room.
    let hosted: HostedRoom | undefined;

    const end = () => {
      hosted = undefined;
      dispatch.close();
      for (const { peer, link } of guests.values()) {
        if (link != null) {
          link.send(
            encServerMessage.encode({
              type: "error",
              error: { type: "hostLeft" },
            })
          );
          link.close();
        } else {
          peer.connection.close();
        }
      }
      guests.clear();
    };

    const welcome = (id: ConnectionId, iceServers: IceServer[]) => {
      const peer = createPeer(iceServers, data => {
        dispatch.send({ type: "signal", to: id, data });
      });
      const guest: Guest = { peer };
      guests.set(id, guest);

      peer.connection.addEventListener("datachannel", ({ channel }) => {
        const link = channelLink(peer.connection, channel, MAX_MESSAGE_BYTES);
        guest.link = link;
        link.onClose(() => {
          guests.delete(id);
        });
        const { port1, port2 } = new MessageChannel();
        bridgeGuest(link, port1);
        addGuest(port2);
      });
    };

    // Those already connected no longer need the dispatch server.
    const abandon = (id: ConnectionId) => {
      const guest = guests.get(id);
      if (guest == null || guest.link != null) return;

      guest.peer.connection.close();
      guests.delete(id);
    };

    const reply = (message: DispatchReply) => {
      switch (message.type) {
        case "created":
          hosted = {
            code: message.code,
            token: message.token,
            close: end,
            setLocked: locked => {
              dispatch.send({ type: "lock", locked });
            },
            setPassword: changed => {
              dispatch.send({ type: "setPassword", password: changed });
            },
            newInvite: () => {
              dispatch.send({ type: "newInvite" });
            },
          };
          resolve(hosted);
          break;
        case "invite":
          if (hosted == null) return;
          hosted.token = message.token;
          invited(hosted);
          break;
        case "error":
          // Once hosting, an error is only about one thing which was sent.
          if (hosted != null) return;
          dispatch.close();
          resolve(message.error);
          break;
        case "guest":
          welcome(message.id, message.iceServers);
          break;
        case "signal":
          if (message.from == null) return;
          void guests.get(message.from)?.peer.receive(message.data);
          break;
        case "guestLeft":
          abandon(message.id);
          break;
        default:
          break;
      }
    };

    const dispatch = connectDispatch(
      url,
      { type: "create", version: PROTOCOL_VERSION, password, secret },
      {
        reply,
        closed: () => {
          if (hosted != null) closed();
          else resolve("unreachable");
        },
      }
    );
  });
