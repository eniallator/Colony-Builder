# TURN server

Players connect to each other directly where they can. Where they can't, as is
common over a VPN, a TURN server relays between them.

## Setting it up

It needs Docker and [mise](https://mise.jdx.dev). From the root of the
repository:

```powershell
mise trust
mise install
Copy-Item mise.local.example.toml mise.local.toml
```

In `mise.local.toml`, set a long random secret, and the address at which players
reach this machine: its VPN address over a VPN, or its public address over the
internet.

## Running it

```powershell
mise run turn
```

Then start the game in another terminal, with `pnpm watch` or `pnpm start`. The
dispatch server takes its settings from the same file, and rooms opened after
this use the TURN server.

## Ports

Players need to reach port 3478 (UDP and TCP) and ports 49160 to 49200 (UDP), so
allow these through the firewall. A machine behind a home router also needs them
forwarded to it.

## Before putting it on the internet

Anyone who joins a room is given a credential for the relay, which they could
use to reach other addresses that this machine can, including ones on its own
network. Run it somewhere with nothing private beside it, or block those ranges
with coturn's `denied-peer-ip`.
