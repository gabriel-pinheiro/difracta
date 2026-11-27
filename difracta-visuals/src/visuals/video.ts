import { RESOLUTION_AUTO, RESOLUTION_OPTIONS } from "@difracta/core";
import {
  defineShaderVisual,
  type MediaHandle,
  type MediaVideo,
} from "@difracta/render/sdk";

import { MEDIA_FIT_FRAGMENT, MEDIA_FIT_PARAMETERS } from "./media-fit.ts";
import {
  alignedPosition,
  chaseRate,
  clampRate,
  retryJoin,
  syncClip,
} from "./video-sync.ts";

type Transport = "stopped" | "paused" | "playing";
type Start = "new" | "restart" | "replay" | "show" | "resume" | "seek";

export const video = defineShaderVisual({
  id: "video",
  name: "Video",
  description:
    "A video from a Pack over the Target, with Play, Pause and Stop Cues, looping, speed, a tint and a tempo to follow.",
  recommended: true,
  notes:
    "Plays one video entry of a Pack on the Target, named by its Media reference `<pack>/<entry>`, which the Library picks for the Video Parameter, muted, with the same Fit choices as Image: Cover, the default, keeps its shape and crops, Contain keeps its shape and leaves the rest clear, Stretch maps it corner to corner. Autoplay starts it the moment the Layer is planned (a Scene played, the Layer enabled); off, it waits stopped on its first frame for the Play Cue. Play from stopped starts the clip, Pause holds its frame and Play resumes it, and Stop returns it to the first frame. Hide on Stop clears the Layer until Play. Loop off stops the same way at the end. Speed is the playback rate, 1/16 to 16 times, live. On Outputs, Sync to Tempo follows the Installation's BPM when the entry has Beats. Set Beats and First Beat in the Pack entry's Inspector or with `difracta media beats`. Speed then snaps to ×¼, ×½, ×1, ×2 or ×4. A loop joins the Installation's full quarter-note grid when it starts or comes back from opacity zero. Its First Beat lands at grid index zero, which Resync resets. Delay Compensation looks ahead when positive and behind when negative. The Layer waits for a decoded frame at its starting position, then steers playback by up to 10% in either direction as the grid or Speed changes. Play on a running synced loop keeps it playing, and Play after Pause holds its place as it resumes and chases the grid. With Loop off, Play starts from the beginning at the BPM-matched rate and an already playing clip restarts. With Sync off, or when the entry has no Beats, playback uses ordinary Speed and Play restarts a running clip. Studio Preview uses ordinary Speed. A white-on-black clip in Additive blend mode needs no keying: black adds nothing and the Tint paints the rest; link Tint to a Color Controller for the palette. Resolution says which file plays. A video has its original and proxies, smaller copies the runtime bakes the first time a size is played; Auto, the default, takes on each Output the size the Target has there, so a clip on a wall a third of a 1080p frame plays 720 or 1080 rows and the same Layer on a 4K Output plays 4K, and an original heavier than a decoder keeps up with (a 4K camera file at 100 Mbit/s) is replaced by a proxy of its own size. Several Layers on one entry play the largest any of them asks. While a size bakes the Layer plays the nearest one there is, smaller first, and restarts once when its file arrives; the Pack reads Preparing meanwhile, and `difracta media prepare <pack>/<entry> <height>` bakes one ahead of a show. Pick a size by hand to go under Auto on a soft background that does not need its pixels, and Original only when the file itself must reach the Output, since four heavy 4K originals at once stall a laptop's decoder and each holds several hundred megabytes. Studio's Preview always plays the smallest proxy. Each Output plays its own copy of the file, so two Outputs may drift by a frame or two, and every Layer playing the clip decodes it separately. Costs a decode and one texture upload per video frame while playing, nothing while paused, stopped or faded out (a Layer at opacity zero pauses it). A stopped Layer holds no video player: Play takes the one the Output keeps ready for each entry in use, or opens its own when another Layer took that clip's player. Keep Warm makes the Layer hold its own player while stopped, to avoid opening it again on Play, at the price of one more video player held, so leave it off except on the few hits that re-trigger fast on a clip other Layers play too. Hardware decoding goes to a limited number of players playing at the same moment (16 on Chromium on Linux) and the ones past it decode on the CPU, which the Output card shows as a warning, so keep the Layers playing at once under that. Stack Filters over it for treatment and Blink or Strobe in Additive above it for hits. An entry whose Pack is missing on this runtime, or whose file is gone, leaves the Layer blank until it is back.",
  parameters: {
    media: {
      kind: "media",
      accepts: "video",
      default: "",
      label: "Video",
      description:
        "The Pack entry to play, as `<pack>/<entry>`; none leaves the Layer blank.",
      resolution: "videoResolution",
    },
    videoResolution: {
      kind: "choice",
      label: "Resolution",
      default: RESOLUTION_AUTO,
      options: RESOLUTION_OPTIONS,
      description:
        "Which of the video's files to play: Auto takes the size the Target has on each Output, a size plays the proxy baked at it (or the original when it is no larger and light enough), Original always the file itself.",
    },
    ...MEDIA_FIT_PARAMETERS,
    autoplay: {
      kind: "boolean",
      label: "Autoplay",
      default: true,
      description: "Start playing as soon as the Layer is planned.",
    },
    loop: {
      kind: "boolean",
      label: "Loop",
      default: true,
      description: "Start over at the end instead of stopping.",
    },
    speed: {
      kind: "number",
      label: "Speed",
      default: 1,
      min: 0.0625,
      max: 16,
      step: 0.0625,
      unit: "×",
      description: "The playback rate; 1 is the clip's own.",
    },
    sync: {
      kind: "boolean",
      label: "Sync to Tempo",
      default: false,
      description:
        "Follow the Installation's Tempo on Outputs; needs an entry with Beats. Loops follow the grid and Speed snaps to powers of two.",
    },
    keepWarm: {
      kind: "boolean",
      label: "Keep Warm",
      default: false,
      description:
        "Hold a video player while stopped so Play can reuse it; costs one more video decoder held. Off, a stopped Layer holds none and Play takes the one kept ready for the entry.",
    },
    hideOnStop: {
      kind: "boolean",
      label: "Hide on Stop",
      default: true,
      description:
        "Show nothing while stopped; off, the first frame stays on the Surface.",
    },
  },
  cues: [
    { key: "play", label: "Play" },
    { key: "pause", label: "Pause" },
    { key: "stop", label: "Stop" },
  ],
  fragment: MEDIA_FIT_FRAGMENT,
  create({ media }) {
    let id: string | undefined;
    let playback: MediaVideo | undefined;
    // The entry's shared handle, its first frame: a new one means its file changed.
    let loaded: MediaHandle | undefined;
    let transport: Transport = "stopped";
    let keepWarm = false;
    let seen = -1;
    let lastHandle: MediaHandle | undefined;
    let lastTransport: Transport | undefined;
    let start: Start | undefined;
    let seekSeconds = 0;

    const close = (): void => {
      playback?.dispose();
      playback = undefined;
      start = undefined;
    };
    const play = (): void => {
      if (playback === undefined && id !== undefined && id !== "") {
        playback = media.video(id);
        if (playback === undefined) return;
        start = "new";
      } else if (playback === undefined) return;
      else if (transport === "paused")
        start = start === "seek" ? "seek" : "resume";
      else if (transport === "stopped" || start === "show") start = "restart";
      else start ??= "replay";
      transport = "playing";
    };
    const pause = (): void => {
      if (playback === undefined || transport !== "playing") return;
      playback.pause();
      if (start !== "seek") start = undefined;
      transport = "paused";
    };
    const stop = (): void => {
      if (playback !== undefined) {
        playback.pause();
        if (keepWarm) playback.rewind();
        else close();
      }
      start = undefined;
      transport = "stopped";
    };
    const retarget = (next: string, autoplay: boolean): void => {
      close();
      id = next;
      loaded = next === "" ? undefined : media.get(next);
      transport = "stopped";
      seen = -1;
      if (autoplay) play();
    };
    return {
      cue(key) {
        if (key === "play") play();
        else if (key === "pause") pause();
        else if (key === "stop") stop();
      },
      hidden() {
        if (transport !== "playing") return;
        playback?.pause();
        if (start === "replay") start = "restart";
        else if (start !== "new" && start !== "restart") start = "show";
      },
      update({ params, changed, musicalTime, dt }) {
        keepWarm = params.keepWarm;
        if (params.media !== id) retarget(params.media, params.autoplay);
        else if (id !== "" && media.get(id) !== loaded)
          retarget(id, params.autoplay || transport === "playing");
        if (transport === "stopped") {
          if (keepWarm && id !== undefined && id !== "")
            playback ??= media.video(id);
          else close();
        }
        const beats =
          params.sync && id !== undefined ? media.beats(id) : undefined;
        const followsTempo = beats !== undefined && musicalTime !== undefined;
        const followsGrid = followsTempo && params.loop;
        const synced =
          followsTempo && playback !== undefined
            ? syncClip(beats, playback.duration, musicalTime.bpm, params.speed)
            : undefined;
        const beat = musicalTime?.beat;
        const target =
          followsGrid && synced !== undefined && beat != null
            ? alignedPosition(beat, synced)
            : undefined;
        if (transport === "playing" && start === undefined && playback?.ended)
          stop();
        if (playback !== undefined) {
          playback.setLoop(params.loop);
          const rate =
            synced === undefined
              ? params.speed
              : transport === "playing" && target !== undefined
                ? chaseRate(playback.position, target, synced)
                : clampRate(synced.rate);
          playback.setRate(rate);
          if (start !== undefined) {
            if (start === "seek") {
              seekSeconds += dt;
              if (
                playback.frameReady &&
                (transport === "paused" || !followsGrid || target !== undefined)
              ) {
                const retry =
                  transport === "playing" &&
                  target !== undefined &&
                  synced !== undefined
                    ? retryJoin(playback.position, target, synced, seekSeconds)
                    : undefined;
                if (retry !== undefined) {
                  playback.seek(retry);
                  seekSeconds = 0;
                } else {
                  start = undefined;
                  if (transport === "playing") playback.play();
                }
              }
            } else if (start === "replay" && followsGrid) {
              start = undefined;
            } else if (
              start === "resume" ||
              (!followsGrid && (!followsTempo || synced !== undefined))
            ) {
              if (start === "restart" || start === "replay") playback.rewind();
              start = undefined;
              playback.play();
            } else if (target !== undefined) {
              playback.seek(target);
              start = "seek";
              seekSeconds = 0;
            }
          }
        }
        const handle = playback?.handle ?? loaded;
        if (handle === undefined) return { changed, blank: true, textures: {} };
        const fresh =
          handle !== lastHandle ||
          handle.version !== seen ||
          transport !== lastTransport;
        seen = handle.version;
        lastHandle = handle;
        lastTransport = transport;
        return {
          changed: changed || fresh,
          blank:
            handle.image === null ||
            start !== undefined ||
            (transport === "stopped" && params.hideOnStop),
          textures: { media: handle },
        };
      },
      dispose() {
        close();
      },
    };
  },
});
