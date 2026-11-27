import {
  effectiveDocument,
  FULL_FRAME,
  type Catalog,
  type Document,
} from "@difracta/core";

import { CalibrationDrawing } from "./calibration-drawing.ts";
import { FilterChain } from "./filter-chain.ts";
import {
  FilterPlayers,
  passesWithInput,
  type RootFilterPass,
} from "./filter-players.ts";
import { FilterPrograms } from "./filter-programs.ts";
import {
  NO_FILTERS,
  NO_ISSUES,
  NO_LAYERS,
  type FrameReport,
} from "./frame-report.ts";
import { frameIssues } from "./issues.ts";
import { drawShader, drawTexture, plannedMedia } from "./layer-composite.ts";
import { LayerChain, targetBufferSize } from "./layer-chain.ts";
import type { MusicalTime } from "./sdk/musical-time.ts";
import { LayerPlayers } from "./layer-players.ts";
import { MaskTextures } from "./masks.ts";
import { cutFrame, OutputMaskTexture } from "./output-masks.ts";
import { FontLoader } from "./font-loader.ts";
import { EngineMedia } from "./engine-media.ts";
import type { MediaUrl, PacksView } from "./pack-sources.ts";
import type { ShareSignalling } from "./live-peer.ts";
import type { LiveSource } from "./shared-viewer.ts";
import { MediaTextures } from "./media-textures.ts";
import { TextRasters } from "./text-rasters.ts";
import { planFrame, plannedSurfaces } from "./plan.ts";
import { MAX_FRAME_SECONDS } from "./sdk/visual.ts";
import { ShaderVisualPrograms } from "./shader-visuals.ts";
import { SurfaceGeometries } from "./surface-geometry.ts";
import { SurfaceProgram } from "./surface-program.ts";
import { SliceCardDrawing } from "./slice-card.ts";
import { slicedFrame, SlicePass, type SlicedFrame } from "./slice-pass.ts";

/** The geometry key of the full-frame quad the Output Mask pass and outline draw with. */
const FRAME_TARGET = "frame";

export interface Compositor {
  /**
   * Advances the Output's Visual instances to `now` (milliseconds, as the
   * animation loop gives it) and draws the frame for `document` into a
   * canvas of the given backing size, unless nothing changed since the
   * previous call. The caller owns the animation loop and the canvas size.
   */
  render(
    document: Document,
    outputId: string,
    width: number,
    height: number,
    now: number,
    musicalTime?: MusicalTime,
  ): FrameReport;
  /** Delivers a Cue fired on a Layer to that Layer's Visual instance. */
  trigger(layerId: string, key: string): void;
  /**
   * The `packs` live state as the page has it: which Pack entries exist,
   * their files, types, fingerprints and beats. The next `render` loads
   * the entries the document names from it; until the first call nothing
   * loads.
   */
  setPacks(packs: PacksView): void;
  dispose(): void;
}

export interface CompositorOptions {
  /**
   * Where a Media reference's file is fetched from:
   * `/packs/<packId>/<entryId>` on the runtime for an Output page, with
   * `/proxy/<height>` after it for a video's proxy of that height, a data
   * URL for the thumbnail harness; undefined for one this page cannot
   * reach. Without it no Media loads and every Media handle stays empty.
   */
  readonly mediaUrl?: MediaUrl;
  /**
   * The tallest video file this page plays, one of the proxy sizes,
   * whatever a Layer's Resolution asks: Studio's Preview plays the
   * smallest. Without it a Layer plays what it asks for.
   */
  readonly maxVideoHeight?: number;
  /**
   * Asks the runtime to bake a video's proxy of a height a Layer wants here
   * and the Pack does not have yet: `media.prepare` for an Output page.
   * Without it the page plays what is baked and asks for nothing.
   */
  readonly prepare?: (reference: string, height: number) => void;
  /**
   * Where a Bundled Font's file is fetched from, by file name:
   * `/fonts/<file>` on the runtime for an Output page. Without it no font
   * loads and every text Layer stays blank.
   */
  readonly fontUrl?: (file: string) => string | undefined;
  /**
   * How this page views Screen Shares: `client.viewing` for an Output page.
   * Without it nothing is viewed and every Screen Share stays empty.
   */
  readonly shares?: ShareSignalling;
  /**
   * A claim on the page's one Viewer (`SharedViewer`), for a page where
   * other places view the same shares, as in Studio; it takes the place of
   * `shares`, and disposing the compositor disposes the claim.
   */
  readonly viewer?: LiveSource;
  /**
   * Draws the Projection Frame into the canvas even on an Output with
   * Slices, laid out like the stage, without the slice pass: Studio's
   * Preview. Without it an Output with Slices draws its Display Frame.
   */
  readonly projectionFrame?: boolean;
}

