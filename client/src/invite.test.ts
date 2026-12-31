import { beforeEach, describe, expect, it } from "vitest";

import { INVITE_PREFIX, takeInvite } from "./invite.ts";

beforeEach(() => {
  history.replaceState(null, "", "/play?a=1");
});

describe("takeInvite", () => {
  it("gives the token of an invite link, and takes it out of the address", () => {
    location.hash = `${INVITE_PREFIX}token`;

    expect(takeInvite()).toBe("token");
    expect(location.hash).toBe("");
    expect(`${location.pathname}${location.search}`).toBe("/play?a=1");
  });

  it.each(["", "#other"])("has nothing for %j", hash => {
    location.hash = hash;

    expect(takeInvite()).toBeUndefined();
    expect(location.hash).toBe(hash);
  });
});
