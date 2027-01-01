// The room this tab is hosting, kept so that a reload can take it back.
import { encRawToken, encRoomCode } from "@colony-builder/shared";
import { isObjectOf, isString, type TypeFromGuard } from "deep-guards";
import { attempt } from "niall-utils/core";

const HOSTED_KEY = "hosted-room";

const isRememberedRoom = isObjectOf({
  worldId: isString,
  code: encRoomCode.guard,
  token: encRawToken.guard,
});
export type RememberedRoom = TypeFromGuard<typeof isRememberedRoom>;

// It is this tab's alone, and goes when the tab does.
export const rememberRoom = (room: RememberedRoom): void => {
  sessionStorage.setItem(HOSTED_KEY, JSON.stringify(room));
};

export const recallRoom = (): RememberedRoom | undefined => {
  const stored = sessionStorage.getItem(HOSTED_KEY) ?? "null";
  const room = attempt(() => JSON.parse(stored) as unknown);
  return isRememberedRoom(room) ? room : undefined;
};

export const forgetRoom = (): void => {
  sessionStorage.removeItem(HOSTED_KEY);
};
