import type { DifractaClient, DocumentView } from "@difracta/client";
import { parseMediaReference, settings, type Document } from "@difracta/core";
import {
  MAX_TELEMETRY_ISSUES,
  RuntimeClockSchema,
  type DocumentSummary,
  type OutputTelemetry,
  type TempoLive,
} from "@difracta/protocol";
import type { MusicalTime } from "@difracta/render";

import { FrameCanvas } from "./frame-canvas.ts";
import { OutputClock } from "./output-clock.ts";
import { chooseOutput } from "./output-choice.ts";

const PACKS_PATH = ["live", "packs"];
const TEMPO_PATH = ["live", "tempo"];

interface OutputPageOptions {
  readonly client: DifractaClient;
  readonly canvas: HTMLCanvasElement;
  readonly overlay: HTMLDivElement;
  /** The `?output=` value: an Output id or name, or null to pick one. */
  readonly output: string | null;
  /** Where a Media reference's file, or its proxy of `proxy` rows, is fetched from, on the runtime this page talks to. */
  readonly mediaUrl: (reference: string, proxy?: number) => string;
  /** Where a Bundled Font's file is fetched from, by file name, on the same runtime. */
  readonly fontUrl: (file: string) => string;
}

/**
 * One Output: waits for the runtime's open Installation to contain the
 * Output its `?output=` id or name picks, subscribes to the document with
 * the Packs and Tempo live sections, attaches as an Output Session and
 * drives the frame. Without
 * an id it lists every Output of the Installation so a display can be paired
 * by clicking, and it lists them under the message too when the value names
 * no Output or several. Everything shown is built as DOM nodes and text,
 * never as HTML, since the query and the names come from outside. Telemetry goes out once a second while attached.
 * The compositor views Screen Shares through the client's `viewing`, and
 * asks the runtime, with `media.prepare`, for the proxy of a video at the
 * size a Layer plays it here when the Pack does not have it yet.
 */
export class OutputPage {
  readonly #options: OutputPageOptions;
  readonly #frame: FrameCanvas;
  #view: DocumentView | undefined;
  /** The Output being drawn; a name may resolve to another id later. */
  #outputId: string | undefined;
  #unsubscribeView: (() => void) | undefined;
  #telemetryTimer: number | undefined;
  readonly #clock = new OutputClock();
  #tempo: TempoLive | null = null;
  #clockTimer: number | undefined;
  #clockGeneration = 0;
  #clockProbing = false;

