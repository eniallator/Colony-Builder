import {
  advanceTime,
  defaultDataConfig,
  encClientMessage,
  encServerMessage,
  getDataConfig,
  regionIdToPos,
  regionPosToId,
  subTilePosToId,
  tiles,
  tileToId,
  unsafeEntityId,
  unsafeRegionPos,
  unsafeSubTilePos,
  type DataConfig,
  type EntityId,
  type RegionId,
  type ServerMessage,
  type Time,
  type WorldGenerator,
} from "@colony-builder/shared";
import { raise, type NonEmptyArray } from "niall-utils/core";
import { mapFilter, mapFind } from "niall-utils/functional";
import { Vector } from "vectyped/classes";
import { describe, expect, it, vi, type Mock } from "vitest";

import {
  createGame,
  type ConnectionSend,
  type Game,
  type PlayerSession,
} from "./game.ts";

interface Client {
  sent: Mock<ConnectionSend>;
  received: ServerMessage[];
  session: PlayerSession;
}

const DT = 1 / defaultDataConfig.time.tps;

/** A small loaded square, since streaming costs grow with its area. */
const config: DataConfig = {
  ...defaultDataConfig,
  world: { ...defaultDataConfig.world, loadedSideLength: 4 },
};

/** One flat tile and no structures. Most tests are not about the terrain, and the real generator is slow. */
const flatGenerator: WorldGenerator = () => ({
  tiles: Array.from(
    { length: defaultDataConfig.world.regionSideLength ** 2 },
    () => tileToId(tiles[0])
  ),
  structures: new Map(),
});

const createTestGame = () => createGame(flatGenerator, config);

const clocks = new WeakMap<Game, Time>();

/** Runs one tick of `DT` seconds, on a clock of its own for each game. */
const tick = (game: Game) => {
  const time = clocks.get(game) ?? { start: 0, lastFrame: 0, now: 0, delta: 0 };
  clocks.set(game, time);
  advanceTime(time, (time.now + DT) * 1000);
  game.tick(time);
};

const connect = (game: Game): Client => {
  const received: ServerMessage[] = [];
  // Decoded just once, as it arrives: decoding a load is slow, and some tests
  // look through the messages after every tick.
  const sent = vi.fn<ConnectionSend>(bytes => {
    received.push(
      encServerMessage.decode(bytes) ??
        raise(new Error("Could not decode a message"))
    );
  });
  return { sent, received, session: game.connect(sent) };
};

const requestDestination = (client: Client, position: [number, number]) => {
  client.session.receive(
    encClientMessage.encode({
      type: "move",
      position: Vector.create(...position),
    })
  );
};

const requestUnload = (client: Client, ids: NonEmptyArray<RegionId>) => {
  client.session.receive(encClientMessage.encode({ type: "unload", ids }));
};

const requestUnloadEntities = (
  client: Client,
  ids: NonEmptyArray<EntityId>
) => {
  client.session.receive(
    encClientMessage.encode({ type: "unloadEntities", ids })
  );
};

const playerIdOf = ({ received }: Client) =>
  mapFind(received, message => (message.type === "init" ? message.id : null)) ??
  raise(new Error("No init message was sent"));

const snapshots = ({ received }: Client) =>
  mapFilter(received, message =>
    message.type === "entities" ? message.snapshot : null
  );

const despawnedIds = ({ received }: Client) =>
  received.flatMap(message =>
    message.type === "entities" ? [...message.despawned] : []
  );

const terrainSnapshots = ({ received }: Client) =>
  mapFilter(received, message =>
    message.type === "load" ? message.snapshot : null
  );

const messageTypes = ({ received }: Client) =>
  received.map(message => message.type);

const latestEntities = (client: Client) =>
  snapshots(client).at(-1) ?? raise(new Error("No snapshot was sent"));

const ticksToTravel = (distance: number) =>
  Math.ceil(
    (distance * defaultDataConfig.time.tps) / defaultDataConfig.player.speed
  );

