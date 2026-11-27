import { settings, tempoOf, type MediaBeats } from "@difracta/core";

const {
  maxBend,
  chaseSeconds,
  lockedWithin,
  joinWithinSeconds,
  bendStep,
  minSpeed,
  maxSpeed,
} = settings.media.video.sync;

/** The rates a video element takes. */
const MIN_RATE = 0.0625;
const MAX_RATE = 16;

export const clampRate = (rate: number): number =>
  Math.min(MAX_RATE, Math.max(MIN_RATE, rate));

/** Speed as the nearest power of two, by ratio, within what sync allows. */
export function syncedSpeed(speed: number): number {
  const snapped = 2 ** Math.round(Math.log2(Math.max(speed, MIN_RATE)));
  return Math.min(maxSpeed, Math.max(minSpeed, snapped));
}

export interface SyncedClip {
  readonly rate: number;
  readonly secondsPerBeat: number;
  readonly firstBeat: number;
  readonly duration: number;
}

export function syncClip(
  { beats, firstBeat }: MediaBeats,
  duration: number,
  bpm: number,
  speed: number,
): SyncedClip | undefined {
  if (!(duration > 0)) return undefined;
  const multiplier = syncedSpeed(speed);
  return {
    rate: (bpm / tempoOf(beats, duration)) * multiplier,
    secondsPerBeat: (duration / beats) * multiplier,
    firstBeat,
    duration,
  };
}

function wrap(position: number, duration: number): number {
  const remainder = position % duration;
  return remainder < 0 ? remainder + duration : remainder;
}

/** Position on the full loop, where grid index zero lands on First Beat. */
export function alignedPosition(beat: number, clip: SyncedClip): number {
  return wrap(clip.firstBeat + beat * clip.secondsPerBeat, clip.duration);
}

function loopError(position: number, target: number, duration: number): number {
  const forward = wrap(target - position, duration);
  return forward > duration / 2 ? forward - duration : forward;
}

/** A slow seek can finish far enough from the live grid to need a fresh frame. */
export function retryJoin(
  position: number,
  target: number,
  clip: SyncedClip,
  seekSeconds: number,
): number | undefined {
  if (
    Math.abs(loopError(position, target, clip.duration)) <=
    Math.max(lockedWithin, joinWithinSeconds * clip.rate)
  )
    return undefined;
  return wrap(target + clip.rate * seekSeconds, clip.duration);
}

/** Bend toward the target by the shortest way around the loop, in either direction. */
export function chaseRate(
  position: number,
  target: number,
  clip: SyncedClip,
): number {
  const error = loopError(position, target, clip.duration);
  if (Math.abs(error) <= lockedWithin) return clampRate(clip.rate);
  const wanted = Math.abs(error) / (clip.rate * chaseSeconds);
  const steps = Math.max(1, Math.round(wanted / bendStep));
  const bend = Math.min(maxBend, steps * bendStep);
  return clampRate(clip.rate * (1 + Math.sign(error) * bend));
}