interface Resources {
  readonly gl: WebGL2RenderingContext;
  readonly program: SurfaceProgram;
  readonly calibration: CalibrationDrawing;
  readonly sliceCard: SliceCardDrawing;
  readonly slices: SlicePass;
  readonly masks: MaskTextures;
  readonly outputMasks: OutputMaskTexture;
  readonly players: LayerPlayers;
  readonly filters: FilterPlayers;
  readonly filterPrograms: FilterPrograms;
  readonly chain: FilterChain;
  readonly layerChain: LayerChain;
  readonly shaderPrograms: ShaderVisualPrograms;
  readonly maxDimension: number;
  readonly media: MediaTextures;
  readonly geometries: SurfaceGeometries;
}

export function createCompositor(
  canvas: HTMLCanvasElement,
  catalog: Catalog,
  options: CompositorOptions = {},
): Compositor {
  return new WebGLCompositor(canvas, catalog, options);
}

/**
 * WebGL2 compositor for one Output. It keeps GPU resources per Surface
 * (mask texture, homography) and per Layer (instance, canvas, texture), and
 * skips frames whose inputs did not change and whose Layers drew nothing
 * new, so a static Scene costs the Output only the instances' updates. The
 * Media (`engine-media.ts`) is kept outside the GPU resources: elements and
 * peer connections survive a lost context, textures do not.
 */
