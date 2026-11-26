import { createBuiltInRegistry } from "@difracta/core";
import { once } from "node:events";
import { expect, it } from "vitest";
import { WebSocket } from "ws";

import { DocumentStore } from "../documents/document-store.ts";
import { decodePacket, encodeMessage, type OscArgument } from "./osc-codec.ts";
import { OscServer } from "./osc-server.ts";

it("exposes Repeat switches, routes input and streams values and path notices", async () => {
  const store = new DocumentStore({ registry: createBuiltInRegistry() });
  await store.create("Stage", { blank: true });
  const session = store.currentSession();
  if (session === undefined) throw new Error("No Installation");
  const run = (command: string, payload: unknown) => {
    const result = session.execute(command, payload, "test");
    if (!result.ok) throw new Error(result.error);
  };
  run("macro.create", { id: "g", name: "Lights", kind: "group" });
  run("macro.create", { id: "m", name: "Blink", parentId: "g" });
  const port = 40_000 + Math.floor(Math.random() * 10_000);
  const server = new OscServer({
    store,
    port,
    host: "127.0.0.1",
    advertise: false,
    log: () => undefined,
  });
  await server.start();
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}`);
  const address = "/repeat/r";
  const expectNotice = async (command: string, action: () => void) => {
    const pending = once(socket, "message");
    action();
    const [data, binary] = (await pending) as [Buffer, boolean];
    expect(binary).toBe(false);
    expect(JSON.parse(data.toString())).toEqual({
      COMMAND: command,
      DATA: address,
    });
  };
  const state = async (): Promise<unknown> =>
    (await fetch(`http://127.0.0.1:${String(port)}${address}`)).json();
  try {
    await once(socket, "open");
    await expectNotice("PATH_ADDED", () =>
      run("repeat.create", { id: "r", macroId: "m", division: "1/8" }),
    );
    expect(await state()).toMatchObject({
      FULL_PATH: address,
      ACCESS: 3,
      TYPE: "F",
      VALUE: [false],
      DESCRIPTION: "Lights · Blink · Blink 1/8",
    });
    const actors: string[] = [];
    session.onDelta(({ originSessionId }) => {
      if (originSessionId !== undefined) actors.push(originSessionId);
    });
    socket.send(JSON.stringify({ COMMAND: "LISTEN", DATA: address }));
    const change = async (input: OscArgument, expected: boolean) => {
      const pending = once(socket, "message");
      socket.send(encodeMessage({ address, args: [input] }));
      const [data, binary] = (await pending) as [Buffer, boolean];
      expect(binary).toBe(true);
      expect(decodePacket(data)).toEqual({
        address,
        args: [{ type: expected ? "true" : "false" }],
      });
      expect(session.document.operational.repeats.r).toBe(
        expected ? true : undefined,
      );
      expect(await state()).toMatchObject({
        TYPE: expected ? "T" : "F",
        VALUE: [expected],
      });
    };
    await change({ type: "true" }, true);
    await change({ type: "float32", value: 0.49 }, false);
    await change({ type: "float32", value: 0.5 }, true);
    await change({ type: "false" }, false);
    expect(actors).toEqual(["osc", "osc", "osc", "osc"]);
    await expectNotice("PATH_CHANGED", () =>
      run("repeat.rename", { id: "r", name: "Pulse" }),
    );
    expect(await state()).toMatchObject({
      DESCRIPTION: "Lights · Blink · Pulse",
    });
    await expectNotice("PATH_REMOVED", () => run("repeat.remove", { id: "r" }));
  } finally {
    socket.close();
    await server.close();
  }
});