describe("connections", () => {
  it("tells a new player their id", () => {
    const client = connect(createTestGame());

    expect(client.received).toHaveLength(1);
    expect(client.received[0]).toMatchObject({
      type: "init",
      id: playerIdOf(client),
      config,
    });
  });

  it("tells a player who connects before the first tick the time as it is", () => {
    const before = Date.now() / 1000;

    const client = connect(createTestGame());

    const [init] = client.received;
    expect(init?.type === "init" && init.time.now).toBeGreaterThanOrEqual(
      before
    );
  });

  it("runs on the config it is given, and tells the player it", () => {
    const given: DataConfig = {
      ...defaultDataConfig,
      player: { speed: defaultDataConfig.player.speed + 1 },
    };

    const client = connect(createGame(flatGenerator, given));

    expect(getDataConfig()).toBe(given);
    expect(client.received[0]).toEqual(
      expect.objectContaining({ type: "init", config: given })
    );
  });

  it("tells a player who connects later how far the game has got", () => {
    const game = createTestGame();
    tick(game);
    tick(game);

    const [init] = connect(game).received;

    expect(init?.type === "init" && init.time.now).toBeCloseTo(2 * DT);
  });

  it("gives each player a different id", () => {
    const game = createTestGame();

    expect(playerIdOf(connect(game))).not.toBe(playerIdOf(connect(game)));
  });

  it("removes a player when they disconnect", () => {
    const game = createTestGame();
    const leaver = connect(game);
    const stayer = connect(game);
    const leaverId = playerIdOf(leaver);

    leaver.session.disconnect();
    tick(game);

    expect(latestEntities(stayer).has(leaverId)).toBe(false);
    expect(leaver.sent).toHaveBeenCalledOnce();
  });

  it("tells the other players the player has gone when they disconnect", () => {
    const game = createTestGame();
    const leaver = connect(game);
    const stayer = connect(game);
    tick(game);

    leaver.session.disconnect();
    tick(game);

    expect(despawnedIds(stayer)).toEqual([playerIdOf(leaver)]);
  });

  it("does not tell a player about the despawn of an entity it never had", () => {
    const game = createTestGame();
    const leaver = connect(game);
    const stayer = connect(game);

    leaver.session.disconnect();
    tick(game);

    expect(despawnedIds(stayer)).toEqual([]);
  });
});

