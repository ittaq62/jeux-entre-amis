// Billard, le mode libre : la salle relaie à chacun où les autres se promènent (rien ne change à la partie).
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));

import { BillardRoom } from "./billardRoom.ts";
import { Bench, FakeState, fakeEnv, installWorkerGlobals, user, type FakeSocket } from "./roomHarness.ts";

installWorkerGlobals();

const open: { stopLoop?: () => void }[] = [];
afterEach(() => {
  for (const room of open.splice(0)) room.stopLoop?.();
  vi.useRealTimers();
});

interface View {
  status: string;
  you: { seatId: string | null };
}

async function table(start: boolean) {
  const state = new FakeState();
  const room = new BillardRoom(state as never, fakeEnv() as never);
  open.push(room as unknown as { stopLoop?: () => void });
  await state.ready;
  await room.init({ code: "ABCD", host: user("hote"), visibility: "private", quick: false });
  const bench = new Bench(room as never, state);
  const host = (await bench.arrive(user("hote"))).ws;
  const ana = (await bench.arrive(user("ana"))).ws;
  if (start) await bench.send(host, { t: "start" });
  return { bench, host, ana };
}

const walks = (ws: FakeSocket) => ws.inbox.filter((m) => m.t === "walk");

describe("billard, le mode libre", () => {
  it("un joueur se promène : les autres le voient, pas lui ; trop souvent, c'est ignoré ; « je me rassois » passe toujours", async () => {
    vi.useFakeTimers();
    let now = Date.now();
    vi.setSystemTime(now);
    const { bench, host, ana } = await table(true);
    expect(host.view<View>().status).toBe("playing");
    const me = host.view<View>().you.seatId;
    host.inbox = [];
    ana.inbox = [];
    await bench.send(host, { t: "walk", x: 1.234567, z: -2, yaw: 0.5 });
    expect(walks(ana)).toEqual([{ t: "walk", id: me, x: 1.235, z: -2, yaw: 0.5 }]);
    expect(walks(host)).toEqual([]);
    // Moins de 80 ms après : ignoré
    await bench.send(host, { t: "walk", x: 1, z: 1, yaw: 0 });
    expect(walks(ana)).toHaveLength(1);
    // Plus tard : relayé, et ramené dans la salle
    now += 100;
    vi.setSystemTime(now);
    await bench.send(host, { t: "walk", x: 99, z: -99, yaw: 1 });
    expect(walks(ana).at(-1)).toEqual({ t: "walk", id: me, x: 8, z: -8, yaw: 1 });
    // Retourner à sa place : toujours relayé
    await bench.send(host, { t: "walk", off: true });
    expect(walks(ana).at(-1)).toEqual({ t: "walk", id: me, off: true });
  });

  it("des nombres qui n'en sont pas, ou la partie pas commencée : rien n'est relayé", async () => {
    const { bench, host, ana } = await table(true);
    ana.inbox = [];
    await bench.send(host, { t: "walk", x: "1", z: 1, yaw: 0 });
    await bench.send(host, { t: "walk", x: 1, z: Number.NaN, yaw: 0 });
    await bench.send(host, { t: "walk", x: 1, z: 1 });
    expect(walks(ana)).toEqual([]);

    const lobby = await table(false);
    lobby.ana.inbox = [];
    await lobby.bench.send(lobby.host, { t: "walk", x: 1, z: 1, yaw: 0 });
    expect(walks(lobby.ana)).toEqual([]);
  });
});