  constructor(options: OutputPageOptions) {
    this.#options = options;
    this.#frame = new FrameCanvas(
      options.canvas,
      {
        mediaUrl: options.mediaUrl,
        fontUrl: options.fontUrl,
        shares: options.client.viewing,
        prepare: (reference, height) => {
          const entry = parseMediaReference(reference);
          if (entry === undefined) return;
          // A bake refused or failed leaves the Layer on the file it plays.
          options.client
            .request("media.prepare", { ...entry, height })
            .catch(() => undefined);
        },
      },
      (now, tempo) => this.#musicalTime(now, tempo),
    );
    options.client.phase.subscribe(() => this.#refresh());
    options.client.document.subscribe(() => this.#refresh());
    this.#refresh();
  }

  #refresh(): void {
    const { client, output } = this.#options;
    if (client.phase.get() !== "connected") {
      this.#showOverlay([
        paragraph(
          client.phase.get() === "reconnecting"
            ? "Reconnecting to the runtime…"
            : "Connecting to the runtime…",
        ),
      ]);
      this.#pause();
      return;
    }
    const summary = client.document.get();
    if (summary === null) {
      this.#showOverlay([
        paragraph("No Installation is open on this runtime."),
      ]);
      this.#pause();
      this.#detach();
      return;
    }
    if (output === null) {
      this.#showOverlay(picker(summary));
      return;
    }
    const choice = chooseOutput(summary.outputs, output);
    if (choice.kind === "found") {
      this.#attach(summary, choice.id);
      return;
    }
    const problem =
      choice.kind === "unknown"
        ? paragraph(
            "No Output of “",
            summary.name,
            "” is called or identified “",
            code(output),
            "”.",
          )
        : paragraph(
            `${choice.matches.length} Outputs of “`,
            summary.name,
            "” are called “",
            code(output),
            "”; open one by its id.",
          );
    this.#showOverlay([problem, ...picker(summary)]);
    this.#pause();
    this.#detach();
  }

  #attach(summary: DocumentSummary, outputId: string): void {
    const { client } = this.#options;
    const moved = this.#outputId !== outputId;
    this.#outputId = outputId;
    if (this.#view?.documentId !== summary.id) {
      this.#detach();
      const view = client.openDocument(summary.id, {
        live: ["packs", "tempo"],
      });
      this.#view = view;
      const packs = (): void => {
        this.#frame.setPacks(view.valueAt(PACKS_PATH) ?? {});
      };
      const unsubscribeTempo = view.subscribePath(TEMPO_PATH, () => {
        this.#tempo = view.valueAt<TempoLive | null>(TEMPO_PATH) ?? null;
      });
      const unsubscribePacks = view.subscribePath(PACKS_PATH, packs);
      const unsubscribeRender = view.subscribePath([], () => this.#render());
      const unsubscribeEvents = view.subscribeEvents((address) => {
        const [entity, layerId, field, key] = address.split("/");
        if (entity === "layer" && field === "cue" && layerId && key)
          this.#frame.trigger(layerId, key);
      });
      this.#unsubscribeView = () => {
        unsubscribePacks();
        unsubscribeTempo();
        unsubscribeRender();
        unsubscribeEvents();
      };
      packs();
      this.#render();
    } else if (moved) this.#render();
    client.attach(outputId);
    this.#options.overlay.hidden = true;
    this.#frame.start();
    if (this.#clockTimer === undefined) {
      this.#clockTimer = window.setInterval(
        () => void this.#probeClock(),
        settings.live.clock.probeIntervalMs,
      );
      void this.#probeClock();
    }
    this.#telemetryTimer ??= window.setInterval(
      () => this.#report(),
      settings.live.telemetryIntervalMs,
    );
  }

  async #probeClock(): Promise<void> {
    if (this.#clockProbing) return;
    this.#clockProbing = true;
    const generation = this.#clockGeneration;
    const sent = performance.now();
    const result = await this.#options.client
      .request("tempo.clock", {})
      .catch(() => undefined);
    const received = performance.now();
    if (generation !== this.#clockGeneration) return;
    this.#clockProbing = false;
    const sample = RuntimeClockSchema.safeParse(result);
    if (sample.success)
      this.#clock.record(
        sent,
        received,
        sample.data.receivedAt,
        sample.data.sentAt,
      );
  }

  #musicalTime(
    now: number,
    tempo: Document["installation"]["tempo"],
  ): MusicalTime | undefined {
    const grid = this.#tempo;
    if (grid === null) return { bpm: tempo.bpm, beat: null };
    if (grid.nextBeatAtMs === undefined) return undefined;
    return {
      bpm: grid.bpm,
      beat: this.#clock.beatAt(now, grid, tempo.compensationMs),
    };
  }

  #render(): void {
    const document = this.#view?.get();
    const outputId = this.#outputId;
    if (document === undefined || outputId === undefined) return;
    this.#frame.update({ document, outputId });
  }

  #report(): void {
    const { layers, shaders, filters, videos, shares, issues, ...metrics } =
      this.#frame.metrics();
    const telemetry: OutputTelemetry = {
      ...metrics,
      workload: {
        canvasVisuals: {
          executedPerFrame: layers.renderedPerFrame,
          enabled: layers.running,
          relevant: layers.planned,
        },
        shaderVisuals: {
          executedPerFrame: shaders.renderedPerFrame,
          enabled: shaders.running,
          relevant: shaders.planned,
        },
        filters: {
          executedPerFrame: filters.executedPerFrame,
          enabled: filters.running,
          relevant: filters.planned,
        },
        videos,
        shares,
      },
      issues: issues.slice(0, MAX_TELEMETRY_ISSUES),
    };
    this.#options.client.report(telemetry);
  }

  /** Stops drawing and reporting; keeps the subscription for a quick resume. */
  #pause(): void {
    this.#frame.stop();
    this.#clockGeneration += 1;
    this.#clockProbing = false;
    this.#clock.reset();
    this.#tempo = null;
    window.clearInterval(this.#clockTimer);
    this.#clockTimer = undefined;
    if (this.#telemetryTimer !== undefined)
      window.clearInterval(this.#telemetryTimer);
    this.#telemetryTimer = undefined;
  }

  #detach(): void {
    this.#tempo = null;
    this.#options.client.attach(null);
    this.#unsubscribeView?.();
    this.#unsubscribeView = undefined;
    if (this.#view !== undefined)
      this.#options.client.closeDocument(this.#view.documentId);
    this.#view = undefined;
  }

  #showOverlay(content: readonly Node[]): void {
    const box = document.createElement("div");
    box.append(...content);
    this.#options.overlay.replaceChildren(box);
    this.#options.overlay.hidden = false;
  }
}

/** A paragraph of text and inline nodes; strings are only ever text. */
function paragraph(...parts: readonly (string | Node)[]): HTMLParagraphElement {
  const element = document.createElement("p");
  element.append(...parts);
  return element;
}

function code(text: string): HTMLElement {
  const element = document.createElement("code");
  element.textContent = text;
  return element;
}

/** Every Output of the Installation as a link that opens this page on it. */
function picker(summary: DocumentSummary): Node[] {
  if (summary.outputs.length === 0)
    return [paragraph("“", summary.name, "” has no Outputs yet.")];
  const list = document.createElement("ul");
  list.className = "picker";
  for (const output of summary.outputs) {
    const link = document.createElement("a");
    link.href = `?output=${encodeURIComponent(output.id)}`;
    link.textContent = output.name;
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  }
  return [paragraph("Pick the Output for this display"), list];
}
