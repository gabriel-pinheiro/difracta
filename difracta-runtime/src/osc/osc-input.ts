import { resolveAddress } from "@difracta/core";

import type { DocumentSession } from "../documents/document-session.ts";
import type { OscMessage } from "./osc-codec.ts";
import { targetOf } from "./osc-tree.ts";
import {
  colorFrom,
  controllerNumber,
  numberFrom,
  textFrom,
} from "./osc-values.ts";
import { applyTempoMessage } from "./tempo-osc.ts";

/** Routes an OSC message to the same Address commands Studio uses. */
export function applyOscMessage(
  session: DocumentSession | undefined,
  message: OscMessage,
  reject: (reason: string, detail: string) => void,
): void {
  const target = targetOf(message.address);
  if (target === undefined) {
    reject("unknown-address", message.address);
    return;
  }
  if (session === undefined) {
    reject("no-installation", message.address);
    return;
  }
  if (target.kind === "tempo") {
    applyTempoMessage(session, target.id, message, reject);
    return;
  }
  if (target.kind === "macro") {
    const result = session.execute(
      "address.trigger",
      { address: `macro/${target.id}/run` },
      "osc",
    );
    if (!result.ok) reject("refused", `${message.address}: ${result.error}`);
    for (const warning of result.ok ? (result.warnings ?? []) : [])
      reject("skipped", `${message.address}: ${warning}`);
    return;
  }
  if (target.kind === "repeat") {
    const value = numberFrom(message.args);
    if (value === undefined) {
      reject("bad-arguments", message.address);
      return;
    }
    const result = session.execute(
      "address.set",
      { address: `repeat/${target.id}/enabled`, value: value >= 0.5 },
      "osc",
    );
    if (!result.ok) reject("refused", `${message.address}: ${result.error}`);
    return;
  }
  const controller = session.document.controllers[target.id];
  if (controller === undefined || controller.kind === "group") {
    reject("unknown-address", message.address);
    return;
  }
  const address = `controller/${target.id}/value`;
  const value =
    controller.kind === "number"
      ? controllerNumber(
          message.args,
          resolveAddress(session.document, address)?.range,
        )
      : controller.kind === "text"
        ? textFrom(message.args)
        : colorFrom(message.args);
  if (value === undefined) {
    reject(
      "bad-arguments",
      `${message.address}: ${message.args.map((arg) => arg.type).join(",") || "none"}`,
    );
    return;
  }
  const result = session.execute("address.set", { address, value }, "osc");
  if (!result.ok) reject("refused", `${message.address}: ${result.error}`);
}

/** Rejected input is logged once per reason per window, with a count of what was suppressed. */
export class RejectionLog {
  readonly #entries = new Map<string, { at: number; suppressed: number }>();
  readonly #windowMs: number;

  constructor(windowMs: number) {
    this.#windowMs = windowMs;
  }

  note(reason: string, detail: string): string | undefined {
    const now = Date.now();
    const previous = this.#entries.get(reason);
    if (previous !== undefined && now - previous.at < this.#windowMs) {
      previous.suppressed += 1;
      return undefined;
    }
    const suffix =
      previous === undefined || previous.suppressed === 0
        ? ""
        : ` (+${String(previous.suppressed)} more)`;
    this.#entries.set(reason, { at: now, suppressed: 0 });
    return `${reason}: ${detail}${suffix}`;
  }
}
