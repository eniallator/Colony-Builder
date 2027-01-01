import {
  PROTOCOL_VERSION,
  type DispatchError,
  type DispatchReply,
  type DispatchRequest,
  type IceServer,
  type PublicHostId,
  type RawPassword,
  type RawToken,
  type RoomCode,
} from "@little-foundry/shared";
import { isOneOf } from "deep-guards";

import { getClientConfig } from "../../config/index.ts";
import type { ClientTransport, ConnectionStatus } from "../types.ts";
import { connectDispatch, type Dispatch } from "./dispatch.ts";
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

// The errors which trying again won't get past.
const isFinalErrorType = isOneOf(
  ...(["refused", "locked", "versionMismatch"] satisfies DispatchError[])
);

/**
 * Joins the game hosted in the room `key` lets into, giving why if it can't be
 * done. A connection which is then lost is made again, for as long as there is a
 * room to make it through.
 */
export const joinRoom = (
  url: string,
  key: RoomKey
): Promise<GuestTransport | JoinFailure> =>
  new Promise(resolve => {
    const version = PROTOCOL_VERSION;
    const joinRequest: DispatchRequest =
      "token" in key
        ? { type: "joinInvite", version, token: key.token }
        : { type: "join", version, ...key };
    const messageListeners: ((bytes: Uint8Array) => void)[] = [];
    const statusListeners: ((status: ConnectionStatus) => void)[] = [];

    let dispatch: Dispatch | undefined;
    let peer: Peer | undefined;
    let link: Link | undefined;
    let publicHostId: PublicHostId | undefined;
    let status: ConnectionStatus = "connecting";
    // Whether nothing more is to be tried.
    let isOver = false;
    // When the next try is made, and when trying is given up on.
    let nextTry: number | undefined;
    let deadline: number | undefined;

    const setStatus = (next: ConnectionStatus) => {
      if (next === status) return;
      status = next;
      for (const listener of statusListeners) listener(next);
    };

    // Lets go of the connection to the host, which is not then heard from.
    const drop = () => {
      const [oldLink, oldPeer] = [link, peer];
      link = undefined;
      peer = undefined;
      if (oldLink != null) oldLink.close();
      else oldPeer?.connection.close();
    };

    const stop = () => {
      isOver = true;
      clearTimeout(nextTry);
      clearTimeout(deadline);
      dispatch?.close();
      dispatch = undefined;
    };

    const giveUp = (failure: JoinFailure) => {
      stop();
      drop();
      if (status === "connecting") resolve(failure);
      else setStatus("closed");
    };

    // A connection to the host which is still up is left to carry on.
    const abandon = () => {
      stop();
      if (link?.isOpen() !== true) {
        drop();
        setStatus("closed");
      }
    };

    const later = (ms: number) => {
      clearTimeout(nextTry);
      nextTry = setTimeout(tryAgain, ms);
    };

    const recover = () => {
      const { reconnectDelayMs, reconnectForMs } = getClientConfig().network;
      setStatus("reconnecting");
      clearTimeout(deadline);
      deadline = setTimeout(abandon, reconnectForMs);
      later(reconnectDelayMs);
    };

    const lost = () => {
      if (status === "connecting") giveUp("unreachable");
      else if (isOver) setStatus("closed");
      else if (status === "open") recover();
      else later(getClientConfig().network.reconnectDelayMs);
    };

    const connectToHost = (iceServers: IceServer[]) => {
      drop();
      const madePeer = createPeer(iceServers, data => {
        dispatch?.send({ type: "signal", data });
      });
      const channel = madePeer.connection.createDataChannel("game", {
        ordered: true,
      });
      const made = channelLink(
        madePeer.connection,
        channel,
        getClientConfig().network.maxReceivedBytes
      );
      peer = madePeer;
      link = made;

      made.onMessage(bytes => {
        if (link !== made) return;
        for (const listener of messageListeners) listener(bytes);
      });
      made.onClose(() => {
        if (link !== made) return;
        link = undefined;
        peer = undefined;
        lost();
      });
      channel.addEventListener("open", () => {
        const hostId = publicHostId;
        if (link !== made || hostId == null) return;
        clearTimeout(nextTry);
        clearTimeout(deadline);
        if (status !== "connecting") {
          setStatus("open");
          return;
        }

        status = "open";
        resolve({
          publicHostId: hostId,
          send: bytes => {
            if (status === "open") link?.send(bytes);
          },
          onMessage: listener => {
            messageListeners.push(listener);
          },
          onStatusChange: listener => {
            listener(status);
            statusListeners.push(listener);
          },
          // The host is what saves, so there is nothing to wait for.
          close: () => {
            stop();
            drop();
            setStatus("closed");
            return Promise.resolve();
          },
          retry: () => {
            if (isOver || status !== "open") return;
            recover();
            drop();
          },
          abandon,
        });
      });
      void madePeer.offer();
    };

    const reply = (message: DispatchReply) => {
      const { reconnectDelayMs, reconnectAttemptMs } =
        getClientConfig().network;
      switch (message.type) {
        case "joined":
          publicHostId = message.publicHostId;
          connectToHost(message.iceServers);
          break;
        // The host is back, or is ready to be connected to again.
        case "reopened":
          if (status === "open") recover();
          later(reconnectAttemptMs);
          connectToHost(message.iceServers);
          break;
        case "signal":
          void peer?.receive(message.data);
          break;
        // The host is told of again once they are back.
        case "hostAway":
          if (status === "connecting") giveUp("hostAway");
          else if (status === "reconnecting") {
            clearTimeout(nextTry);
            drop();
          }
          break;
        case "error":
          if (status === "connecting" || isFinalErrorType(message.error)) {
            giveUp(message.error);
          } else {
            // Nothing was joined, so the next try starts afresh.
            dispatch?.close();
            dispatch = undefined;
            later(reconnectDelayMs);
          }
          break;
        case "closed":
          if (status === "connecting") giveUp("unreachable");
          else abandon();
          break;
        default:
          break;
      }
    };

    const ask = (request: DispatchRequest) => {
      const made: Dispatch = connectDispatch(url, request, {
        reply: message => {
          if (dispatch === made) reply(message);
        },
        closed: () => {
          if (dispatch !== made) return;
          dispatch = undefined;
          if (status === "connecting") giveUp("unreachable");
          else if (status === "reconnecting") {
            later(getClientConfig().network.reconnectDelayMs);
          }
        },
      });
      dispatch = made;
    };

    const tryAgain = () => {
      drop();
      later(getClientConfig().network.reconnectAttemptMs);
      // A server which still knows of us needn't be given the key again.
      if (dispatch == null) ask(joinRequest);
      else dispatch.send({ type: "rejoin" });
    };

    ask(joinRequest);
  });
