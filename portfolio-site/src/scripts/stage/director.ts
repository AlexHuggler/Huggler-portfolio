/**
 * Director: connects the page to the stage.
 *
 * Any element with data-scene is a beat. Scrolling between two beats moves the
 * bars from one scene to the next; a page with one beat just holds its scene.
 * With data-over the scene stands on its words (the element marked
 * data-ground) instead of beside them, and scrolls away with them.
 * The canvas outlives page navigations (transition:persist in BaseLayout), so
 * opening a case study carries the bars over from wherever they were.
 *
 * It follows the site's motion policy (scripts/motion.ts): nothing runs
 * off-screen or in a hidden tab, looping motion has a pause control, and
 * prefers-reduced-motion gets still scenes that swap with a short fade. So
 * does a machine without a graphics chip, or one that can't keep up.
 */
import type { Frame, Palette, RGB, Renderer, Shot } from "./stage";
import type { SceneName, StageData } from "./formations";
import { clamp, mix, smoothstep } from "./math";

type Side = "left" | "right";
interface Spot {
  scene: SceneName;
  /** Which side the words are on. */
  side: Side;
  /** Where the words end (or, on the right, begin), as a share of the window's width. */
  edge: number;
  /** Top of the headline before any scrolling, as a share of the window's height. */
  top: number;
  /** Left edge of the words, and where the last of them ends. */
  left: number;
  bottom: number;
  /** The scene stands on the words, as wide as the window, and scrolls with them. */
  over: boolean;
}
interface Beat extends Spot {
  el: HTMLElement;
  /** Document position of its middle. */
  at: number;
}

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const narrow = window.matchMedia("(max-width: 899px)");
const NO_MASK: Frame["mask"] = [-1, -0.9, 1.9, 2];
/** Wide, low scenes that spell out a number. A highlight crosses each one when it is complete. */
const FIGURES = new Set<SceneName>(["loose", "money", "accounts", "hours"]);

let stage: Renderer | null = null;
let loading: Promise<void> | null = null;
let host: HTMLElement | null = null;
let beats: Beat[] = [];
let page = new AbortController();

let pos = 0; // where the bars are, in beats
let goal = 0; // where the scroll position says they should be
let shown: Spot | null = null; // last settled scene
let cut: { from: Spot; to: number; t: number; secs: number } | null = null; // a timed move that ignores scroll
let queued: SceneName | null = null; // the next cue, waiting for the current move to finish
let clock = 34; // ambient time; starts with the tower well under way
let rush = 0; // extra speed while the tower first builds
let dry = 0; // how far the stream that crosses the opening page has run dry
let gleam = 1; // how far the highlight is across the figure
let gleamed: SceneName | null = null; // the figure it last crossed
let last = 0;
let frame = 0;
let onScreen = false;
let paused = false;
let ratio = 1;
let slow = 0;
let weak = false; // this machine can't draw the scenes in motion
const pointer = { x: 0, y: 0, tx: 0, ty: 0, pull: 0, tpull: 0 };

/** Stills instead of motion. */
const calm = () => reduced.matches || weak;

/** Scenes that stand on their words, which phones have no room for. */
const stands = (s: Spot) => s.over && !narrow.matches;