describe("snapshots", () => {
  it("is not sent before the first tick", () => {
    const client = connect(createTestGame());

    expect(snapshots(client)).toHaveLength(0);
  });

  it("is sent to every connected player on the first tick", () => {
    const game = createTestGame();
    const [a, b] = [connect(game), connect(game)];

    tick(game);

    expect(snapshots(a)).toHaveLength(1);
    expect(snapshots(b)).toHaveLength(1);
  });

  it("is not sent again while nothing changes", () => {
    const game = createTestGame();
    const client = connect(game);

    for (let i = 0; i < 5; i++) tick(game);

    expect(snapshots(client)).toHaveLength(1);
  });

  it("is sent every tick an entity is changing", () => {
    const game = createTestGame();
    const client = connect(game);
    requestDestination(client, [100, 0]);

    for (let i = 0; i < 3; i++) tick(game);

    expect(snapshots(client)).toHaveLength(3);
  });

  it("only includes the entities that changed", () => {
    const game = createTestGame();
    const [mover, idle] = [connect(game), connect(game)];
    tick(game);

    requestDestination(mover, [100, 0]);
    tick(game);

    expect([...latestEntities(mover).keys()]).toEqual([playerIdOf(mover)]);
    expect(snapshots(idle)).toHaveLength(2);
    expect([...latestEntities(idle).keys()]).toEqual([playerIdOf(mover)]);
  });

  it("sends a change to every player who has the entity", () => {
    const game = createTestGame();
    const [mover, watcher] = [connect(game), connect(game)];
    tick(game);

    requestDestination(mover, [100, 0]);
    tick(game);

    const position = latestEntities(watcher).get(playerIdOf(mover))?.position;
    expect(position?.x()).toBeGreaterThan(0);
  });

  it("resends the entities the client says it unloaded", () => {
    const game = createTestGame();
    const [client, other] = [connect(game), connect(game)];
    tick(game);

    requestUnloadEntities(client, [playerIdOf(other)]);
    tick(game);

    expect([...latestEntities(client).keys()]).toEqual([playerIdOf(other)]);
  });

  it("ignores an unload for entities it never sent", () => {
    const game = createTestGame();
    const client = connect(game);
    tick(game);

    requestUnloadEntities(client, [unsafeEntityId(99_999)]);
    tick(game);

    expect(snapshots(client)).toHaveLength(1);
  });

  it("only resends to the player who unloaded", () => {
    const game = createTestGame();
    const [unloader, other] = [connect(game), connect(game)];
    tick(game);

    requestUnloadEntities(unloader, [playerIdOf(other)]);
    tick(game);

    expect(snapshots(unloader)).toHaveLength(2);
    expect(snapshots(other)).toHaveLength(1);
  });

  it("includes every player", () => {
    const game = createTestGame();
    const [a, b] = [connect(game), connect(game)];

    tick(game);

    const players = [...latestEntities(a)].filter(
      ([, { type }]) => type === "player"
    );
    expect(players.map(([id]) => id)).toEqual([playerIdOf(a), playerIdOf(b)]);
  });

  it("only includes the entities near each player", () => {
    const game = createTestGame();
    const [stayer, traveller] = [connect(game), connect(game)];
    requestDestination(traveller, [10_000, 0]);

    // Walk far enough to leave the loaded square of regions around the stayer.
    const outside =
      (config.world.loadedSideLength / 2 + 1) * config.world.regionSideLength;
    for (let i = 0; i < ticksToTravel(outside); i++) tick(game);
    const newcomer = connect(game);
    tick(game);

    const nearNewcomer = [...latestEntities(newcomer).keys()];
    expect(nearNewcomer).toContain(playerIdOf(stayer));
    expect(nearNewcomer).toContain(playerIdOf(newcomer));
    expect(nearNewcomer).not.toContain(playerIdOf(traveller));
    expect([...latestEntities(traveller).keys()]).toEqual([
      playerIdOf(traveller),
    ]);
  });
});

