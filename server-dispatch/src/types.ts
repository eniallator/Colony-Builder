import { unsafeTag, type Tagged } from "niall-utils/core";

// What is kept of a password, in place of it.
export type HashedPassword = Tagged<string, "HashedPassword">;

export const unsafeHashedPassword = unsafeTag<HashedPassword>();

// What is kept of a token, in place of it.
export type HashedToken = Tagged<string, "HashedToken">;

export const unsafeHashedToken = unsafeTag<HashedToken>();
