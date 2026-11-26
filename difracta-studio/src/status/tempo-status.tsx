import type { DocumentView } from "@difracta/client";
import { settings, TEMPO_BPM_PATH } from "@difracta/core";
import type { TempoLive } from "@difracta/protocol";
import { useLayoutEffect, useRef } from "react";

import { useCommand, useDocumentPath } from "@/lib/client";

import "./tempo-status.css";

export function TempoStatus({ view }: { readonly view: DocumentView }) {
  const bpm = useDocumentPath<number>(view, TEMPO_BPM_PATH);
  const command = useCommand(view);
  if (bpm === undefined) return null;
  return (
    <button
      type="button"
      className="flex items-center gap-1.5 tabular-nums hover:text-foreground"
      title="Tap Tempo"
      aria-label={`Tap Tempo (${bpm.toFixed(1)} BPM)`}
      onClick={() => void command("address.trigger", { address: "tempo/tap" })}
    >
      {bpm.toFixed(1)}
      <BeatDot view={view} />
    </button>
  );
}

function BeatDot({ view }: { readonly view: DocumentView }) {
  const tempo = useDocumentPath<TempoLive | null>(view, ["live", "tempo"]);
  const receivedAt = view.tempoReceivedAt;
  const dot = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = dot.current;
    if (element === null || tempo == null) return;
    const beatMs = 60_000 / tempo.bpm;
    const barMs = settings.tempo.beatsPerBar * beatMs;
    const position =
      (tempo.nextCount - 1) * beatMs -
      tempo.nextBeatInMs +
      (performance.now() - receivedAt);
    const elapsed = ((position % barMs) + barMs) % barMs;
    element.style.animationDuration = `${String(barMs)}ms`;
    element.style.animationDelay = `-${String(elapsed)}ms`;
    // Re-anchor even when consecutive samples produce the same CSS delay.
    for (const animation of element.getAnimations()) animation.currentTime = 0;
  }, [tempo, receivedAt]);

  return (
    <span
      ref={dot}
      className="tempo-beat size-1.5 rounded-full bg-emerald-400"
      aria-hidden
    />
  );
}