/** Where a scene sits, given where its words are. */
function frameFor(spot: Spot): Frame {
  const { scene, side, edge, top, left, bottom } = spot;
  if (narrow.matches) {
    if (FIGURES.has(scene)) return { x: 0.5, y: 0.57, w: 0.92, h: 0.62, mask: NO_MASK };
    const tall = scene === "tower" || scene === "finish";
    return { x: tall ? 0.56 : 0.5, y: tall ? 0.62 : 0.55, w: scene === "field" ? 1.15 : 0.9, h: 0.74, mask: NO_MASK };
  }
  if (stands(spot)) {
    // From just under the menu down to the words. It rides up with them.
    const head = 76 / window.innerHeight;
    const foot = top - 0.03;
    const gone = calm() ? 0 : window.scrollY / window.innerHeight;
    return { x: 0.493, y: (head + foot) / 2 - gone, w: 0.92, h: foot - head, stand: left, below: bottom - gone, mask: NO_MASK };
  }
  if (scene === "tower") {
    // One stream crosses the page above the headline. On short windows it moves
    // up to stay clear, and it runs dry as the words begin to scroll through it.
    const lift = clamp(0.41 - top, 0, 0.14);
    const roomy = smoothstep(1500, 2000, window.innerWidth);
    return {
      x: 0.74 + 0.025 * roomy,
      y: 0.56 - lift,
      w: 0.5,
      h: 0.84,
      mask: [mix(-0.7, edge, dry), mix(-0.3, edge + 0.1, dry), 1.9, 2],
    };
  }
  if (scene === "finish") return { x: 0.74, y: 0.53, w: 0.4, h: 0.9, mask: NO_MASK };
  // The space beside the words. A scene stays near the outer edge, and shrinks
  // only when a narrow window leaves it no choice.
  const free = side === "left" ? 1 - edge : edge;
  const wide = scene === "field";
  const inset = wide ? 0.32 : Math.min(0.285, free / 2);
  return {
    x: side === "left" ? 1 - inset : inset,
    y: 0.52,
    w: wide ? 0.86 : Math.min(0.53, free * 0.97),
    h: 0.8,
    mask: side === "left" ? [edge, edge + 0.1, 1.9, 2] : [-1, -0.9, edge - 0.1, edge],
  };
}

// ---------------------------------------------------------------- colours

