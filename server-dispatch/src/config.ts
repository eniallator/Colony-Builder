// Everything about the server which is set by whoever runs it.
export interface TurnConfig {
  urls: string[];
  // Shared with the TURN server.
  secret: string;
  // How long a credential lasts, in seconds.
  ttlSec: number;
}

export interface DispatchConfig {
  port: number;
  // Whether a proxy in front says where each connection is from.
  trustProxy: boolean;
  maxMessageBytes: number;
  // How often a connection is checked to still be there, in milliseconds.
  heartbeatMs: number;
  // How long a room lasts without its host, in milliseconds.
  roomTtlMs: number;
  codeLength: number;
  // How many failed joins one address may make in each window.
  joinAttempts: number;
  joinWindowMs: number;
  stunUrls: string[];
  // Nothing is relayed without this.
  turn: TurnConfig | undefined;
}

export type Environment = Record<string, string | undefined>;

const listOf = (value: string | undefined): string[] =>
  (value ?? "")
    .split(",")
    .map(item => item.trim())
    .filter(item => item !== "");

const numberOr = (value: string | undefined, fallback: number): number =>
  Number(value ?? "") || fallback;

export const readConfig = (env: Environment): DispatchConfig => {
  const stunUrls = listOf(env["STUN_URLS"]);
  const turnUrls = listOf(env["TURN_URLS"]);
  const secret = env["TURN_SECRET"] ?? "";

  return {
    port: numberOr(env["DISPATCH_PORT"], 8090),
    trustProxy: env["TRUST_PROXY"] === "true",
    maxMessageBytes: 16 * 1024,
    heartbeatMs: 30_000,
    roomTtlMs: 60_000,
    codeLength: 6,
    joinAttempts: 10,
    joinWindowMs: 60_000,
    stunUrls:
      stunUrls.length > 0 ? stunUrls : ["stun:stun.cloudflare.com:3478"],
    turn:
      turnUrls.length > 0 && secret !== ""
        ? {
            urls: turnUrls,
            secret,
            ttlSec: numberOr(env["TURN_TTL_SEC"], 3600),
          }
        : undefined,
  };
};
