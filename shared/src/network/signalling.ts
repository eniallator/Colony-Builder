// What pages and the dispatch server say to each other, as JSON.
import {
  isAnyRecord,
  isArrayOf,
  isBoolean,
  isDiscriminatedObjectOf,
  isInteger,
  isObjectOf,
  isOneOf,
  isOptional,
  isString,
  isUnionOf,
  type TypeFromGuard,
} from "deep-guards";
import { tuple } from "niall-utils/core";

import {
  encConnectionId,
  encHostSecret,
  encPublicHostId,
  encRawPassword,
  encRawToken,
  encRoomCode,
} from "./types.ts";

// Where the dispatch server listens, unless told otherwise.
export const DEFAULT_DISPATCH_PORT = 8090;

// Raised when a host and a guest of differing builds couldn't play together.
export const PROTOCOL_VERSION = 1;

// A server which helps two pages connect.
export const isIceServer = isObjectOf({
  urls: isArrayOf(isString),
  username: isOptional(isString),
  credential: isOptional(isString),
});
export type IceServer = TypeFromGuard<typeof isIceServer>;

// What only a host may say of its room.
const roomRequests = tuple(
  isDiscriminatedObjectOf("lock", isObjectOf({ locked: isBoolean })),
  isDiscriminatedObjectOf(
    "setPassword",
    isObjectOf({ password: isOptional(encRawPassword.guard) })
  ),
  isDiscriminatedObjectOf("newInvite", isAnyRecord)
);
export const isRoomRequest = isUnionOf(...roomRequests);
export type RoomRequest = TypeFromGuard<typeof isRoomRequest>;

export const isDispatchRequest = isUnionOf(
  // Makes a room, with whoever asks as its host.
  isDiscriminatedObjectOf(
    "create",
    isObjectOf({
      version: isInteger,
      password: isOptional(encRawPassword.guard),
      secret: encHostSecret.guard,
    })
  ),
  isDiscriminatedObjectOf(
    "join",
    isObjectOf({
      version: isInteger,
      code: encRoomCode.guard,
      password: isOptional(encRawPassword.guard),
    })
  ),
  isDiscriminatedObjectOf(
    "joinInvite",
    isObjectOf({ version: isInteger, token: encRawToken.guard })
  ),
  ...roomRequests,
  // Connection details for the other end. Only a host says which guest.
  isDiscriminatedObjectOf(
    "signal",
    isObjectOf({ to: isOptional(encConnectionId.guard), data: isString })
  )
);
export type DispatchRequest = TypeFromGuard<typeof isDispatchRequest>;

export const isDispatchError = isOneOf(
  // There is no such room, or the password or token is wrong.
  "refused",
  // The host isn't letting anyone else in.
  "locked",
  "versionMismatch",
  "rateLimited",
  "alreadyInRoom",
  "badMessage",
  "failed"
);
export type DispatchError = TypeFromGuard<typeof isDispatchError>;

export const isDispatchReply = isUnionOf(
  isDiscriminatedObjectOf(
    "created",
    isObjectOf({ code: encRoomCode.guard, token: encRawToken.guard })
  ),
  // Said to a host who asked for a new token.
  isDiscriminatedObjectOf("invite", isObjectOf({ token: encRawToken.guard })),
  // Said to a guest who has been let in.
  isDiscriminatedObjectOf(
    "joined",
    isObjectOf({
      iceServers: isArrayOf(isIceServer),
      publicHostId: encPublicHostId.guard,
    })
  ),
  // Said to the host of each guest let in.
  isDiscriminatedObjectOf(
    "guest",
    isObjectOf({
      id: encConnectionId.guard,
      iceServers: isArrayOf(isIceServer),
    })
  ),
  isDiscriminatedObjectOf(
    "guestLeft",
    isObjectOf({ id: encConnectionId.guard })
  ),
  // Said to each guest once their host has gone.
  isDiscriminatedObjectOf("closed", isAnyRecord),
  // The sender is named only to a host.
  isDiscriminatedObjectOf(
    "signal",
    isObjectOf({ from: isOptional(encConnectionId.guard), data: isString })
  ),
  isDiscriminatedObjectOf("error", isObjectOf({ error: isDispatchError }))
);
export type DispatchReply = TypeFromGuard<typeof isDispatchReply>;
