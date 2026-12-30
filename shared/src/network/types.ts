import { unsafeTag, type Tagged } from "niall-utils/core";

import { encString, encTagged } from "../encoding/index.ts";

// What a room is asked for by.
export type RoomCode = Tagged<string, "RoomCode">;

export const unsafeRoomCode = unsafeTag<RoomCode>();

export const encRoomCode = encTagged<RoomCode>(encString());

// One connection to the dispatch server, for as long as it lasts.
export type ConnectionId = Tagged<string, "ConnectionId">;

export const unsafeConnectionId = unsafeTag<ConnectionId>();

export const encConnectionId = encTagged<ConnectionId>(encString());

// What only a host and the dispatch server know the host by.
export type HostSecret = Tagged<string, "HostSecret">;

export const unsafeHostSecret = unsafeTag<HostSecret>();

export const encHostSecret = encTagged<HostSecret>(encString());

// What a host is known by to those who join them.
export type PublicHostId = Tagged<string, "PublicHostId">;

export const unsafePublicHostId = unsafeTag<PublicHostId>();

export const encPublicHostId = encTagged<PublicHostId>(encString());

// A password as it was typed.
export type RawPassword = Tagged<string, "RawPassword">;

export const unsafeRawPassword = unsafeTag<RawPassword>();

export const encRawPassword = encTagged<RawPassword>(encString());

// A token as an invite carries it.
export type RawToken = Tagged<string, "RawToken">;

export const unsafeRawToken = unsafeTag<RawToken>();

export const encRawToken = encTagged<RawToken>(encString());