function rgb(name: string): RGB {
  const v = getComputedStyle(root).getPropertyValue(name).trim();
  const n = parseInt(v.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Tones, metals and lights come from the tokens in global.css, like every other colour. */
function palette(): Palette {
  const levels = getComputedStyle(root).getPropertyValue("--light-levels").trim().split(/\s+/).map(Number);
  const [sky, ground, horizon, key, strip, rim, fill, shadow] = levels;
  return {
    ink: rgb("--bar-ink"),
    plain: rgb("--bar-plain"),
    metals: [rgb("--metal-bronze"), rgb("--metal-silver"), rgb("--metal-gold")],
    sky: rgb("--light-sky"),
    ground: rgb("--light-ground"),
    horizon: rgb("--light-horizon"),
    key: rgb("--light-key"),
    strip: rgb("--light-strip"),
    rim: rgb("--light-rim"),
    fill: rgb("--light-fill"),
    shadow: rgb("--light-shadow"),
    level: { sky, ground, horizon, key, strip, rim, fill, shadow },
  };
}

// ----------------------------------------------------------------- layout

function measure() {
  if (!host || !stage) return;
  for (const b of beats) {
    const r = b.el.getBoundingClientRect();
    b.at = r.top + window.scrollY + r.height / 2;
    const title = b.el.querySelector("[data-ground]") ?? b.el.querySelector("h1, h2, h3") ?? b.el;
    const ink = document.createRange();
    ink.selectNodeContents(title);
    const head = ink.getBoundingClientRect();
    const words = (b.over ? b.el.lastElementChild : b.el.firstElementChild) ?? b.el;
    const copy = b.scene === "tower" ? head : words.getBoundingClientRect();
    b.edge = (b.side === "right" ? copy.left : copy.right) / window.innerWidth;
    b.top = (head.top + window.scrollY) / window.innerHeight;
    b.left = head.left / window.innerWidth;
    b.bottom = (copy.bottom + window.scrollY) / window.innerHeight;
  }
  // The opening scene holds until the reader actually scrolls.
  if (beats.length) beats[0].at = Math.max(beats[0].at, focus());
  stage.resize(host.clientWidth, host.clientHeight, ratio);
  aim();
  wake();
}

/** Where on screen text is read: the middle, or the middle of what the scene leaves free. */
const focus = () => (window.innerHeight + (narrow.matches ? (host?.clientHeight ?? 0) : 0)) / 2;

/** Read the scroll position into `goal`. */
function aim() {
  const y = window.scrollY + focus();
  let i = 0;
  while (i < beats.length - 1 && y >= beats[i + 1].at) i++;
  const next = beats[i + 1];
  goal = next ? i + clamp((y - beats[i].at) / (next.at - beats[i].at)) : i;
}

/**
 * Hold each scene while its text is being read; move in the stretch between.
 * An opening has more to read, so it waits until that has mostly gone.
 */
const hold = (u: number, from: Spot) => (from.over ? clamp((u - 0.52) / 0.42) : clamp((u - 0.2) / 0.6));

// ------------------------------------------------------------------- draw

function shot(a: Spot, b: Spot, t: number): Shot {
  const still = calm();
  return {
    a: a.scene,
    b: b.scene,
    t,
    time: still ? 40 : clock,
    pointer: [pointer.x, pointer.y, still ? 0 : pointer.pull],
    yaw: still ? 0 : pointer.x * -4,
    pitch: still ? 0 : pointer.y * -2.2,
    glint: gleam < 1 ? mix(-0.15, 1.45, smoothstep(0, 1, gleam)) : -1,
    frameA: frameFor(a),
    frameB: frameFor(b),
  };
}

function current(): Shot {
  if (cut) {
    if (beats[cut.to].scene === "tower") dry = 1 - smoothstep(0.5, 1, cut.t);
    else if (cut.from.scene === "tower") dry = Math.max(dry, smoothstep(0, 0.2, cut.t));
    const s = shot(cut.from, beats[cut.to], smoothstep(0, 1, cut.t));
    if (stands(cut.from)) {
      // Not a scroll: the words it stood on are gone, and the new ones may be
      // right behind it. Start clearing room for them from the window's edge.
      s.frameA.below = undefined;
      s.frameA.mask = [-0.12, -0.02, 1.02, 1.12];
    }
    return s;
  }
  const i = Math.min(Math.floor(pos), beats.length - 1);
  dry = smoothstep(0.004, 0.09, pos);
  const a = beats[i];
  return shot(a, beats[i + 1] ?? a, hold(pos - i, a));
}

function tick(now: number) {
  frame = 0;
  if (!stage || !beats.length || !onScreen || document.hidden || calm()) return;
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
  watch(last ? now - last : 0);
  if (weak) return wake();
  last = now;

  if (cut) {
    // Hurry if something is waiting for this to finish.
    cut.t = Math.min(1, cut.t + (dt / cut.secs) * (queued || Math.abs(goal - cut.to) > 0.5 ? 2 : 1));
    if (cut.t === 1) {
      pos = cut.to;
      cut = null;
      if (queued) cue(queued);
    }
  } else if (Math.abs(goal - pos) > 2.4) {
    // A jump link: go straight there instead of through every scene between.
    cut = { from: { ...beats[Math.round(pos)] }, to: Math.round(goal), t: 0, secs: 1.5 };
  } else {
    const step = (goal - pos) * (1 - Math.exp(-dt * 6.5));
    pos += clamp(step, -1.5 * dt, 1.5 * dt);
    if (Math.abs(goal - pos) < 0.0004) pos = goal;
  }

  const ease = 1 - Math.exp(-dt * 5);
  pointer.x = mix(pointer.x, pointer.tx, ease);
  pointer.y = mix(pointer.y, pointer.ty, ease);
  pointer.pull = mix(pointer.pull, pointer.tpull, ease);
  const settling =
    Math.abs(pointer.x - pointer.tx) + Math.abs(pointer.y - pointer.ty) + Math.abs(pointer.pull - pointer.tpull) > 0.002;

  const s = current();
  const ambient = !paused && (s.a === "tower" || s.b === "tower");
  if (ambient) {
    rush = Math.max(0, rush - dt / 2.4);
    clock += dt * (1 + 15 * rush * rush);
  }
  const whole = s.t <= 0 ? s.a : s.t >= 1 ? s.b : null;
  if (whole !== gleamed) {
    gleamed = whole;
    if (whole && FIGURES.has(whole)) gleam = 0;
  }
  gleam = Math.min(1, gleam + dt / 1.4);
  stage.draw(s);
  if (!cut) shown = { ...beats[Math.round(pos)] };
  if (cut || pos !== goal || settling || ambient || gleam < 1) wake();
  else last = 0;
}

function wake() {
  if (calm()) return still();
  if (host?.style.transform) host.style.transform = "";
  if (!frame && stage && onScreen && !document.hidden) frame = requestAnimationFrame(tick);
}

/** If frames keep running long, drop resolution, and at 1x fall back to stills. */
function watch(ms: number) {
  if (!stage || !host || ms <= 0) return;
  // A battery saver's steady 30 frames a second is fine; under 22 is not.
  const limit = ratio > 1 ? 26 : 45;
  slow = ms > limit ? slow + Math.min(8, ms / limit) : Math.max(0, slow - 0.5);
  if (slow < 24) return;
  slow = 0;
  if (ratio > 1) {
    ratio = ms > 120 ? 1 : Math.max(1, ratio - 0.35);
    stage.resize(host.clientWidth, host.clientHeight, ratio);
  } else {
    weak = true;
    drawn = "motion"; // so the first still fades in over it
    cut = null;
    root.toggleAttribute("data-stills", true);
  }
}

/** One still per scene, swapped behind a short fade. */
let drawn = "";
let hung: Spot | null = null; // the still on show
/** A still that stands on its words has to be carried along when they scroll. */
function carry() {
  if (host) host.style.transform = hung && stands(hung) ? `translateY(${-Math.round(window.scrollY)}px)` : "";
}
function still() {
  if (!stage || !host || !beats.length) return;
  carry();
  const b = beats[Math.round(goal)];
  dry = goal > 0.02 ? 1 : 0;
  const id = [
    b.scene,
    b.side,
    b.scene === "tower" && dry,
    b.edge.toFixed(2),
    stands(b) && [b.top.toFixed(3), b.left.toFixed(3)],
    stage.width,
    stage.height,
    root.classList.contains("dark"),
  ].join();
  if (id === drawn) return;
  const paint = async () => {
    await stage?.draw(shot(b, b, 0));
    if (!host || drawn !== id) return;
    hung = { ...b };
    carry();
    host.style.opacity = "";
  };
  host.style.opacity = "0";
  window.setTimeout(paint, drawn ? 170 : 0);
  drawn = id;
  shown = { ...b };
}

// -------------------------------------------------------------- lifecycle

async function load() {
  const canvas = host?.querySelector("canvas");
  const json = document.getElementById("stage-data")?.textContent;
  if (!canvas || !json) return;
  const { openStage } = await import("./open");
  ratio = Math.min(window.devicePixelRatio || 1, 2);
  stage = await openStage(canvas, JSON.parse(json) as StageData, palette());
  root.dataset.stage = "on";
  weak = !stage.motion;
  if (weak) ratio = Math.min(ratio, 1.25);
  root.toggleAttribute("data-stills", weak);
  rush = calm() ? 0 : 1;
  // Phones take the graphics memory back from pages left in the background.
  const live = host?.querySelector("canvas");
  const lost = (e: Event) => {
    e.preventDefault(); // asks for it to be restored
    stage = null;
    loading = null;
    host?.removeAttribute("data-on");
  };
  live?.addEventListener("webglcontextlost", lost, { once: true });
  live?.addEventListener("webglcontextrestored", bind, { once: true });
}

function off() {
  root.dataset.stage = "off";
  host?.removeAttribute("data-on");
}

function bind() {
  page.abort();
  page = new AbortController();
  const { signal } = page;
  host = document.getElementById("stage");
  beats = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]")).map((el) => ({
    el,
    scene: el.dataset.scene as SceneName,
    side: (el.dataset.side as Side) ?? "left",
    edge: 0,
    top: 0.41,
    left: 0,
    bottom: 1,
    over: el.hasAttribute("data-over"),
    at: 0,
  }));
  // A single scene scrolls away with its header; a story keeps it in view.
  root.dataset.beats = beats.length > 1 ? "many" : "one";
  root.toggleAttribute("data-stills", weak);
  cancelAnimationFrame(frame);
  frame = 0;
  last = 0;
  cut = null;
  queued = null;
  if (drawn) drawn = "page"; // another page's still is showing, so fade it out first
  if (!host) return;
  if (!beats.length || root.dataset.stage === "off") {
    host.removeAttribute("data-on");
    onScreen = false;
    return;
  }

  const start = () => {
    if (signal.aborted || !stage || !host) return;
    measure();
    const first = Math.round(goal);
    const opening = beats[first];
    if (!calm() && shown && shown.scene !== opening.scene) {
      // Arriving from another page: carry the bars over from the last scene.
      cut = { from: shown, to: first, t: 0, secs: 1.5 };
    } else if (!calm() && !shown && opening.scene === "money") {
      // The first thing anyone sees: loose plates pulling themselves into the figure.
      cut = { from: { ...opening, scene: "loose" }, to: first, t: 0, secs: 2.4 };
    }
    pos = goal;
    host.setAttribute("data-on", "");
    watchPage(signal);
    wake();
  };

  if (stage) return start();
  loading ??= new Promise<void>((done) => {
    const go = () => load().catch(off).then(done);
    // After the page itself is ready: the words come first.
    const idle = () => ("requestIdleCallback" in window ? requestIdleCallback(go, { timeout: 1200 }) : setTimeout(go, 200));
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
  });
  loading.then(start);
}

