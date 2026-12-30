import { createHmac } from "node:crypto";
import type { ConnectionId, IceServer } from "@colony-builder/shared";

export interface TurnConfig {
  urls: string[];
  // Shared with the TURN server.
  secret: string;
  // How long a credential lasts, in seconds.
  ttlSec: number;
}

export interface IceServerProvider {
  // The servers for one connection to use.
  issue: (connectionId: ConnectionId) => Promise<IceServer[]>;
}

/**
 * Gives out the STUN servers, and a TURN credential which expires, signed with
 * the secret the TURN server shares.
 */
export const sharedSecretIce = (
  stunUrls: string[],
  turn: TurnConfig | undefined
): IceServerProvider => ({
  issue: connectionId => {
    const stun = { urls: stunUrls };
    if (turn == null) return Promise.resolve([stun]);

    const expiry = Math.floor(Date.now() / 1000) + turn.ttlSec;
    const username = `${expiry}:${connectionId}`;
    const credential = createHmac("sha1", turn.secret)
      .update(username)
      .digest("base64");

    return Promise.resolve([stun, { urls: turn.urls, username, credential }]);
  },
});
