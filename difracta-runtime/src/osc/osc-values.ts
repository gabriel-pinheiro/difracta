import { settings, type Color } from "@difracta/core";

import type { OscArgument } from "./osc-codec.ts";

/** float32 noise (0.9 arrives as 0.89999997…) rounded away, so files and readouts stay tidy. */
const tidy = (value: number): number => Math.round(value * 1e6) / 1e6;

/** A finite number from one numeric or boolean argument. */
export function numberFrom(args: readonly OscArgument[]): number | undefined {
  const [arg] = args;
  if (arg === undefined || args.length !== 1) return undefined;
  if (arg.type === "true") return 1;
  if (arg.type === "false") return 0;
  if (
    arg.type !== "int32" &&
    arg.type !== "float32" &&
    arg.type !== "double" &&
    arg.type !== "int64"
  )
    return undefined;
  if (!Number.isFinite(arg.value)) return undefined;
  return arg.value;
}

/**
 * A fader sends any float; the Controller's Address accepts only its step
 * grid, so the value is snapped to the nearest step before it is written.
 */
export function controllerNumber(
  args: readonly OscArgument[],
  range: { min: number; step?: number } | undefined,
): number | undefined {
  const input = numberFrom(args);
  if (input === undefined) return undefined;
  const value = tidy(Math.min(1, Math.max(0, input)));
  if (range?.step === undefined) return value;
  return tidy(
    range.min + Math.round((value - range.min) / range.step) * range.step,
  );
}

/** A color from one RGBA argument, or three or four numbers in 0..1. */
export function colorFrom(args: readonly OscArgument[]): Color | undefined {
  const [first] = args;
  if (first?.type === "color" && args.length === 1)
    return [
      first.value[0] / 255,
      first.value[1] / 255,
      first.value[2] / 255,
      first.value[3] / 255,
    ];
  if (args.length !== 3 && args.length !== 4) return undefined;
  const channels: number[] = [];
  for (const arg of args) {
    if (
      (arg.type !== "float32" &&
        arg.type !== "double" &&
        arg.type !== "int32") ||
      !Number.isFinite(arg.value)
    )
      return undefined;
    channels.push(tidy(Math.min(1, Math.max(0, arg.value))));
  }
  const [r = 0, g = 0, b = 0, a = 1] = channels;
  return [r, g, b, a];
}

/**
 * Text from one string argument, cut at the most a Text Controller holds,
 * and one short of it when the cut would split a character in two.
 */
export function textFrom(args: readonly OscArgument[]): string | undefined {
  const [arg] = args;
  if (arg?.type !== "string" || args.length !== 1) return undefined;
  const text = arg.value.slice(0, settings.text.maxLength);
  const last = text.charCodeAt(text.length - 1);
  const split =
    arg.value.length > text.length && last >= 0xd800 && last <= 0xdbff;
  return split ? text.slice(0, -1) : text;
}
