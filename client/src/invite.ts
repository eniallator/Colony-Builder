// The links which let someone straight into a room.
import { unsafeRawToken, type RawToken } from "@colony-builder/shared";

// What comes before a link's token. After the `#`, no server is sent it.
export const INVITE_PREFIX = "#join=";

// The token of the link the page was opened with, which leaves the address.
export const takeInvite = (): RawToken | undefined => {
  if (!location.hash.startsWith(INVITE_PREFIX)) return undefined;

  const token = unsafeRawToken(location.hash.slice(INVITE_PREFIX.length));
  history.replaceState(null, "", `${location.pathname}${location.search}`);
  return token;
};
