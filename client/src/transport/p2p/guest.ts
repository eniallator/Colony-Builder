import {
  PROTOCOL_VERSION,
  type DispatchError,
  type DispatchReply,
  type IceServer,
  type PublicHostId,
  type RawPassword,
  type RawToken,
  type RoomCode,
} from "@colony-builder/shared";

import { getClientConfig } from "../../config/index.ts";
import type { ClientTransport } from "../types.ts";
import { connectDispatch } from "./dispatch.ts";
import { channelLink, type Link } from "./link.ts";
import { createPeer, type Peer } from "./peer.ts";

// What lets someone into a room.
export type RoomKey =
  { code: RoomCode; password?: RawPassword } | { token: RawToken };

export type JoinFailure = DispatchError | "unreachable";

export interface GuestTransport extends ClientTransport {
  // Who is hosting the game joined.
  publicHostId: PublicHostId;
}

/**
 * Joins the game hosted in the room `key` lets into, giving why if it can't be
 * done.
 */
export const joinRoom = (
  url: string,
  key: RoomKey
): Promise<GuestTransport | JoinFailure> =>
  new Promise(resolve => {
    let peer: Peer | undefined;
    let link: Link | undefined;
    let isSettled = false;

    const giveUp = (failure: JoinFailure) => {
      if (isSettled) return;
      isSettled = true;
      link?.close();
      dispatch.close();
      resolve(failure);
    };

    const connectToHost = (
      iceServers: IceServer[],
      publicHostId: PublicHostId
    ) => {
      peer = createPeer(iceServers, data => {
        dispatch.send({ type: "signal", data });
      });
      const channel = peer.connection.createDataChannel("game", {
        ordered: true,
      });
      const made = channelLink(
        peer.connection,
        channel,
        getClientConfig().network.maxReceivedBytes
      );
      link = made;
      made.onClose(() => {
        giveUp("unreachable");
      });
      channel.addEventListener("open", () => {
        isSettled = true;
        resolve({
          publicHostId,
          send: made.send,
          onMessage: made.onMessage,
          onStatusChange: listener => {
            listener(made.isOpen() ? "open" : "closed");
            made.onClose(() => {
              listener("closed");
            });
          },
          // The host is what saves, so there is nothing to wait for.
          close: () => {
            made.close();
            dispatch.close();
            return Promise.resolve();
          },
        });
      });
      void peer.offer();
    };

    const reply = (message: DispatchReply) => {
      switch (message.type) {
        case "joined":
          connectToHost(message.iceServers, message.publicHostId);
          break;
        case "signal":
          void peer?.receive(message.data);
          break;
        case "error":
          giveUp(message.error);
          break;
        // The host has gone before the two could connect.
        case "closed":
          giveUp("unreachable");
          break;
        default:
          break;
      }
    };

    const version = PROTOCOL_VERSION;
    const dispatch = connectDispatch(
      url,
      "token" in key
        ? { type: "joinInvite", version, token: key.token }
        : { type: "join", version, ...key },
      {
        reply,
        closed: () => {
          giveUp("unreachable");
        },
      }
    );
  });