describe("terrain", () => {
  const half = config.world.loadedSideLength / 2;

  it("is not sent before the first tick", () => {
    const client = connect(createTestGame());

    expect(terrainSnapshots(client)).toHaveLength(0);
  });

  it("generates varied terrain with the real world generator by default", () => {
    const game = createGame();
    const client = connect(game);

    tick(game);

    const [first] = terrainSnapshots(client);
    const distinctTiles = new Set(
      [...(first?.values() ?? [])].flatMap(region => region.tiles)
    );
    expect(distinctTiles.size).toBeGreaterThan(1);
  });

  it("sends the regions around a new player on the first tick", () => {
    const game = createTestGame();
    const client = connect(game);

    tick(game);

    const [first] = terrainSnapshots(client);
    expect(first?.size).toBe(config.world.loadedSideLength ** 2);
    expect(first?.has(regionPosToId(unsafeRegionPos([-half, -half])))).toBe(
      true
    );
    expect(
      first?.has(regionPosToId(unsafeRegionPos([half - 1, half - 1])))
    ).toBe(true);
    expect(first?.has(regionPosToId(unsafeRegionPos([half, 0])))).toBe(false);
  });

  it("is sent after the init message and before the entities", () => {
    const game = createTestGame();
    const client = connect(game);

    tick(game);

    expect(messageTypes(client)).toEqual(["init", "load", "entities"]);
  });

  it("does not resend regions the player already has", () => {
    const game = createTestGame();
    const client = connect(game);

    tick(game);
    tick(game);

    expect(terrainSnapshots(client)).toHaveLength(1);
  });

  it("sends each player their own regions", () => {
    const game = createTestGame();
    const early = connect(game);
    tick(game);
    const late = connect(game);
    tick(game);

    expect(terrainSnapshots(early)).toHaveLength(1);
    expect(terrainSnapshots(late)).toHaveLength(1);
    expect(terrainSnapshots(late)[0]?.size).toBe(
      config.world.loadedSideLength ** 2
    );
  });

  it("sends only the newly in-range regions when the player crosses into a new region", () => {
    const game = createTestGame();
    const client = connect(game);
    requestDestination(client, [100, 0]);

    // Walk just far enough to step into region 1.
    for (
      let i = 0;
      i < ticksToTravel(defaultDataConfig.world.regionSideLength);
      i++
    )
      tick(game);

    const snapshotsSent = terrainSnapshots(client);
    expect(snapshotsSent).toHaveLength(2);
    expect(snapshotsSent[1]?.size).toBe(config.world.loadedSideLength);
    expect(
      [...(snapshotsSent[1]?.keys() ?? [])].every(
        id => regionIdToPos(id)[0] === half
      )
    ).toBe(true);
  });

  it("resends regions the client says it unloaded", () => {
    const game = createTestGame();
    const client = connect(game);
    tick(game);

    requestUnload(client, [
      regionPosToId(unsafeRegionPos([0, 0])),
      regionPosToId(unsafeRegionPos([1, 1])),
    ]);
    tick(game);

    const snapshotsSent = terrainSnapshots(client);
    expect(snapshotsSent).toHaveLength(2);
    expect([...(snapshotsSent[1]?.keys() ?? [])]).toEqual([
      regionPosToId(unsafeRegionPos([0, 0])),
      regionPosToId(unsafeRegionPos([1, 1])),
    ]);
  });

  it("ignores an unload for regions it never sent", () => {
    const game = createTestGame();
    const client = connect(game);
    tick(game);

    requestUnload(client, [regionPosToId(unsafeRegionPos([99, 99]))]);
    tick(game);

    expect(terrainSnapshots(client)).toHaveLength(1);
  });

  it("only resends to the player who unloaded", () => {
    const game = createTestGame();
    const [unloader, other] = [connect(game), connect(game)];
    tick(game);

    requestUnload(unloader, [regionPosToId(unsafeRegionPos([0, 0]))]);
    tick(game);

    expect(terrainSnapshots(unloader)).toHaveLength(2);
    expect(terrainSnapshots(other)).toHaveLength(1);
  });
});

