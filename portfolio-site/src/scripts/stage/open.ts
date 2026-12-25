/**
 * Opens the stage in the way that suits the machine.
 *
 * With a graphics chip the page draws the scenes itself, in motion. Without
 * one (virtual desktops, remote sessions, page-speed tests) the browser does
 * the work on the processor, which is far too slow for motion: those machines
 * get one still per scene, drawn by a worker so the page never waits for it.
 */
import { Stage, context, type Palette, type Renderer, type Shot } from "./stage";
import type { StageData } from "./formations";

const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i;

export async function openStage(canvas: HTMLCanvasElement, data: StageData, palette: Palette): Promise<Renderer> {
  const gl = context(canvas);
  if (!SOFTWARE.test(driver(gl))) return Stage.create(gl, data, palette);
  if (!("transferControlToOffscreen" in canvas)) {
    const stage = await Stage.create(gl, data, palette);
    stage.motion = false;
    return stage;
  }
  // A canvas that has been drawn on can't be handed over, so hand over a new one.
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  const fresh = canvas.cloneNode() as HTMLCanvasElement;
  canvas.replaceWith(fresh);
  return Remote.open(fresh, data, palette);
}

/** The name of whatever draws WebGL here. */
function driver(gl: WebGL2RenderingContext): string {
  const name = String(gl.getParameter(gl.RENDERER));
  // Chrome and Safari give a stock answer here and the real one through an extension.
  const info = name === "WebKit WebGL" ? gl.getExtension("WEBGL_debug_renderer_info") : null;
  return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : name;
}

export type Job =
  | { canvas: OffscreenCanvas; data: StageData; palette: Palette }
  | { size: [width: number, height: number, ratio: number] }
  | { relight: Palette }
  | { shot: Shot; n: number };

/** A stage in a worker (worker.ts). `draw` resolves when the picture is ready. */
class Remote implements Renderer {
  width = 1;
  height = 1;
  readonly motion = false;
  readonly tallies = {};
  private n = 0;
  private drawing = new Map<number, () => void>();

  static open(canvas: HTMLCanvasElement, data: StageData, palette: Palette): Promise<Remote> {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const offscreen = canvas.transferControlToOffscreen();
    return new Promise((resolve, reject) => {
      worker.onerror = reject;
      worker.onmessage = () => resolve(new Remote(worker));
      worker.postMessage({ canvas: offscreen, data, palette } satisfies Job, [offscreen]);
    });
  }

  private constructor(private worker: Worker) {
    worker.onmessage = ({ data: n }: MessageEvent<number>) => {
      this.drawing.get(n)?.();
      this.drawing.delete(n);
    };
  }

  resize(width: number, height: number, ratio: number) {
    this.width = width;
    this.height = height;
    this.send({ size: [width, height, ratio] });
  }

  setPalette(relight: Palette) {
    this.send({ relight });
  }

  draw(shot: Shot): Promise<void> {
    const n = ++this.n;
    this.send({ shot, n });
    return new Promise((done) => this.drawing.set(n, done));
  }

  private send(job: Job) {
    this.worker.postMessage(job);
  }
}