function watchPage(signal: AbortSignal) {
  const seen = new Set<Element>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
      const was = onScreen;
      onScreen = seen.size > 0;
      if (onScreen && !was) {
        last = 0;
        wake();
      }
    },
    { rootMargin: "15% 0px" },
  );
  beats.forEach((b) => io.observe(b.el));
  const ro = new ResizeObserver(() => measure());
  ro.observe(document.body);
  if (host) ro.observe(host);
  signal.addEventListener("abort", () => {
    io.disconnect();
    ro.disconnect();
  });

  window.addEventListener("scroll", () => (aim(), wake()), { passive: true, signal });
  document.addEventListener("visibilitychange", () => ((last = 0), wake()), { signal });
  reduced.addEventListener("change", () => ((drawn = ""), wake()), { signal });

  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = 1 - (e.clientY / window.innerHeight) * 2;
      pointer.tpull = 1;
      wake();
    },
    { passive: true, signal },
  );
  root.addEventListener("pointerleave", () => ((pointer.tpull = 0), wake()), { signal });

  // Theme changes re-light the scene.
  const theme = new MutationObserver(() => {
    stage?.setPalette(palette());
    drawn = "";
    wake();
  });
  theme.observe(root, { attributes: true, attributeFilter: ["class"] });
  signal.addEventListener("abort", () => theme.disconnect());

  document.querySelectorAll<HTMLButtonElement>("[data-stage-toggle]").forEach((btn) => {
    const label = btn.querySelector("[data-label]");
    const sync = () => {
      if (label) label.textContent = paused ? "Play" : "Pause";
      btn.dataset.paused = String(paused);
    };
    btn.addEventListener(
      "click",
      () => {
        paused = !paused;
        sync();
        wake();
      },
      { signal },
    );
    sync();
  });

  // Elements that preview a scene on hover or focus (the projects list).
  document.querySelectorAll<HTMLElement>("[data-cue]").forEach((el) => {
    const on = () => {
      const key = document.querySelector("[data-stage-key] span");
      if (key && el.dataset.cueKey) key.textContent = el.dataset.cueKey;
      beats[0].el.dataset.scene = el.dataset.cue; // its key wears the scene's colours
      cue(el.dataset.cue as SceneName);
    };
    el.addEventListener("pointerenter", on, { signal });
    el.addEventListener("focusin", on, { signal });
  });
}

/** Send a single-scene page to another scene, finishing any move under way first. */
function cue(scene: SceneName) {
  const beat = beats[0];
  if (calm()) {
    beat.scene = scene;
    return wake();
  }
  if (cut) {
    queued = scene === beat.scene ? null : scene;
    return;
  }
  queued = null;
  if (beat.scene === scene) return;
  cut = { from: { ...beat }, to: 0, t: 0, secs: 1.5 };
  beat.scene = scene;
  wake();
}

document.addEventListener("astro:page-load", bind);
