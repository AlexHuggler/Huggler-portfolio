/** Draws the stage off the main thread, for machines without a graphics chip. See open.ts. */
import { Stage, context } from "./stage";
import type { Job } from "./open";

let gl: WebGL2RenderingContext;
let stage: Stage;

self.onmessage = async ({ data: job }: MessageEvent<Job>) => {
  if ("canvas" in job) {
    gl = context(job.canvas);
    stage = await Stage.create(gl, job.data, job.palette);
    self.postMessage("ready");
  } else if ("size" in job) stage.resize(...job.size);
  else if ("relight" in job) stage.setPalette(job.relight);
  else
    requestAnimationFrame(() => {
      stage.draw(job.shot);
      // Reading a pixel back waits until the picture is finished.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      self.postMessage(job.n);
    });
};