describe("changed regions", () => {
  const origin = regionPosToId(unsafeRegionPos([0, 0]));
  const northWest = regionPosToId(unsafeRegionPos([-1, -1]));
  // Sub-tiles step in fractions of a tile, and this is a region's last step.
  const lastStep = defaultDataConfig.world.regionSideLength ** 2 - 1;
  // Players start at the world's origin, equally far from `corner` of the origin
  // region and `opposite` in the north west one, and from `east` and `south`.
  const corner = subTilePosToId(unsafeSubTilePos([1, 1]));
  const east = subTilePosToId(unsafeSubTilePos([1, 0]));
  const south = subTilePosToId(unsafeSubTilePos([0, 1]));
  const opposite = subTilePosToId(unsafeSubTilePos([lastStep, lastStep]));
  const treeSubs = [corner, east, south, opposite];

  /** Flat terrain with the same few trees in every region. */
  const treeGenerator: WorldGenerator = id => ({
    ...flatGenerator(id),
    structures: new Map(
      treeSubs.map(sub => [sub, { type: "tree", data: undefined }])
    ),
  });

  const createTreeGame = () => createGame(treeGenerator, config);

  /** Orders the client's player to gather a tree, which changes its region. */
  const requestGather = (
    client: Client,
    regionId = origin,
    subTileId = corner
  ) => {
    client.session.receive(
      encClientMessage.encode({
        type: "taskAction",
        id: playerIdOf(client),
        action: {
          type: "add",
          tasks: [
            {
              type: "gatherStructure",
              regionId,
              subTileId,
              endsAt: undefined,
            },
          ],
        },
      })
    );
  };

  // Time to walk to the tree and start the timer, plus the timer itself.
  const startTicks = 5;
  const gatherTicks =
    startTicks +
    Math.ceil(defaultDataConfig.tasks.duration * defaultDataConfig.time.tps) +
    2;

  const finishGathering = (game: Game) => {
    for (let i = 0; i < gatherTicks; i++) tick(game);
  };

  /** Every region sent after the first load, in the order they were sent. */
  const resent = (client: Client) =>
    terrainSnapshots(client)
      .slice(1)
      .flatMap(snapshot => [...snapshot.entries()]);

  /** Ticks until the client is next sent terrain, counting the ticks. */
  const ticksUntilLoad = (game: Game, client: Client) => {
    const loads = terrainSnapshots(client).length;
    for (let ticks = 1; ticks <= gatherTicks; ticks++) {
      tick(game);
      if (terrainSnapshots(client).length > loads) return ticks;
    }
    return raise(new Error("No terrain was sent"));
  };

  it("resends a region to a player who has it, without the gathered structure", () => {
    const game = createTreeGame();
    const client = connect(game);
    tick(game);

    requestGather(client);
    finishGathering(game);

    const sent = resent(client);
    expect(sent.map(([id]) => id)).toEqual([origin]);
    expect([...(sent[0]?.[1].structures.keys() ?? [])]).not.toContain(corner);
    expect(sent[0]?.[1].structures.size).toBe(treeSubs.length - 1);
  });

  it("resends the region on the same tick as the change", () => {
    const game = createTreeGame();
    const client = connect(game);
    tick(game);
    requestGather(client);

    ticksUntilLoad(game, client);

    // The task finishes as the structure goes.
    const player = latestEntities(client).get(playerIdOf(client));
    expect(player?.taskList?.tasks.size).toBe(0);
    expect(messageTypes(client).slice(-2)).toEqual(["load", "entities"]);
  });

  it("resends a region once when it changed several times in a tick", () => {
    const game = createTreeGame();
    const [first, second] = [connect(game), connect(game)];
    tick(game);

    requestGather(first, origin, east);
    requestGather(second, origin, south);
    finishGathering(game);

    expect(resent(first).map(([id]) => id)).toEqual([origin]);
    expect(resent(first)[0]?.[1].structures.size).toBe(treeSubs.length - 2);
  });

  it("resends each region that changed in a tick", () => {
    const game = createTreeGame();
    const [first, second] = [connect(game), connect(game)];
    tick(game);

    requestGather(first, origin, corner);
    requestGather(second, northWest, opposite);
    ticksUntilLoad(game, first);

    expect(new Set(resent(first).map(([id]) => id))).toEqual(
      new Set([origin, northWest])
    );
  });

  it("does not resend a changed region again on the next tick", () => {
    const game = createTreeGame();
    const client = connect(game);
    tick(game);
    requestGather(client);
    ticksUntilLoad(game, client);

    tick(game);
    tick(game);

    expect(resent(client)).toHaveLength(1);
  });

  it("resends the changed region to every player who has it", () => {
    const game = createTreeGame();
    const [gatherer, watcher] = [connect(game), connect(game)];
    tick(game);

    requestGather(gatherer);
    finishGathering(game);

    expect(resent(gatherer).map(([id]) => id)).toEqual([origin]);
    expect(resent(watcher).map(([id]) => id)).toEqual([origin]);
  });

  it("does not resend to a player who is too far away to have it", () => {
    const game = createTreeGame();
    const [stayer, traveller] = [connect(game), connect(game)];
    requestDestination(traveller, [100_000, 0]);
    const outside =
      (config.world.loadedSideLength / 2 + 1) * config.world.regionSideLength;
    for (let i = 0; i < ticksToTravel(outside); i++) tick(game);

    requestGather(stayer);
    finishGathering(game);

    // Further regions may be sent too, for trees which reach in from them.
    expect(resent(stayer).map(([id]) => id)).toContain(origin);
    expect(resent(traveller).map(([id]) => id)).not.toContain(origin);
  });

  it("sends a player who comes back the region as it is now", () => {
    const game = createTreeGame();
    const [stayer, traveller] = [connect(game), connect(game)];
    requestDestination(traveller, [100_000, 0]);
    const outside =
      (config.world.loadedSideLength / 2 + 1) * config.world.regionSideLength;
    for (let i = 0; i < ticksToTravel(outside); i++) tick(game);
    requestGather(stayer);
    finishGathering(game);

    requestDestination(traveller, [0, 0]);
    // Long enough to cover the extra distance walked while the stayer gathered.
    for (let i = 0; i < ticksToTravel(outside) + gatherTicks; i++) tick(game);

    const latestOrigin = terrainSnapshots(traveller)
      .map(snapshot => snapshot.get(origin))
      .findLast(region => region != null);
    expect(latestOrigin?.structures.has(corner)).toBe(false);
  });

  it("sends the end time of a gather task once the player starts it", () => {
    const game = createTreeGame();
    const client = connect(game);
    tick(game);

    requestGather(client);
    for (let i = 0; i < startTicks; i++) tick(game);

    const task = latestEntities(client)
      .get(playerIdOf(client))
      ?.taskList?.tasks.values()
      .next().value;
    const endsAt = task?.type === "gatherStructure" ? task.endsAt : undefined;
    expect(endsAt).toBeGreaterThan(defaultDataConfig.tasks.duration);
    expect(endsAt).toBeLessThanOrEqual(
      defaultDataConfig.tasks.duration + startTicks * DT
    );
  });

  it("does not resend the player while it is gathering", () => {
    const game = createTreeGame();
    const client = connect(game);
    tick(game);
    requestGather(client);
    for (let i = 0; i < startTicks; i++) tick(game);
    const sentBefore = snapshots(client).length;

    for (
      let i = 0;
      i <
      Math.floor(
        (defaultDataConfig.tasks.duration * defaultDataConfig.time.tps) / 2
      );
      i++
    )
      tick(game);

    expect(snapshots(client)).toHaveLength(sentBefore);
  });

  it("resends a region once when it was unloaded and changed in the same tick", () => {
    /** A game in which a player has just been ordered to gather. */
    const startGathering = () => {
      const game = createTreeGame();
      const client = connect(game);
      tick(game);
      requestGather(client);
      return { game, client };
    };
    // The game is deterministic, so a rehearsal finds the tick of the change.
    const rehearsal = startGathering();
    const changeTick = ticksUntilLoad(rehearsal.game, rehearsal.client);
    const { game, client } = startGathering();
    for (let i = 1; i < changeTick; i++) tick(game);

    requestUnload(client, [origin]);
    tick(game);

    const sent = resent(client);
    expect(sent.map(([id]) => id)).toEqual([origin]);
    expect(sent[0]?.[1].structures.has(corner)).toBe(false);
  });
});

describe("client messages", () => {
  const playerX = (client: Client) => {
    const player = latestEntities(client).get(playerIdOf(client));
    return player?.position.x() ?? raise(new Error("Player not in snapshot"));
  };

  it("moves the player towards the requested destination", () => {
    const game = createTestGame();
    const client = connect(game);

    requestDestination(client, [100, 0]);
    tick(game);

    expect(playerX(client)).toBeCloseTo(
      defaultDataConfig.player.speed / defaultDataConfig.time.tps
    );
  });

  it("ignores messages it cannot decode", () => {
    const game = createTestGame();
    const client = connect(game);

    client.session.receive(Uint8Array.of(9, 9, 9));
    tick(game);

    expect(playerX(client)).toBe(0);
  });

  it("only moves the player who sent the message", () => {
    const game = createTestGame();
    const [mover, idle] = [connect(game), connect(game)];

    requestDestination(mover, [100, 0]);
    tick(game);

    expect(playerX(mover)).toBeGreaterThan(0);
    expect(playerX(idle)).toBe(0);
  });
});
