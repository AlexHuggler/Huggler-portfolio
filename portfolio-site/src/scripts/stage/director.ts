/**
 * Director: connects the page to the stage.
 *
 * Any element with data-scene is a beat. Scrolling between two beats moves the
 * bars from one scene to the next; a page with one beat just holds its scene.
 * With data-over the scene stands on its words (the element marked
 * data-ground) instead of beside them, and scrolls away with them.
 * With data-under on those words it waits where it is while they leave.
 *
 * Beats inside [data-story] can be told on the spot: the page scrolls past
 * while words and scene stay put and change (see .story in stage.css). Such a
 * beat can happen in several scenes, listed with their pace in data-takes. A
 * scene marked data-coda only plays on such a page: elsewhere it stays type.
 *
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
import { ROOMY } from "./roomy";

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
  /** The words stay put above the scene while the page scrolls past. */
  told: boolean;
  /** The scene waits where it stands while its own words leave, instead of riding up with them. */
  waits: boolean;
  /** How far the page has scrolled when the scene is complete. */
  settled: number;
}
interface Beat extends Spot {
  el: HTMLElement;
  /** Document position of its middle. */
  at: number;
  /** Which stretch of the way here from the beat before the bars move in, 0 to 1. */
  move: [from: number, to: number];
  /** One of the scenes a beat happens in: which, out of how many, and its pace in window heights. */
  take?: { nth: number; of: number; wait: number; move: number };
  /** How far into that move the words take over, if this is where they do. */
  cue?: number;
}

const root = document.documentElement;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
const narrow = window.matchMedia("(max-width: 899px)");
/** Room for words above a scene. Without it, or without motion, a story is told down the page. */
const roomy = window.matchMedia(ROOMY);
const NO_MASK: Frame["mask"] = [-1, -0.9, 1.9, 2];
/** Wide, low scenes that spell something out. A highlight crosses each one when it is complete. */
const FIGURES = new Set<SceneName>(["flat", "money", "accounts", "yours", "name"]);
/** Scenes with no edges, that fill whatever they are given. */
const WIDE = new Set<SceneName>(["field", "crowd", "found"]);

let stage: Renderer | null = null;
let facts: StageData; // what the scenes count
let loading: Promise<void> | null = null;
let host: HTMLElement | null = null;
let beats: Beat[] = [];
let page = new AbortController();
let told = false; // the page's story is being told on the spot
let live: HTMLElement | null = null; // whose words are showing

let pos = 0; // where the bars are, in beats
let goal = 0; // where the scroll position says they should be
let shown: Spot | null = null; // last settled scene
let cut: { from: Spot; to: number; t: number; secs: number } | null = null; // a timed move that ignores scroll
let fill = 0; // how far the last figure is filled in
let filling = 0; // and how far it should be
let drift = 0; // how far the page has scrolled, in window heights, eased: the camera moves with it
let typed: Frame["flat"]; // where the page shows the opening figure as type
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

/** Whether it waits now: only where the page is told on the spot, and only the opening does so as a still. */
const holds = (s: Spot) => told && s.waits && (s.settled <= 0 || !calm());

