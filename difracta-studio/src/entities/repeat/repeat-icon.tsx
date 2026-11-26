import type { DocumentView } from "@difracta/client";
import { REPEAT_DIVISIONS, type Repeat } from "@difracta/core";
import type { TempoLive } from "@difracta/protocol";
import { Repeat as RepeatGlyph } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import { useDocumentPath } from "@/lib/client";

import "./repeat-icon.css";

export function RepeatIcon({
  view,
  repeat,
}: {
  readonly view: DocumentView;
  readonly repeat: Repeat;
}) {
  const enabled = useDocumentPath<true>(view, [
    "operational",
    "repeats",
    repeat.id,
  ]);
  return enabled === true ? (
    <FlashingIcon view={view} repeat={repeat} />
  ) : (
    <RepeatGlyph className="size-3.5 shrink-0" aria-hidden />
  );
}

function FlashingIcon({
  view,
  repeat,
}: {
  readonly view: DocumentView;
  readonly repeat: Repeat;
}) {
  const tempo = useDocumentPath<TempoLive | null>(view, ["live", "tempo"]);
  const receivedAt = view.tempoReceivedAt;
  const beats = REPEAT_DIVISIONS[repeat.division].beats;
  const offbeat = repeat.offbeat;
  const icon = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = icon.current;
    if (element === null || tempo == null) return;
    const beatMs = 60_000 / tempo.bpm;
    const period = beats * beatMs;
    const position =
      tempo.nextBeatIndex * beatMs -
      tempo.nextBeatInMs +
      performance.now() -
      receivedAt -
      (offbeat ? period / 2 : 0);
    const elapsed = ((position % period) + period) % period;
    element.style.animationDuration = `${String(period)}ms`;
    element.style.animationDelay = `-${String(elapsed)}ms`;
    for (const animation of element.getAnimations()) animation.currentTime = 0;
  }, [tempo, receivedAt, beats, offbeat]);
  return (
    <span ref={icon} className="repeat-flash shrink-0 text-emerald-400">
      <RepeatGlyph className="size-3.5" aria-hidden />
    </span>
  );
}