class WebGLCompositor implements Compositor {
  readonly #canvas: HTMLCanvasElement;
  readonly #catalog: Catalog;
  readonly #media: EngineMedia;
  readonly #text: TextRasters;
  readonly #projectionFrame: boolean;
  /** The capped Projection Frame size last warned about, so it is logged once. */
  #cappedWarning = "";
  #resources: Resources | undefined;
  #lost = false;
  #lastNow: number | undefined;
  #last:
    | {
        document: Document;
        outputId: string;
        width: number;
        height: number;
      }
    | undefined;
  readonly #onLost = (event: Event): void => {
    event.preventDefault();
    this.#lost = true;
    this.#resources = undefined;
  };
  readonly #onRestored = (): void => {
    this.#lost = false;
    this.#last = undefined;
  };

  constructor(
    canvas: HTMLCanvasElement,
    catalog: Catalog,
    options: CompositorOptions,
  ) {
    this.#canvas = canvas;
    this.#catalog = catalog;
    this.#projectionFrame = options.projectionFrame === true;
    this.#media = new EngineMedia({
      catalog,
      mediaUrl: options.mediaUrl ?? (() => undefined),
      shares: options.shares,
      viewer: options.viewer,
      maxVideoHeight: options.maxVideoHeight,
      prepare: options.prepare,
    });
    this.#text = new TextRasters(
      new FontLoader({
        catalog,
        fontUrl: options.fontUrl ?? (() => undefined),
      }),
    );
    canvas.addEventListener("webglcontextlost", this.#onLost);
    canvas.addEventListener("webglcontextrestored", this.#onRestored);
    this.#resources = this.#setup();
  }

  render(
    document: Document,
    outputId: string,
    width: number,
    height: number,
    now: number,
    musicalTime?: MusicalTime,
  ): FrameReport {
    if (this.#lost)
      return {
        drew: false,
        layers: NO_LAYERS,
        shaders: NO_LAYERS,
        filters: NO_FILTERS,
        videos: { layers: 0, ...this.#media.videos() },
        shares: this.#media.shares(),
        issues: NO_ISSUES,
      };
    const dt =
      this.#lastNow === undefined
        ? 0
        : Math.min(
            MAX_FRAME_SECONDS,
            Math.max(0, (now - this.#lastNow) / 1000),
          );
    this.#lastNow = now;
    const resources = (this.#resources ??= this.#setup());
    const { gl, program } = resources;
    // On an Output with Slices everything below draws into the offscreen
    // Projection Frame at its own size, and the slice pass fits it into the
    // canvas last; every size derived from the frame is in its pixels.
    const sliced = this.#projectionFrame
      ? undefined
      : slicedFrame(document, outputId, resources.maxDimension);
    if (sliced !== undefined) this.#warnCapped(sliced);
    const frameWidth = sliced?.width ?? width;
    const frameHeight = sliced?.height ?? height;
    this.#media.sync(document, outputId, {
      width: frameWidth,
      height: frameHeight,
      now,
      maxDimension: resources.maxDimension,
    });
    // Parameter Links resolve here, once per frame: the Layers planned and
    // drawn carry what their Controllers make of them.
    const plan = planFrame(
      effectiveDocument(document, this.#catalog),
      outputId,
      this.#catalog,
    );
    this.#media.preload(() => plannedMedia(plan.layers, this.#catalog));
    const step = resources.players.step(
      plan.layers,
      dt,
      frameWidth,
      frameHeight,
      musicalTime,
    );
    resources.media.retain(step.textures);
    this.#text.retain(step.textures);
    const chain = resources.filters.step(
      plan.filters,
      plan.layers,
      dt,
      frameWidth,
      frameHeight,
      (draw) =>
        targetBufferSize(draw, frameWidth, frameHeight, resources.maxDimension),
    );
    // A pass over Layers that all drew nothing this frame would transform
    // a blank frame at full-frame cost, so only passes with input run.
    const passes = passesWithInput(chain.passes, step.frames);
    const layers = step.canvas;
    const shaders = step.shaders;
    const filters = {
      planned: chain.planned,
      running: chain.running,
      executed: passes.length,
    };
    const videos = { layers: step.videoLayers, ...this.#media.videos() };
    const shares = this.#media.shares();
    const issues = frameIssues(
      step,
      chain,
      (id) => resources.shaderPrograms.failure(id),
      (id) => resources.filterPrograms.failure(id),
    );
    const last = this.#last;
    if (
      !step.changed &&
      !chain.changed &&
      last?.document === document &&
      last.outputId === outputId &&
      last.width === width &&
      last.height === height
    )
      return {
        drew: false,
        layers,
        shaders: { ...shaders, rendered: 0 },
        filters: { ...filters, executed: 0 },
        videos,
        shares,
        issues,
      };
    this.#last = { document, outputId, width, height };
    // Shader Layers below full resolution render into their buffers first,
    // on the frames they changed, and are composited like canvases below.
    for (const frame of step.frames)
      if (frame.kind === "shader" && frame.buffer?.redraw === true)
        resources.shaderPrograms.render(frame.buffer, {
          visual: frame.visual,
          params: frame.params,
          uniforms: frame.uniforms,
          textures: frame.textures,
          paths: frame.draw.paths,
        });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (plan.blackout)
      return { drew: true, layers, shaders, filters, videos, shares, issues };
    const frameTarget = resources.slices.framebuffer(sliced);
    if (frameTarget !== null) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, frameTarget);
      gl.viewport(0, 0, frameWidth, frameHeight);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    // With a Filter to run, the Layers accumulate in the chain's target
    // instead of the screen, each pass transforms what is there so far,
    // and the last target is presented.
    const filtered = passes.length > 0;
    if (filtered) resources.chain.begin(frameWidth, frameHeight);
    program.use();
    let next = 0;
    const passesBelow = (count: number): void => {
      for (;;) {
        const pass: RootFilterPass | undefined = passes[next];
        if (pass === undefined || pass.draw.below > count) return;
        resources.chain.apply(pass);
        program.use();
        next += 1;
      }
    };
    let executed = passes.length;
    for (const frame of step.frames) {
      passesBelow(frame.index);
      // A Layer with Filters of its own runs them over its picture first,
      // in its Target, and composites the result like a canvas; then the
      // frame's target is bound again, since the chain drew elsewhere.
      const nested = chain.nested.get(frame.draw.layer.id);
      let treated: WebGLTexture | undefined;
      if (nested !== undefined && nested.passes.length > 0) {
        const result = resources.layerChain.run(
          frame,
          nested,
          targetBufferSize(
            frame.draw,
            frameWidth,
            frameHeight,
            resources.maxDimension,
          ),
          frame.fresh,
        );
        treated = result.texture;
        executed += result.executed;
        if (filtered) resources.chain.resume();
        else {
          gl.bindFramebuffer(gl.FRAMEBUFFER, frameTarget);
          gl.viewport(0, 0, frameWidth, frameHeight);
        }
        program.use();
      }
      const geometry = resources.geometries.get(
        frame.draw.target,
        frame.draw.corners,
        frameWidth,
        frameHeight,
      );
      if (geometry === undefined) continue;
      program.setSurface(geometry);
      const maskTexture = resources.masks.get(
        { ...frame.draw, corners: frame.draw.surfaceCorners },
        frameWidth,
        frameHeight,
      );
      if (treated !== undefined)
        drawTexture(resources, frame.draw, treated, maskTexture, true);
      else if (frame.kind === "canvas")
        drawTexture(resources, frame.draw, frame.texture, maskTexture);
      else if (frame.buffer !== undefined)
        drawTexture(resources, frame.draw, frame.buffer.texture, maskTexture);
      else drawShader(resources, frame, geometry.matrix, maskTexture);
    }
    passesBelow(plan.layers.length);
    if (filtered) {
      resources.chain.present(frameTarget);
      program.use();
    }
    for (const draw of plan.draws) {
      const geometry = resources.geometries.get(
        draw.surface.id,
        draw.corners,
        frameWidth,
        frameHeight,
      );
      if (geometry === undefined) continue;
      program.setSurface(geometry);
      const maskTexture = resources.masks.get(draw, frameWidth, frameHeight);
      resources.calibration.draw(
        draw,
        maskTexture,
        geometry.matrix,
        frameWidth,
        frameHeight,
      );
    }
    // The Output's masks cut the finished frame to black: after every root
    // Filter, so light a Filter pushed past a Surface Mask is cut too, and
    // after the calibration patterns, so they apply in Calibration Mode as
    // well; only the Output Mask being aligned is drawn over them.
    const frame = resources.geometries.get(
      FRAME_TARGET,
      FULL_FRAME,
      frameWidth,
      frameHeight,
    );
    if (plan.sliceCard.length > 0 && frame !== undefined) {
      program.setSurface(frame);
      resources.sliceCard.draw(plan.sliceCard, frameWidth, frameHeight);
    }
    const outputMask = resources.outputMasks.get(
      plan.outputMasks,
      frameWidth,
      frameHeight,
    );
    if (outputMask !== undefined && frame !== undefined)
      cutFrame(program, frame, outputMask);
    if (plan.outputMaskOutline !== undefined && frame !== undefined) {
      program.setSurface(frame);
      resources.calibration.drawFrameOutline(plan.outputMaskOutline);
    }
    if (sliced !== undefined) resources.slices.present(sliced, width, height);
    // Mask textures follow the plan, not the draw: a Surface whose Layer is
    // hidden or blank this frame keeps its Masks rasterized, and a filtered
    // Layer keeps its result while it is planned, hidden or blank too.
    resources.masks.retain(plannedSurfaces(plan));
    resources.layerChain.retain(
      new Set(
        plan.layers
          .filter((draw) => draw.filters.length > 0)
          .map((draw) => draw.layer.id),
      ),
    );
    return {
      drew: true,
      layers,
      shaders,
      filters: { ...filters, executed },
      videos,
      shares,
      issues,
    };
  }

  /** Logs once per size that the Projection Frame is drawn scaled down to fit the GPU. */
  #warnCapped(sliced: SlicedFrame): void {
    if (!sliced.capped) return;
    const key = `${String(sliced.frame.width)}x${String(sliced.frame.height)}`;
    if (key === this.#cappedWarning) return;
    this.#cappedWarning = key;
    console.warn(
      `The Projection Frame is ${key} pixels, past this GPU's texture limit; it is drawn at ${String(sliced.width)}x${String(sliced.height)} and scaled up.`,
    );
  }

  trigger(layerId: string, key: string): void {
    this.#resources?.players.cue(layerId, key);
  }

  setPacks(packs: PacksView): void {
    this.#media.setPacks(packs);
  }

  dispose(): void {
    this.#canvas.removeEventListener("webglcontextlost", this.#onLost);
    this.#canvas.removeEventListener("webglcontextrestored", this.#onRestored);
    const resources = this.#resources;
    if (resources === undefined) return;
    resources.masks.dispose();
    resources.outputMasks.dispose();
    resources.calibration.dispose();
    resources.sliceCard.dispose();
    resources.slices.dispose();
    resources.players.dispose();
    resources.filters.dispose();
    resources.layerChain.dispose();
    resources.chain.dispose();
    resources.filterPrograms.dispose();
    resources.shaderPrograms.dispose();
    resources.media.dispose();
    resources.program.dispose();
    this.#resources = undefined;
    this.#media.dispose();
  }

  #setup(): Resources {
    // No multisampling: Surface edges are feathered by the fragment
    // programs (`edgeCoverage` in `shaders.ts`), which the Filter chain's
    // textures need anyway, and a resolve per frame is spared.
    const gl = this.#canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: "high-performance",
    });
    if (gl === null) throw new Error("WebGL2 is unavailable on this display.");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(gl.createVertexArray());
    gl.enableVertexAttribArray(0);
    const program = new SurfaceProgram(gl);
    const media = new MediaTextures(gl);
    const filterPrograms = new FilterPrograms(gl, program.quad);
    const shaderPrograms = new ShaderVisualPrograms(
      gl,
      program.surface,
      program.quad,
      media,
    );
    return {
      gl,
      program,
      calibration: new CalibrationDrawing(program),
      sliceCard: new SliceCardDrawing(program),
      slices: new SlicePass(gl),
      masks: new MaskTextures(gl),
      outputMasks: new OutputMaskTexture(gl),
      players: new LayerPlayers(gl, this.#catalog, this.#media, this.#text),
      filters: new FilterPlayers(this.#catalog),
      filterPrograms,
      chain: new FilterChain(gl, filterPrograms),
      layerChain: new LayerChain(gl, filterPrograms, shaderPrograms),
      shaderPrograms,
      media,
      geometries: new SurfaceGeometries(),
      maxDimension: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    };
  }
}
