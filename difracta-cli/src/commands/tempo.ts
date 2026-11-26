import { settings } from "@difracta/core";
import type { CommandResult } from "@difracta/protocol";
import type { Command } from "commander";

import type { Cli } from "../cli.ts";
import { formatCommandResult } from "../result.ts";

export function registerTempo(program: Command, cli: Cli): void {
  program
    .command("tempo [bpm|tap|resync|compensation] [ms]")
    .description(
      "Read Tempo, set BPM, Tap a beat, Resync to beat 1, or set Delay Compensation in milliseconds.",
    )
    .action((action: string | undefined, ms: string | undefined) =>
      cli.withDocument(async (client, summary) => {
        if (action === undefined) {
          const { document, view } = await cli.replica(client, summary.id);
          const tempo = document.installation.tempo;
          const live = view.liveState.get().tempo;
          if (live === null) throw new Error("Tempo feedback is unavailable.");
          const period = 60_000 / live.bpm;
          const untilNext =
            live.nextBeatInMs - (performance.now() - view.tempoReceivedAt);
          const beatsSinceNext = Math.floor(-untilNext / period);
          const bar = settings.tempo.beatsPerBar;
          const index = live.nextCount - 1 + beatsSinceNext;
          const count = (((index % bar) + bar) % bar) + 1;
          cli.print(
            { ...tempo, count },
            () =>
              `${tempo.bpm.toFixed(1)} BPM · Delay Compensation ${String(tempo.compensationMs)} ms · Beat ${String(count)}`,
          );
          return;
        }

        if ((action === "compensation") !== (ms !== undefined))
          throw new Error(
            "Use tempo <bpm>, tempo tap, tempo resync, or tempo compensation <ms>.",
          );
        const [command, payload] =
          action === "tap" || action === "resync"
            ? (["address.trigger", { address: `tempo/${action}` }] as const)
            : action === "compensation"
              ? ([
                  "installation.tempo.compensation",
                  { ms: Number(ms) },
                ] as const)
              : ([
                  "address.set",
                  { address: "tempo/bpm", value: Number(action) },
                ] as const);
        const result = await client.command<CommandResult>(
          summary.id,
          command,
          payload,
        );
        cli.print(result, () => formatCommandResult(result, command));
      }),
    );
}
