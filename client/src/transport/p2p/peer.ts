// One end of a connection between two pages, and how the other end is told of it.
import type { IceServer } from "@colony-builder/shared";
import {
  isDiscriminatedObjectOf,
  isInteger,
  isNullable,
  isObjectOf,
  isOptional,
  isString,
  isUnionOf,
} from "deep-guards";
import { attempt, raise } from "niall-utils/core";

// What the two ends say to each other, carried by the dispatch server.
const isPeerSignal = isUnionOf(
  isDiscriminatedObjectOf("offer", isObjectOf({ sdp: isString })),
  isDiscriminatedObjectOf("answer", isObjectOf({ sdp: isString })),
  isDiscriminatedObjectOf(
    "candidate",
    isObjectOf({
      candidate: isString,
      sdpMid: isOptional(isNullable(isString)),
      sdpMLineIndex: isOptional(isNullable(isInteger)),
      usernameFragment: isOptional(isNullable(isString)),
    })
  )
);

export interface Peer {
  connection: RTCPeerConnection;
  // Starts the two ends connecting.
  offer: () => Promise<void>;
  // Takes what the other end said.
  receive: (data: string) => Promise<void>;
}

export const createPeer = (
  iceServers: IceServer[],
  signal: (data: string) => void
): Peer => {
  const connection = new RTCPeerConnection({ iceServers });
  connection.addEventListener("icecandidate", ({ candidate }) => {
    if (candidate == null) return;
    signal(JSON.stringify({ type: "candidate", ...candidate.toJSON() }));
  });

  // Offers, or answers the offer which was last taken.
  const describe = async () => {
    await connection.setLocalDescription();
    const { type, sdp } =
      connection.localDescription ?? raise(new Error("Nothing was described"));
    signal(JSON.stringify({ type, sdp }));
  };

  const take = async (data: string) => {
    const said = attempt<unknown>(() => JSON.parse(data));
    if (!isPeerSignal(said)) return;

    if (said.type === "candidate") {
      const { type: _type, ...candidate } = said;
      await connection.addIceCandidate(candidate);
    } else {
      await connection.setRemoteDescription({
        type: said.type,
        sdp: said.sdp,
      });
      if (said.type === "offer") await describe();
    }
  };

  // Each thing is dealt with before the next, as the order matters.
  let queue = Promise.resolve();
  const after = (task: () => Promise<void>): Promise<void> => {
    queue = queue.then(task).catch((error: unknown) => {
      console.error(error);
    });
    return queue;
  };

  return {
    connection,
    offer: () => after(describe),
    receive: data => after(() => take(data)),
  };
};
