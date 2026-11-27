import { createBuiltInRegistry, emptyCatalog } from "@difracta/core";
import { PROTOCOL_VERSION } from "@difracta/protocol";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { WebSocket } from "ws";

import { DocumentStore } from "../documents/document-store.ts";
import { FakeSocket } from "../live/fake-socket.ts";
import { LiveServer } from "../live/live-server.ts";
import { InstallationTempo } from "./installation-tempo.ts";

afterEach(() => vi.useRealTimers());

it("publishes live Tempo at send time after writes, Tap, Resync and each bar", async () => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setImmediate", "performance"],
  });
  const store = new DocumentStore({ registry: createBuiltInRegistry() });
  const tempo = new InstallationTempo(store);
  const live = new LiveServer({
    store,
    catalog: emptyCatalog,
    runtimeName: "test",
    runtimeVersion: "0",
    documents: "free",
    log: () => undefined,
    tempo,
  });
  const created = await store.create("Living", { blank: true });
  const session = store.currentSession();
  if (!created.ok || session === undefined) throw new Error("No Installation");
  const socket = new FakeSocket();
  live.accept(socket as unknown as WebSocket, "127.0.0.1");
  socket.receive({
    type: "hello",
    protocolVersion: PROTOCOL_VERSION,
    client: { kind: "output" },
  });
  socket.receive({ type: "subscribe", documentId: session.id, live: true });
  expect(
    socket.sent.find((message) => message.type === "snapshot"),
  ).toMatchObject({
    live: {
      tempo: {
        bpm: 128,
        nextBeatInMs: 468.75,
        nextBeatAtMs: 468.75,
        nextCount: 2,
        nextBeatIndex: 1,
      },
    },
  });
  socket.receive({
    type: "request",
    requestId: "clock",
    name: "tempo.clock",
    payload: {},
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(socket.sent).toContainEqual({
    type: "reply",
    requestId: "clock",
    outcome: { ok: true, result: { receivedAt: 0, sentAt: 0 } },
  });
  const packsOnly = new FakeSocket();
  live.accept(packsOnly as unknown as WebSocket, "127.0.0.1");
  packsOnly.receive({
    type: "hello",
    protocolVersion: PROTOCOL_VERSION,
    client: { kind: "output" },
  });
  packsOnly.receive({
    type: "subscribe",
    documentId: session.id,
    live: ["packs"],
  });
  expect(
    packsOnly.sent.find((message) => message.type === "snapshot"),
  ).toMatchObject({
    live: { tempo: null },
  });
  const studio = new FakeSocket();
  live.accept(studio as unknown as WebSocket, "127.0.0.1");
  studio.receive({
    type: "hello",
    protocolVersion: PROTOCOL_VERSION,
    client: { kind: "studio" },
  });
  studio.receive({ type: "subscribe", documentId: session.id, live: true });
  const studioSnapshot = studio.sent.find(({ type }) => type === "snapshot");
  expect(studioSnapshot).toMatchObject({ live: { tempo: { bpm: 128 } } });
  expect(studioSnapshot).not.toHaveProperty("live.tempo.nextBeatAtMs");
  const samples = (client = socket) =>
    client.sent.flatMap((message) =>
      message.type === "live"
        ? message.patches.flatMap((patch) =>
            patch.op === "set" && patch.path[0] === "tempo"
              ? [patch.value]
              : [],
          )
        : [],
    );

  session.execute(
    "address.set",
    { address: "tempo/bpm", value: 120 },
    "studio",
  );
  vi.advanceTimersByTime(10);
  expect(samples()).toEqual([
    {
      bpm: 120,
      nextBeatInMs: 500,
      nextBeatAtMs: 500,
      nextCount: 2,
      nextBeatIndex: 1,
    },
  ]);
  expect(samples(studio)).toEqual([
    { bpm: 120, nextBeatInMs: 500, nextCount: 2, nextBeatIndex: 1 },
  ]);
  vi.advanceTimersByTime(1_989);
  expect(samples()).toHaveLength(1);
  expect(tempo.feedback()).toEqual({ beat: false, count: 4 });
  vi.advanceTimersByTime(1);
  expect(tempo.feedback()).toEqual({ beat: true, count: 1 });
  vi.advanceTimersByTime(1);
  expect(samples().at(-1)).toEqual({
    bpm: 120,
    nextBeatInMs: 499,
    nextCount: 2,
    nextBeatIndex: 5,
    nextBeatAtMs: 2_500,
  });

  vi.advanceTimersByTime(749);
  session.execute("address.trigger", { address: "tempo/tap" }, "studio");
  vi.advanceTimersByTime(1);
  expect(samples().at(-1)).toEqual({
    bpm: 120,
    nextBeatInMs: 500,
    nextCount: 4,
    nextBeatIndex: 7,
    nextBeatAtMs: 3_250,
  });
  vi.advanceTimersByTime(599);
  const revision = session.revision;
  session.execute("address.trigger", { address: "tempo/resync" }, "studio");
  expect(session.revision).toBe(revision);
  expect(session.document.installation.tempo.bpm).toBe(120);
  expect(tempo.feedback()).toEqual({ beat: true, count: 1 });
  vi.advanceTimersByTime(1);
  expect(samples().at(-1)).toEqual({
    bpm: 120,
    nextBeatInMs: 500,
    nextCount: 2,
    nextBeatIndex: 1,
    nextBeatAtMs: 3_850,
  });
  expect(samples()).toHaveLength(4);
  expect(samples(packsOnly)).toEqual([]);
  expect(session.dirty).toBe(true);
  live.close();
  tempo.close();
});

it("saves performance BPM, marks dirty without undo, and resets phase on open", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const directory = await mkdtemp(path.join(tmpdir(), "difracta-tempo-"));
  const store = new DocumentStore({ registry: createBuiltInRegistry() });
  const tempo = new InstallationTempo(store);
  try {
    await store.create("Show", { blank: true });
    const session = store.currentSession();
    if (session === undefined) throw new Error("No Installation");
    session.execute("address.set", { address: "tempo/bpm", value: 120 }, "osc");
    expect(session.dirty).toBe(true);
    expect(session.execute("history.undo", {}, "osc").ok).toBe(false);
    expect(
      session.execute("installation.tempo.compensation", { ms: 125 }, "studio")
        .ok,
    ).toBe(true);
    expect(session.dirty).toBe(true);
    expect(tempo.nextEventTime(1)).toBe(375);
    vi.advanceTimersByTime(500);
    expect(tempo.feedback()).toEqual({ count: 2, beat: true });

    const file = path.join(directory, "show.difracta");
    expect((await store.save(session.id, file)).ok).toBe(true);
    await store.close(session.id);
    expect(tempo.live()).toBeNull();
    await store.open(file);
    expect(tempo.feedback()).toEqual({ count: 1, beat: true });
    expect(tempo.live()).toEqual({
      bpm: 120,
      nextBeatInMs: 500,
      nextCount: 2,
      nextBeatIndex: 1,
      nextBeatAtMs: 1_000,
    });
    expect(store.currentSession()?.document.installation.tempo).toEqual({
      bpm: 120,
      compensationMs: 125,
    });
  } finally {
    tempo.close();
    await rm(directory, { recursive: true, force: true });
  }
});
