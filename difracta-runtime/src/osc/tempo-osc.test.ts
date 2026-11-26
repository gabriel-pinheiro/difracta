import { createBuiltInRegistry } from "@difracta/core";
import { once } from "node:events";
import { WebSocket } from "ws";
import { afterEach, expect, it, vi } from "vitest";

import { DocumentStore } from "../documents/document-store.ts";
import { InstallationTempo } from "../tempo/installation-tempo.ts";
import { decodePacket, encodeMessage, type OscArgument } from "./osc-codec.ts";
import { OscServer } from "./osc-server.ts";

afterEach(() => vi.useRealTimers());

it("serves Tempo leaves and streams BPM and musical feedback only to leaf listeners", async () => {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  const store = new DocumentStore({ registry: createBuiltInRegistry() });
  const tempo = new InstallationTempo(store);
  await store.create("Living", { blank: true });
  const session = store.currentSession();
  if (session === undefined) throw new Error("No Installation");
  const log: string[] = [];
  const port = 40_000 + Math.floor(Math.random() * 10_000);
  const server = new OscServer({
    store,
    tempo,
    port,
    host: "127.0.0.1",
    advertise: false,
    log: (line) => log.push(line),
  });
  await server.start();
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  try {
    await once(socket, "open");
    const tree = (await (
      await fetch(`http://127.0.0.1:${String(port)}/tempo`)
    ).json()) as unknown;
    expect(tree).toMatchObject({
      CONTENTS: {
        bpm: {
          TYPE: "f",
          ACCESS: 3,
          RANGE: [{ MIN: 20, MAX: 300 }],
          VALUE: [128],
        },
        tap: { TYPE: "I", ACCESS: 2 },
        resync: { TYPE: "I", ACCESS: 2 },
        beat: { TYPE: "T", ACCESS: 1, VALUE: [true] },
        count: {
          TYPE: "i",
          ACCESS: 1,
          RANGE: [{ MIN: 1, MAX: 4 }],
          VALUE: [1],
        },
      },
    });

    const send = (leaf: string, args: readonly OscArgument[] = []) =>
      socket.send(encodeMessage({ address: `/tempo/${leaf}`, args }));
    const subscribe = (command: "LISTEN" | "IGNORE", leaf: string) =>
      socket.send(JSON.stringify({ COMMAND: command, DATA: `/tempo/${leaf}` }));
    const packets: unknown[] = [];
    socket.on("message", (data: Buffer) => packets.push(decodePacket(data)));
    const waitForTempo = (
      leaf: string,
      matches: (arg: OscArgument | undefined) => boolean,
    ) =>
      new Promise<void>((resolve) => {
        const onMessage = (data: Buffer): void => {
          const packet = decodePacket(data);
          if (!("address" in packet) || packet.address !== `/tempo/${leaf}`)
            return;
          if (!matches(packet.args[0])) return;
          socket.off("message", onMessage);
          resolve();
        };
        socket.on("message", onMessage);
      });
    const setBpm = async (bpm: number): Promise<void> => {
      const observed = waitForTempo(
        "bpm",
        (arg) => arg?.type === "float32" && arg.value === bpm,
      );
      send("bpm", [{ type: "float32", value: bpm }]);
      await observed;
    };
    subscribe("LISTEN", "bpm");
    subscribe("LISTEN", "beat");
    subscribe("LISTEN", "count");
    await setBpm(120);
    session.execute("installation.tempo.compensation", { ms: 200 }, "studio");

    vi.advanceTimersByTime(75);
    vi.advanceTimersByTime(425);
    vi.advanceTimersByTime(75);
    const triggerActors: [string, string | undefined][] = [];
    session.onEvent(({ address, originSessionId }) =>
      triggerActors.push([address, originSessionId]),
    );
    send("beat", [{ type: "true" }]);
    send("count", [{ type: "int32", value: 4 }]);
    // Let the Tap reach the server before advancing the Resync arrival time.
    const tapObserved = new Promise<void>((resolve) => {
      const stop = session.onEvent(({ address }) => {
        if (address !== "tempo/tap") return;
        stop();
        resolve();
      });
    });
    send("tap");
    await tapObserved;
    vi.advanceTimersByTime(600);
    const resyncCount = waitForTempo(
      "count",
      (arg) => arg?.type === "int32" && arg.value === 1,
    );
    send("resync");
    await resyncCount;

    expect(triggerActors).toEqual([
      ["tempo/tap", "osc"],
      ["tempo/resync", "osc"],
    ]);
    expect(log).toContain("OSC read-only: /tempo/beat");
    expect(packets.slice(0, 5)).toEqual([
      { address: "/tempo/bpm", args: [{ type: "float32", value: 120 }] },
      { address: "/tempo/beat", args: [{ type: "false" }] },
      { address: "/tempo/count", args: [{ type: "int32", value: 2 }] },
      { address: "/tempo/beat", args: [{ type: "true" }] },
      { address: "/tempo/beat", args: [{ type: "false" }] },
    ]);
    expect(session.document.installation.tempo.bpm).toBe(120);

    subscribe("IGNORE", "beat");
    subscribe("IGNORE", "count");
    await setBpm(120.5);
    expect(packets.slice(-3)).toEqual([
      { address: "/tempo/count", args: [{ type: "int32", value: 1 }] },
      { address: "/tempo/beat", args: [{ type: "true" }] },
      { address: "/tempo/bpm", args: [{ type: "float32", value: 120.5 }] },
    ]);
    const previous = packets.length;
    vi.advanceTimersByTime(1_000);
    await setBpm(121);
    expect(packets.slice(previous)).toEqual([
      { address: "/tempo/bpm", args: [{ type: "float32", value: 121 }] },
    ]);
  } finally {
    socket.close();
    tempo.close();
    await server.close();
  }
});
