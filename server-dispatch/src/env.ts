// Everything about the server which is set by whoever runs it.
import { DEFAULT_DISPATCH_PORT } from "@colony-builder/shared";

const DEFAULT_STUN_URLS = ["stun:stun.cloudflare.com:3478"];

const listOf = (value: string | undefined): string[] =>
  value
    ?.split(",")
    .map(item => item.trim())
    .filter(item => item !== "") ?? [];

const numberOr = (value: string | undefined, fallback: number): number =>
  Number(value ?? "") || fallback;

const stunUrls = listOf(process.env["STUN_URLS"]);
const turnUrls = listOf(process.env["TURN_URLS"]);
const secret = process.env["TURN_SECRET"] ?? "";

export const env = {
  port: numberOr(process.env["DISPATCH_PORT"], DEFAULT_DISPATCH_PORT),
  // Whether a proxy in front says where each connection is from.
  trustProxy: process.env["TRUST_PROXY"] === "true",
  stunUrls: stunUrls.length > 0 ? stunUrls : DEFAULT_STUN_URLS,
  // Nothing is relayed without this.
  turn:
    turnUrls.length > 0 && secret !== ""
      ? {
          urls: turnUrls,
          secret,
          ttlSec: numberOr(process.env["TURN_TTL_SEC"], 3600),
        }
      : undefined,
} as const;