/** Where a scene sits, given where its words are. */
function frameFor(spot: Spot): Frame {
  const { scene, side, edge, top, left, bottom } = spot;
  if (scene === "flat") return { x: 0.5, y: 0.5, w: 1, h: 1, flat: typed, mask: NO_MASK };
  if (narrow.matches) {
    if (FIGURES.has(scene)) return { x: 0.5, y: 0.57, w: 0.92, h: 0.62, mask: NO_MASK };
    const tall = scene === "tower" || scene === "finish";
    return { x: tall ? 0.56 : 0.5, y: tall ? 0.62 : 0.55, w: WIDE.has(scene) ? 1.15 : 0.9, h: 0.74, mask: NO_MASK };
  }
  if (stands(spot)) {
    // From just under the menu down to the words. It rides up with them, or
    // waits there for the next scene to take its bars.
    const tall = window.innerHeight;
    const rides = !holds(spot);
    const at = Math.max(0, spot.settled);
    const gone = (rides ? (calm() ? at : window.scrollY) : Math.min(window.scrollY, at)) / tall;
    const head = (at + 76) / tall;
    const foot = top - 0.03;
    return {
      x: 0.493,
      y: (head + foot) / 2 - gone,
      // The name fills the column its words are in; a number may reach past it.
      w: scene === "name" ? Math.min(0.92, 1 - 2 * left) : 0.92,
      h: foot - head,
      stand: left,
      below: rides ? bottom - gone : undefined,
      mask: NO_MASK,
    };
  }
  if (spot.told) {
    // The words are above, so the scene has the rest of the window.
    const ceiling = bottom + 0.025;
    const room = 1 - ceiling;
    const at = (y: number, w: number, h: number): Frame => ({ x: 0.5, y: ceiling + room * y, w, h: room * h, ceiling, mask: NO_MASK });
    if (WIDE.has(scene)) return at(0.54, 1, 1);
    return scene === "accounts" ? at(0.52, 0.62, 0.62) : at(0.52, 0.84, 0.8);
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
  const wide = WIDE.has(scene);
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
  const tall = window.innerHeight;
  let done = 0; // where the last scene told on the spot is complete
  for (const [i, b] of beats.entries()) {
    const before = beats[i - 1];
    const r = b.el.getBoundingClientRect();
    b.at = r.top + window.scrollY + r.height / 2;
    b.move = before?.over ? [0.52, 0.94] : [0.2, 0.8];
    b.settled = b.over && i > 0 ? r.top + window.scrollY : 0;
    const title = b.el.querySelector("[data-ground]") ?? b.el.querySelector("h1, h2, h3") ?? b.el;
    const ink = document.createRange();
    ink.selectNodeContents(title);
    const head = ink.getBoundingClientRect();
    const words = (b.over ? b.el.lastElementChild : b.el.firstElementChild) ?? b.el;
    const copy = b.scene === "tower" ? head : words.getBoundingClientRect();
    b.edge = (b.side === "right" ? copy.left : copy.right) / window.innerWidth;
    b.top = (head.top + window.scrollY) / tall;
    b.left = head.left / window.innerWidth;
    b.bottom = (copy.bottom + window.scrollY) / tall;

    if (b.take && b.told) {
      // Words that stay put end where they end in the window, however far the page has scrolled.
      const view = b.el.parentElement!.getBoundingClientRect();
      b.bottom = (copy.bottom - view.top) / tall;
      // The opening words have to leave before the figure above them can fall.
      if (before.over) done = Math.max(0, (before.bottom - before.top) * tall);
      const since = before.settled;
      const from = done + b.take.wait * tall;
      done = from + b.take.move * tall;
      b.settled = done;
      b.at = done + focus();
      b.move = [(from - since) / (done - since), 1];
    } else if (b.take) {
      // Down the page, a scene forms while its own words come into view, and
      // turns into the next one while they go by.
      const from = b.at + (b.take.nth ? 0.06 : -0.4) * tall;
      b.at += (b.take.nth ? 0.34 : 0) * tall;
      const way = b.at - before.at;
      b.move = [clamp((from - before.at) / way), 1];
    } else if (b.over && i > 0) {
      // It comes together while its words arrive.
      const way = b.at - before.at;
      const [early, late] = narrow.matches ? [0.5, 0.08] : [0.66, 0.02];
      // The bars pass where the words before it were, so those have to be gone.
      const free = holds(before) ? ((before.bottom - before.top) * tall) / way : 0;
      b.move = [Math.max(free, clamp(1 - (early * tall) / way)), 1 - (late * tall) / way];
    }
  }
  // The last scene is complete at the end of the page, however little there is below it.
  const end = document.documentElement.scrollHeight - tall + focus();
  if (beats.length > 1) beats[beats.length - 1].at = Math.min(beats[beats.length - 1].at, end);
  // The opening scene holds until the reader actually scrolls.
  if (beats.length) beats[0].at = told ? focus() : Math.max(beats[0].at, focus());
  if (host && stage) stage.resize(host.clientWidth, host.clientHeight, ratio);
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
  goal = next ? i + clamp((y - beats[i].at) / (next.at - beats[i].at)) : Math.max(0, i);
  if (told) {
    for (const b of beats) under(b)?.style.setProperty("--under", `${holds(b) ? Math.max(0, Math.round(window.scrollY - b.settled)) : 0}px`);
    // Until the bars are here, the words go by the scroll alone.
    if (!stage || calm()) speak(calm() ? Math.round(goal) : goal);
  }
}

/**
 * Hold each scene while its text is being read; move in the stretch between.
 * An opening has more to read, so what follows waits until that has mostly gone.
 */
const moved = (u: number, to: Beat | undefined) => (to ? clamp((u - to.move[0]) / (to.move[1] - to.move[0])) : 0);

/** Whose words belong on the spot when the bars are at `p`. */
function speaker(p: number): HTMLElement | null {
  let who: HTMLElement | null = null;
  for (const [i, b] of beats.entries()) {
    if (b.told && b.cue !== undefined && p > i - 1 && moved(p - i + 1, b) >= b.cue) who = b.el;
  }
  return who;
}

/** Words leave as soon as the reader moves on, and arrive with their scene. */
function speak(p: number) {
  const who = speaker(p);
  const now = who === speaker(goal) ? who : null;
  if (now !== live) {
    live?.removeAttribute("data-live");
    now?.setAttribute("data-live", "");
    live = now;
  }
}

/** The words a waiting scene stands on. They pass beneath its feet as they leave. */
const under = (b: Beat) => (b.waits ? b.el.querySelector<HTMLElement>("[data-under]") : null);

/** They share their place with the bars, so on the way back up they wait until the figure stands again. */
function clear() {
  for (const [i, b] of beats.entries()) {
    const u = pos - i;
    const busy = cut ? cut.to === i && (cut.from.told || cut.from.scene === "name") && cut.t < 0.6 : u >= 1 || (u > 0 && moved(u, beats[i + 1]) > 0.02);
    under(b)?.toggleAttribute("data-away", holds(b) && busy);
  }
}

/** Captions that count: how many have stood up, how many hours are left. */
function count(p: number) {
  if (!stage) return;
  const { hours, surfaced } = facts;
  for (const [i, b] of beats.entries()) {
    if (b.scene !== "found" && b.scene !== "free") continue;
    const el = b.el.querySelector<HTMLElement>("[data-tally]");
    if (!el) continue;
    el.dataset.whole ??= el.textContent ?? "";
    const t = p <= i - 1 ? 0 : p >= i ? 1 : moved(p - i + 1, b);
    const all = b.scene === "free" ? hours : surfaced;
    const so = t === 1 ? all : t === 0 ? 0 : (stage.tallies[b.scene] ?? []).filter((x) => x <= t).length;
    const n = b.scene === "free" ? hours - so : so;
    const text = n === all ? el.dataset.whole : n.toLocaleString("en-US");
    if (el.textContent !== text) el.textContent = text;
  }
}

// ------------------------------------------------------------------- draw

/** While words and scene stay put, the camera moves a little with every turn of the wheel. */
const sway = (s: Spot) => (told && (s.told || s.settled === 0) ? clamp((drift - s.settled / window.innerHeight) * 5, -5, 5) : 0);

function shot(a: Spot, b: Spot, t: number): Shot {
  const still = calm();
  const nod = a.scene === "flat" ? t : 1; // type is seen from the front, so start from there
  return {
    a: a.scene,
    b: b.scene,
    t,
    time: still ? 40 : clock,
    pointer: [pointer.x, pointer.y, still ? 0 : pointer.pull],
    yaw: still ? 0 : pointer.x * -4 * nod + mix(sway(a), sway(b), t),
    pitch: still ? 0 : pointer.y * -2.2 * nod,
    glint: gleam < 1 ? mix(-0.15, 1.45, smoothstep(0, 1, gleam)) : -1,
    fill: smoothstep(0, 1, fill),
    frameA: frameFor(a),
    frameB: frameFor(b),
  };
}

function current(): Shot {
  if (cut) {
    if (beats[cut.to].scene === "tower") dry = 1 - smoothstep(0.5, 1, cut.t);
    else if (cut.from.scene === "tower") dry = Math.max(dry, smoothstep(0, 0.2, cut.t));
    const s = shot(cut.from, beats[cut.to], smoothstep(0, 1, cut.t));
    if (stands(cut.from) && cut.from.scene !== "flat") {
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
  return shot(a, beats[i + 1] ?? a, moved(pos - i, beats[i + 1]));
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
  } else if (Math.abs(goal - pos) > (told ? 3.2 : 2.4)) {
    // A jump link: go straight there instead of through every scene between.
    cut = { from: { ...beats[Math.round(pos)] }, to: Math.round(goal), t: 0, secs: 1.5 };
  } else {
    const step = (goal - pos) * (1 - Math.exp(-dt * 6.5));
    const most = (told ? 2 : 1.5) * dt;
    pos += clamp(step, -most, most);
    if (Math.abs(goal - pos) < 0.0004) pos = goal;
    // Told on the spot, a scene that holds looks the same all the way: no need to wait for it.
    const i = Math.floor(pos);
    const next = beats[i + 1];
    if (next?.told && pos > i && pos - i < next.move[0]) pos = goal > pos ? Math.min(goal, i + next.move[0]) : Math.max(goal, i);
  }

  const ease = 1 - Math.exp(-dt * 5);
  pointer.x = mix(pointer.x, pointer.tx, ease);
  pointer.y = mix(pointer.y, pointer.ty, ease);
  pointer.pull = mix(pointer.pull, pointer.tpull, ease);
  const scrolled = window.scrollY / window.innerHeight;
  drift = told ? mix(drift, scrolled, ease) : 0;
  const settling =
    Math.abs(pointer.x - pointer.tx) + Math.abs(pointer.y - pointer.ty) + Math.abs(pointer.pull - pointer.tpull) > 0.002 ||
    (told && Math.abs(drift - scrolled) > 0.001);

  const s = current();
  const ambient = !paused && (s.a === "tower" || s.b === "tower");
  if (ambient) {
    rush = Math.max(0, rush - dt / 2.4);
    clock += dt * (1 + 15 * rush * rush);
  }
  const whole = s.t <= 0 ? s.a : s.t >= 1 ? s.b : null;
  if (whole !== gleamed) {
    gleamed = whole;
    if (whole && whole !== "flat" && FIGURES.has(whole)) gleam = 0;
  }
  gleam = Math.min(1, gleam + dt / 1.4);
  fill = clamp(fill + Math.sign(filling - fill) * (dt / 0.7));
  stage.draw(s);
  if (told) {
    speak(cut ? -1 : pos);
    clear();
  }
  count(cut ? goal : pos);
  if (!cut) shown = { ...beats[Math.round(pos)] };
  if (cut || pos !== goal || settling || ambient || gleam < 1 || fill !== filling) wake();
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
  if (!host) return;
  const rides = hung && stands(hung) && !holds(hung);
  host.style.transform = rides ? `translateY(${Math.round(hung!.settled - window.scrollY)}px)` : "";
}
function still() {
  if (!stage || !host || !beats.length) return;
  carry();
  count(Math.round(goal));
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
  facts = JSON.parse(json) as StageData;
  stage = await openStage(canvas, facts, palette());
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
  cast();
}

/** Is this page's story told on the spot, or down the page? The styles need to know as well. */
function tell(doc: Document): boolean {
  const yes = roomy.matches && root.dataset.stage !== "off" && !!doc.querySelector("[data-story]");
  doc.documentElement.toggleAttribute("data-told", yes);
  return yes;
}

/** Read the page: which scenes it has, in order. */
function cast() {
  told = tell(document);
  live?.removeAttribute("data-live");
  live = null;
  document.querySelectorAll("[data-under]").forEach((el) => el.removeAttribute("data-away"));
  beats = Array.from(document.querySelectorAll<HTMLElement>("[data-scene]")).flatMap((el) => {
    // Plain type wherever the story isn't told on the spot.
    if (!told && el.hasAttribute("data-coda")) return [];
    const spot: Beat = {
      el,
      scene: el.dataset.scene as SceneName,
      side: (el.dataset.side as Side) ?? "left",
      edge: 0,
      top: 0.41,
      left: 0,
      bottom: 1,
      over: el.hasAttribute("data-over"),
      told: told && !!el.closest("[data-story]"),
      waits: !!el.querySelector("[data-under]"),
      settled: 0,
      at: 0,
      move: [0.2, 0.8],
    };
    const takes = reduced.matches || root.dataset.stage === "off" ? [] : (el.dataset.takes?.split(" ") ?? []);
    if (!takes.length) return [spot];
    return takes.map((take, nth) => {
      const [scene, wait, move] = take.split(":");
      return {
        ...spot,
        scene: scene as SceneName,
        take: { nth, of: takes.length, wait: Number(wait), move: Number(move) },
        cue: nth ? undefined : Number(el.dataset.cue ?? 0.5),
      };
    });
  });
}

/** The window has changed too much for the way the page is told: start again from where the reader is. */
function recast() {
  cast();
  cut = null;
  measure();
  pos = goal;
  drawn = "";
  wake();
}

function bind() {
  page.abort();
  page = new AbortController();
  const { signal } = page;
  host = document.getElementById("stage");
  cast();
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

  // Words set in the wrong font end in the wrong place.
  document.fonts?.ready.then(() => signal.aborted || !beats.length || measure());
  // The words don't wait for the bars.
  if (told && !stage) {
    measure();
    window.addEventListener("scroll", () => stage || aim(), { passive: true, signal });
    window.addEventListener("resize", () => stage || measure(), { signal });
  }

  const start = () => {
    if (signal.aborted || !stage || !host) return;
    measure();
    drift = window.scrollY / window.innerHeight;
    const first = Math.round(goal);
    const opening = beats[first];
    if (!calm() && shown && shown.scene !== opening.scene) {
      // Arriving from another page: carry the bars over from the last scene.
      cut = { from: shown, to: first, t: 0, secs: 1.5 };
    } else if (!calm() && !shown && opening.scene === "money" && window.scrollY < window.innerHeight * 0.1) {
      // The first thing anyone sees: the figure, as type, turns out to be made of bars.
      const box = opening.el.querySelector("[data-figure] rect")?.getBoundingClientRect();
      const [w, h] = [host.clientWidth, host.clientHeight];
      typed = box && [box.left / w, box.top / h, box.width / w, box.height / h];
      if (typed) cut = { from: { ...opening, scene: "flat" }, to: first, t: -0.14, secs: 2.3 };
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
  for (const change of [reduced, roomy]) change.addEventListener("change", recast, { signal });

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

  // Getting in touch fills in the last figure.
  fill = filling = 0;
  document.querySelectorAll<HTMLElement>("[data-fill]").forEach((el) => {
    for (const [type, to] of [["pointerenter", 1], ["focusin", 1], ["pointerleave", 0], ["focusout", 0]] as const) {
      el.addEventListener(type, () => ((filling = to), wake()), { signal });
    }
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

document.addEventListener("astro:before-swap", (e) => {
  const next = (e as Event & { newDocument: Document }).newDocument;
  // The incoming page needs its shape before its scroll position is put back,
  // and should be there at once: not get there by way of everything above.
  tell(next);
  next.documentElement.style.scrollBehavior = "auto";
});
document.addEventListener("astro:page-load", () => {
  bind();
  setTimeout(() => root.style.removeProperty("scroll-behavior"), 100);
});
