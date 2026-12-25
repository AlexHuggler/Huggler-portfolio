/** GLSL for the stage. WebGL 2, no libraries. */
import { SWEEP } from "./formations";

const float = (n: number) => n.toFixed(1);

/**
 * Shared by the colour and shadow passes: works out where a bar is.
 *
 * Scene 0 (the tower) is computed here from the clock: bars fall out of a
 * loose cloud, line up, and join a stack that sinks as it grows. Every other
 * scene is read from the data texture built in formations.ts. Between two
 * scenes each bar leaves on its own beat, arcs across and settles, unless the
 * move means something: the home page's story has a move of its own for each
 * thing that happens in it (uMove, see MOVES in stage.ts).
 */
const PLACE = /* glsl */ `
uniform highp sampler2D uData;
uniform int uA, uB, uRows, uMove;
uniform float uT, uTime, uAspect;
uniform vec4 uPointer; // x, y (height = 2), strength, radius
uniform vec2 uToned;   // per scene: 1 drawn in ink and plain plates, 0 in metal
uniform float uTorch;  // how much the pointer gives away in this scene
uniform float uAnswer; // how far the open characters of a figure are filled in
uniform mat4 uCam;

const float PI = 3.14159265;
const float LAYERS = 210.0;
const float DOCK = 0.4;      // share of the tower's cycle a bar spends in the air
const float RISE = 18.4;     // height of a full cycle
const float TOP = 1.7;
const float SPECK = 0.12;    // a bar smaller than this looks like dust, so it isn't drawn

struct Bar { vec3 p; vec4 q; float len, metal, ao, order, scale, loose, toned, shy; };

float rnd(uint n) {
  n = (n ^ 61u) ^ (n >> 16u);
  n *= 9u; n ^= n >> 4u; n *= 0x27d4eb2du; n ^= n >> 15u;
  return float(n & 0xffffffu) / 16777215.0;
}
vec3 rnd3(int id, uint salt) {
  uint n = uint(id) * 3u + salt * 104729u;
  return vec3(rnd(n), rnd(n + 1u), rnd(n + 2u));
}
vec4 turn(vec3 axis, float a) { return vec4(normalize(axis) * sin(a * 0.5), cos(a * 0.5)); }
vec4 qmul(vec4 a, vec4 b) {
  return vec4(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz));
}
vec4 blend(vec4 a, vec4 b, float t) { return normalize(mix(a, dot(a, b) < 0.0 ? -b : b, t)); }
vec4 qmat(mat3 m) {
  float t = m[0][0] + m[1][1] + m[2][2];
  vec4 q = t > 0.0
    ? vec4(m[1][2] - m[2][1], m[2][0] - m[0][2], m[0][1] - m[1][0], 1.0 + t)
    : m[0][0] > m[1][1] && m[0][0] > m[2][2]
      ? vec4(1.0 + m[0][0] - m[1][1] - m[2][2], m[0][1] + m[1][0], m[0][2] + m[2][0], m[1][2] - m[2][1])
      : m[1][1] > m[2][2]
        ? vec4(m[1][0] + m[0][1], 1.0 + m[1][1] - m[0][0] - m[2][2], m[2][1] + m[1][2], m[2][0] - m[0][2])
        : vec4(m[2][0] + m[0][2], m[2][1] + m[1][2], 1.0 + m[2][2] - m[0][0] - m[1][1], m[0][1] - m[1][0]);
  return normalize(q);
}
vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }

Bar stored(int scene, int id) {
  ivec2 at = ivec2(id % 128, (scene * uRows + id / 128) * 3);
  vec4 a = texelFetch(uData, at, 0);
  vec4 q = texelFetch(uData, at + ivec2(0, 1), 0);
  vec4 m = texelFetch(uData, at + ivec2(0, 2), 0);
  return Bar(a.xyz, q, a.w, m.x, abs(m.y), m.z, m.w, 0.0, 1.0, step(m.y, -0.001));
}

Bar tower(int id) {
  int slot = id % 24;
  int layer = id / 24;
  vec3 r = rnd3(id, 1u);
  vec3 s = rnd3(id, 2u);
  float ph = fract(float(layer) / LAYERS + uTime / 96.0);
  float lag = r.x * 0.1;
  float a = clamp((ph - lag) / (DOCK - 0.01 - lag), 0.0, 1.0); // 0 far out, 1 in place
  float far = 1.0 - a;
  float wild = 1.0 - smoothstep(0.2, 0.96, a);

  bool odd = layer % 2 == 1;
  vec2 cell = vec2(float(slot % 3) - 1.0, float(slot / 3) - 3.5) * vec2(1.02, 0.3825);
  vec3 p = vec3(odd ? cell.y : cell.x, TOP - (ph - DOCK) * RISE, odd ? cell.x : cell.y);
  vec4 home = odd ? vec4(0.0, 0.70710678, 0.0, 0.70710678) : vec4(0.0, 0.0, 0.0, 1.0);

  // Three streams wind in and tighten as they reach the stack. Far out they
  // are scattered plates; close in they overlap like scales.
  int k = id % 3;
  // Bearing, reach and climb of each stream: one crosses the page from the
  // left, one comes in from the right, one drops from behind.
  float from = k == 0 ? 2.50 : k == 1 ? -0.42 : 4.25;
  float reach = (k == 0 ? 19.0 : k == 1 ? 11.0 : 10.0) * pow(far, 1.15);
  float climb = k == 0 ? 4.5 * smoothstep(0.0, 0.42, far) + 0.9 * far : k == 1 ? 3.4 * far : 7.5 * far;
  float th = from + 2.3 * a * a;
  vec3 out1 = vec3(cos(th), 0.0, sin(th));
  vec3 along = normalize(-out1 + vec3(-sin(th), 0.0, cos(th)) * (0.3 + a) - vec3(0.0, 0.35, 0.0));
  float roll = float(k - 1) * 0.6 + 0.35 + far * 1.4;
  vec3 side = normalize(cross(along, vec3(0.0, 1.0, 0.0)));
  vec3 lift = cross(side, along);
  vec3 across = side * cos(roll) + lift * sin(roll);
  float lane = (r.y - 0.5) * mix(1.6, 3.0, far);
  vec3 way = out1 * reach + vec3(0.0, TOP + climb, 0.0) + across * lane;
  way += (vec3(r.z, s.x, s.y) - 0.5) * vec3(4.0, 3.2, 4.0) * pow(far, 1.5);
  way += 0.16 * wild * sin(uTime * (0.25 + s * 0.4) + r * 40.0);
  p = mix(p, way, wild);

  // Long side across the stream, each plate tipped up on the one ahead.
  vec3 face = normalize(cross(across, along));
  mat3 b3 = mat3(across, face, cross(across, face));
  vec4 flow = qmat(b3);
  flow = qmul(flow, turn(vec3(1.0, 0.0, 0.0), 0.3));
  vec4 loose = qmul(flow, turn(s - 0.5, (r.x - 0.5) * 14.0 * pow(far, 2.6) + uTime * (s.z - 0.5) * 0.5 * far * far));
  vec4 q = blend(loose, home, smoothstep(0.72, 0.985, a));

  // Plain in the air; it turns to ink as it takes its place.
  float metal = 1.0 + smoothstep(DOCK - 0.03, DOCK + 0.04, ph + (r.y - 0.5) * 0.06);
  float scale = smoothstep(0.0, 0.09, ph) * (1.0 - smoothstep(0.97, 1.0, ph));
  return Bar(p, q, 1.0, metal, 1.0, r.z, scale, 1.0 - smoothstep(0.75, 1.0, a), 1.0, 0.0);
}

Bar bar(int scene, int id) {
  if (scene == 0) return tower(id);
  return stored(scene, id);
}

/** How far along a bar is, when each one takes a share of the move and leaves in its turn. */
float leg(float order, float share) { return clamp((uT - order * (1.0 - share)) / share, 0.0, 1.0); }
float eased(float k) { return k * k * k * (k * (k * 6.0 - 15.0) + 10.0); }
float hop(float k) { return k > 0.0 && k < 1.0 ? 4.0 * k * (1.0 - k) : 0.0; }
const vec3 X = vec3(1.0, 0.0, 0.0), Y = vec3(0.0, 1.0, 0.0), Z = vec3(0.0, 0.0, 1.0);

/** Any scene to any other: leave on your own beat, arc across, settle. */
Bar flight(Bar A, Bar B, vec3 r) {
  Bar o = A;
  // Bars a scene doesn't use arrive from, or leave to, just below their neighbours.
  if (A.scale < 0.01) { A.p = B.p + r * 3.0 - vec3(0.0, 4.5, 0.0); A.q = B.q; A.metal = B.metal; A.toned = B.toned; A.len = B.len; }
  if (B.scale < 0.01) { B.p = A.p + r * 5.0 - vec3(0.0, 6.0, 0.0); B.metal = A.metal; B.toned = A.toned; B.len = A.len; }
  float k = eased(clamp(uT * 1.6 - B.order * 0.6, 0.0, 1.0));
  float air = sin(PI * k);
  float d = length(B.p - A.p);
  o.p = mix(A.p, B.p, k) + air * (r * vec3(0.5, 0.3, 0.5) * d * 0.6 + vec3(0.0, d * 0.08, 0.0));
  o.q = blend(A.q, B.q, k);
  o.q = qmul(turn(r + 0.01, air * r.x * 5.0), o.q);
  o.len = mix(A.len, B.len, k);
  float landed = smoothstep(0.25, 0.9, k);
  o.metal = mix(A.metal, B.metal, landed);
  o.toned = mix(A.toned, B.toned, landed);
  o.ao = mix(A.ao, B.ao, k);
  o.scale = mix(A.scale, B.scale, B.scale < A.scale ? smoothstep(0.0, 0.7, k) : smoothstep(0.1, 0.8, k));
  o.loose = mix(A.loose, B.loose, k);
  o.shy = mix(A.shy, B.shy, k);
  return o;
}

/** The figure turns out to be made of bars: every row is drawn out and pushed home. */
Bar unpack(Bar A, Bar B, vec3 r) {
  Bar o = B;
  float drawn = sin(PI * eased(leg(B.order, 0.46)));
  float way = mod(floor(B.p.y / 0.0876), 2.0) * 2.0 - 1.0; // every other row goes the other way
  o.p += drawn * vec3(way * (0.14 + 0.36 * abs(r.x)), 0.0, 0.8 * r.y);
  o.q = qmul(turn(Y, drawn * way * 0.12), B.q);
  return o;
}

/** The figure falls apart. Its pieces land among plates that all look the same. */
Bar fall(Bar A, Bar B, vec3 r, vec3 s) {
  Bar o = B;
  if (A.scale < 0.01) {
    // The rest of the crowd lays itself down around it, plate by plate, face up.
    float k = leg(B.order, 0.24);
    float down = 1.0 - pow(1.0 - k, 3.0);
    o.q = qmul(B.q, turn(X, (1.0 - down) * 1.1));
    o.p.y += (1.0 - down) * 0.16;
    o.len = mix(0.02, B.len, smoothstep(0.0, 0.6, k));
    o.scale = B.scale * step(0.0001, k);
    o.shy *= smoothstep(0.8, 1.0, k); // nothing to give away until it lies still
    return o;
  }
  float k = leg(B.order, 0.56);
  const float DOWN = 0.46; // the share of its time a piece spends falling
  float f = min(k / DOWN, 1.0);
  float drop = A.p.y - B.p.y;
  o.p.y = mix(A.p.y, B.p.y, f * f)
    + drop * (0.5 + r.x) * (0.2 * hop((k - DOWN) / 0.3) + 0.05 * hop((k - DOWN - 0.3) / 0.16));
  float slide = 1.0 - pow(1.0 - k, 2.4);
  o.p.xz = mix(A.p.xz, B.p.xz, slide);
  // It tumbles in the air and lies flat once it is down: whole turns, so it
  // neither jumps when it lets go nor when it comes to rest.
  float turns = (s.x < 0.35 ? 2.0 : 1.0) * (r.y < 0.0 ? -1.0 : 1.0);
  o.q = qmul(turn(vec3(r.z * 0.8, r.x * 0.3, 0.5 + s.y), turns * 2.0 * PI * smoothstep(0.0, 0.86, k)), blend(A.q, B.q, k));
  o.len = mix(A.len, B.len, smoothstep(0.1, 0.8, k));
  o.metal = mix(A.metal, B.metal, smoothstep(0.12, 0.7, k));
  o.ao = mix(A.ao, B.ao, k);
  o.shy *= smoothstep(0.9, 1.0, k);
  return o;
}

/** A line of light crosses the crowd, and whoever has something to hide stands up. */
Bar search(Bar A, Bar B, vec3 r) {
  Bar o = A;
  float d = mix(${float(SWEEP[0])}, ${float(SWEEP[1])}, uT) - A.p.x - A.p.z * 0.12;
  if (A.shy > 0.5) {
    float k = clamp((d + r.x * 1.6) / 7.0, 0.0, 1.0);
    float over = 1.0 + 2.2 * pow(k - 1.0, 3.0) + 1.2 * pow(k - 1.0, 2.0); // past upright, and back
    k = clamp(k * 1.6, 0.0, 1.0);
    o.p = mix(A.p, B.p, over);
    o.q = normalize(mix(A.q, dot(A.q, B.q) < 0.0 ? -B.q : B.q, over));
    o.metal = mix(A.metal, B.metal, smoothstep(0.05, 0.5, k));
    o.ao = mix(A.ao, B.ao, k);
    o.shy = 1.0 - k;
  }
  float crest = exp(-d * d / 1.3);
  o.p.y += crest * 0.2;
  o.q = qmul(turn(Z, -d * crest * 0.34), o.q);
  o.metal = max(o.metal, 1.0 + crest * 0.8);
  return o;
}

/** They come together into the count of them. Nobody else moves. */
Bar gather(Bar A, Bar B, vec3 r) {
  float d = length(B.p - A.p);
  if (d < 0.001) return B;
  Bar o = B;
  float k = eased(leg(B.order, 0.5));
  float air = sin(PI * k);
  o.p = mix(A.p, B.p, k) + air * vec3(r.x * 1.4, 0.8 + d * 0.09 + r.y, r.z * 1.4);
  o.q = qmul(turn(r + 0.01, air * r.x * 3.0), blend(A.q, B.q, smoothstep(0.15, 0.95, k)));
  o.len = mix(A.len, B.len, k);
  o.ao = mix(A.ao, B.ao, k);
  return o;
}

/** The crowd folds away, and some of the bars stack up as days of work. */
Bar stack(Bar A, Bar B, vec3 r) {
  Bar o = B;
  if (B.scale < 0.01) {
    float k = leg(B.order, 0.3);
    float away = k * k;
    o = A;
    if (A.metal > 1.5) o.p += away * vec3(r.x * 2.0, -1.0, 2.0 + r.z * 2.0);
    o.q = qmul(A.q, turn(X, -away * 2.2));
    o.scale = A.scale * (1.0 - smoothstep(0.45, 1.0, k));
    o.metal = mix(A.metal, 1.0, smoothstep(0.0, 0.6, k));
    return o;
  }
  float k = eased(leg(0.25 + B.order * 0.75, 0.48));
  float d = length(B.p - A.p);
  float air = sin(PI * k);
  o.p = mix(A.p, B.p, k) + air * vec3(r.x, min(d, 1.0) * (1.0 + d * 0.06), r.z);
  o.q = qmul(turn(r + 0.01, air * r.x * 2.4 * min(d, 1.0)), blend(A.q, B.q, k));
  o.len = mix(A.len, B.len, k);
  o.scale = mix(A.scale, B.scale, k);
  o.metal = mix(A.metal, B.metal, k);
  o.ao = mix(A.ao, B.ao, k);
  return o;
}

/** The hours lift off, one by one, and are gone. */
Bar lift(Bar A, Bar B, vec3 r) {
  Bar o = A;
  float k = leg(B.order, 0.3);
  float up = k * k;
  o.p = mix(A.p, B.p, vec3(up, 1.0 - pow(1.0 - k, 1.6), up));
  o.q = blend(A.q, B.q, up);
  o.scale = mix(A.scale, B.scale, smoothstep(0.3, 1.0, k));
  return o;
}

Bar place(int id) {
  Bar A = bar(uA, id);
  A.toned = uToned.x;
  Bar o = A;
  if (uA != uB && uT > 0.0) {
    Bar B = bar(uB, id);
    B.toned = uToned.y;
    vec3 r = rnd3(id, 3u) - 0.5;
    if (uMove == 1) o = unpack(A, B, r);
    else if (uMove == 2) o = fall(A, B, r, rnd3(id, 4u));
    else if (uMove == 3) o = search(A, B, r);
    else if (uMove == 4) o = gather(A, B, r);
    else if (uMove == 5) o = stack(A, B, r);
    else if (uMove == 6) o = lift(A, B, r);
    else o = flight(A, B, r);
  }
  // Near the pointer, loose bars line up and turn to ink, and the ones with
  // something to hide give themselves away.
  vec4 c = uCam * vec4(o.p, 1.0);
  float near = distance(c.xy / c.w * vec2(uAspect, 1.0), uPointer.xy);
  float pull = uPointer.z * smoothstep(uPointer.w, uPointer.w * 0.25, near) * o.loose;
  o.q = blend(o.q, vec4(0.0, 0.0, 0.0, 1.0), pull);
  float tip = uTorch * uPointer.z * smoothstep(uPointer.w * 0.7, uPointer.w * 0.1, near) * o.shy;
  o.p.y += tip * 0.34;
  o.q = qmul(turn(X, tip * 1.25), o.q);
  float filled = step(0.001, uAnswer) * smoothstep(0.0, 0.4, uAnswer * 1.4 - (o.p.x / 14.0 + 0.5)) * o.shy;
  o.metal = mix(o.metal, 2.0, max(pull, max(tip, filled)));
  return o;
}

vec3 local(Bar b, vec3 v) {
  v.x += sign(v.x) * (b.len - 1.0) * 0.5; // stretch the middle, keep the bevels
  return v * b.scale;
}
`;

export const BAR_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNor;
${PLACE}
out vec3 vW, vN;
out float vMetal, vToned, vAo, vSide;
flat out float vGrain, vBevel;
void main() {
  Bar b = place(gl_InstanceID);
  vec3 v = local(b, aPos);
  vW = spin(b.q, v) + b.p;
  // Bend the normals a touch outward so every face carries a gradient, like
  // pressed metal, instead of one flat tone.
  vec3 bent = aNor + (1.0 - abs(aNor)) * aPos / vec3(0.5, 0.035, 0.19) * vec3(0.09, 0.16, 0.13);
  vN = spin(b.q, normalize(bent));
  vMetal = b.metal;
  vToned = b.toned;
  vAo = b.ao;
  vSide = aPos.y / 0.07 + 0.5;
  vGrain = rnd(uint(gl_InstanceID) + 9001u);
  vBevel = 1.0 - step(0.9, max(abs(aNor.x), max(abs(aNor.y), abs(aNor.z))));
  gl_Position = b.scale < SPECK ? vec4(2.0, 2.0, 2.0, 1.0) : uCam * vec4(vW, 1.0);
}`;

export const SHADOW_VERT = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec3 aPos;
${PLACE}
uniform mat4 uSun;
void main() {
  Bar b = place(gl_InstanceID);
  gl_Position = b.scale < SPECK ? vec4(2.0, 2.0, 2.0, 1.0) : uSun * vec4(spin(b.q, local(b, aPos)) + b.p, 1.0);
}`;

export const SHADOW_FRAG = /* glsl */ `#version 300 es
precision mediump float;
void main() {}`;

/** Soft shadow lookup shared by the bars and the floor. */
const SHADE = /* glsl */ `
uniform highp sampler2DShadow uShadow;
uniform mat4 uSun;
const vec2 DISC[12] = vec2[](
  vec2(-0.326, -0.406), vec2(-0.840, -0.074), vec2(-0.696, 0.457), vec2(-0.203, 0.621),
  vec2(0.962, -0.195), vec2(0.473, -0.480), vec2(0.519, 0.767), vec2(0.185, -0.893),
  vec2(0.507, 0.064), vec2(0.896, 0.412), vec2(-0.322, -0.933), vec2(-0.792, -0.598));
float lit(vec3 w, float spread, float bias) {
  vec4 s = uSun * vec4(w, 1.0);
  vec3 c = s.xyz * 0.5 + 0.5;
  if (any(lessThan(c, vec3(0.0))) || any(greaterThan(c, vec3(1.0)))) return 1.0;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  float t = 0.0;
  for (int i = 0; i < 12; i++) t += texture(uShadow, vec3(c.xy + m * DISC[i] * spread, c.z - bias));
  return t / 12.0;
}
`;

/**
 * Bars under studio lights. The studio is a function, not an image: a soft
 * overhead key, a tall strip on the left, a rim behind and a fill beside the
 * camera, each blurred by the bar's roughness. It turns with the camera, so every scene is
 * lit the way a product shot is.
 */
export const BAR_FRAG = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
in vec3 vW, vN;
in float vMetal, vToned, vAo, vSide;
flat in float vGrain, vBevel;
${SHADE}
uniform vec3 uEye;
uniform vec2 uTurn;       // cos, sin of the camera's bearing
uniform vec3 uMetal[3];   // bronze, silver, gold (linear)
uniform vec3 uSky, uGround, uHorizon, uKey, uStrip, uRim, uFill;
uniform vec4 uFade;       // fog start, fog end, floor fade bottom, floor fade top
uniform vec4 uMask;       // fade in between x and y, out between z and w (0..1 of width)
uniform vec4 uRoom;       // fade in between x and y, out between z and w (pixels up): words are below and above
uniform float uWide;      // canvas width in pixels
uniform vec3 uPlain, uInk; // the two tones every other scene is drawn in
uniform float uGlint;     // where across the canvas a passing highlight is (0..1)
out vec4 frag;

float panel(vec3 r, vec3 l, vec3 u, vec2 size, float soft) {
  vec3 v = cross(l, u);
  float d = dot(r, l);
  if (d <= 0.02) return 0.0;
  vec2 p = abs(vec2(dot(r, u), dot(r, v)) / d);
  vec2 e = 1.0 - smoothstep(size - soft, size + soft, p);
  return e.x * e.y * (size.x * size.y) / ((size.x + soft * 0.45) * (size.y + soft * 0.45));
}

// Khronos PBR Neutral tone mapping: keeps gold gold instead of drifting to yellow.
vec3 neutral(vec3 c) {
  float x = min(c.r, min(c.g, c.b));
  c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max(c.r, max(c.g, c.b));
  if (peak < 0.76) return c;
  float top = 1.0 - 0.0576 / (peak + 0.24 - 0.76);
  c *= top / peak;
  return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
}

void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(uEye - vW);
  float rough = mix(0.3 + (vGrain - 0.5) * 0.12, 0.33 + (vGrain - 0.5) * 0.04, vToned);
  // A whisper of unevenness, so a flat face never reads as a flat fill.
  n = normalize(n + (vec3(fract(vGrain * 7.0), fract(vGrain * 13.0), fract(vGrain * 29.0)) - 0.5) * mix(0.15, 0.05, vToned));
  vec3 r = reflect(-v, n);
  mat2 t = mat2(uTurn.x, uTurn.y, -uTurn.y, uTurn.x);
  r.xz = t * r.xz;
  vec3 m = n;
  m.xz = t * m.xz;

  float soft = 0.06 + rough * 0.9;
  float up = smoothstep(-0.25 - rough * 0.5, 0.45 + rough * 0.4, r.y);
  vec3 ambient = mix(uGround, uSky, up) + uHorizon * exp(-r.y * r.y / (0.02 + rough * 0.16)) * (0.55 - 0.45 * r.z);
  // Ink is satin and shows a little of the room: light boards standing around it, dark gaps between.
  float bearing = abs(atan(r.x, r.z));
  float blur = 0.03 + rough * 0.35;
  float boards = smoothstep(0.16 - blur, 0.16 + blur, bearing) * (1.0 - smoothstep(0.5 - blur, 0.5 + blur, bearing))
    + 0.9 * smoothstep(0.68 - blur, 0.68 + blur, bearing) * (1.0 - smoothstep(0.8 - blur, 0.8 + blur, bearing))
    + 0.6 * smoothstep(1.0 - blur, 1.0 + blur, bearing) * (1.0 - smoothstep(1.35 - blur, 1.35 + blur, bearing));
  boards *= 1.0 - smoothstep(0.25, 0.8, abs(r.y));
  ambient = mix(ambient, ambient * 0.75 + uKey * (0.02 + boards * 0.45), vToned);
  vec3 key = uKey * panel(r, normalize(vec3(-0.34, 0.86, 0.38)), normalize(vec3(0.93, 0.36, 0.0)), vec2(0.62, 0.5), soft);
  vec3 side = uStrip * panel(r, normalize(vec3(-0.9, 0.12, 0.42)), vec3(0.0, 1.0, 0.0), vec2(1.3, 0.16), soft)
    + uRim * panel(r, normalize(vec3(0.78, 0.2, -0.6)), vec3(0.0, 1.0, 0.0), vec2(1.1, 0.34), soft)
    + uFill * panel(r, normalize(vec3(-0.2, 0.34, 0.92)), normalize(vec3(0.98, 0.0, 0.21)), vec2(1.0, 0.62), soft);

  float sun = lit(vW + vN * 0.05, 0.0035, 0.0012);
  // Edge shading fades once a bar is thinner than a pixel, or stacks would shimmer.
  float fine = 1.0 - smoothstep(0.35, 1.1, fwidth(vSide));
  float open = vAo * mix(0.84, mix(mix(0.62, 0.46, vToned), 1.0, smoothstep(-0.1, mix(0.9, 0.55, vToned), vSide)), fine);

  float g = clamp(vMetal, 0.0, 2.0);
  vec3 f0 = g < 1.0 ? mix(uMetal[0], uMetal[1], g) : mix(uMetal[1], uMetal[2], g - 1.0);
  float inky = smoothstep(1.0, 2.0, g);
  f0 = mix(f0, mix(uPlain, uInk, inky), vToned);
  f0 *= 0.88 + 0.24 * vGrain;
  float edge = pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 f = f0 + (max(vec3(1.0 - rough), f0) - f0) * edge;

  vec3 c = f * (ambient * open * mix(0.5, 1.0, sun) + key * sun + side * mix(0.35, 1.0, sun) * open);
  // A little body colour keeps shadowed metal from going black.
  vec3 around = mix(uGround, uSky, m.y * 0.5 + 0.5);
  float lamp = max(dot(m, normalize(vec3(-0.34, 0.86, 0.38))), 0.0);
  float front = max(dot(m, normalize(vec3(-0.2, 0.34, 0.92))), 0.0);
  c += f0 * around * 0.22 * open * mix(0.45, 1.0, sun);
  c += f0 * uKey * lamp * 0.05 * sun;
  // Satin has more of it: it scatters light as well as mirroring it.
  c += f0 * (around * 0.2 + uKey * lamp * 0.1 * sun + uFill * front * 0.12) * mix(open, 1.0, 0.2) * vToned;

  c += f0 * smoothstep(1.4, 2.0, g) * 0.07; // the bars that matter hold a little light of their own
  float across = gl_FragCoord.x / uWide;
  float pass = (across + gl_FragCoord.y / uWide * 0.35 - uGlint) / 0.045;
  c += (f0 * 0.55 + 0.08) * exp(-pass * pass) * vToned * open;

  // Light that bounces between the bars picks up their colour twice, so the darks keep some of it.
  float bright = smoothstep(0.0, 0.55, max(c.r, max(c.g, c.b)));
  c *= mix(vec3(1.0), f0 / max(f0.r, max(f0.g, f0.b)), 0.5 * vToned * (1.0 - bright));

  // The upper edges of each bar catch the lamp. It hangs above, so there is a
  // little less light toward the floor.
  c += uKey * (0.09 + f0 * 0.3) * vToned * vBevel * smoothstep(0.35, 0.8, n.y) * sun;
  c *= mix(1.0, mix(0.7, 1.15, smoothstep(0.0, 4.0, vW.y)), vToned * inky);

  c = neutral(c);
  c = mix(c * 12.92, 1.055 * pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));

  float a = 1.0 - smoothstep(uFade.x, uFade.y, distance(uEye, vW));
  a *= smoothstep(uFade.z, uFade.w, vW.y);
  a *= smoothstep(uMask.x, uMask.y, across) * (1.0 - smoothstep(uMask.z, uMask.w, across));
  a *= smoothstep(uRoom.x, uRoom.y, gl_FragCoord.y) * (1.0 - smoothstep(uRoom.z, uRoom.w, gl_FragCoord.y));
  frag = vec4(c * a, a);
}`;

export const FLOOR_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uCam;
uniform vec4 uFloor; // y, strength, radius, softness
out vec3 vW;
void main() {
  vW = vec3(aPos.x * uFloor.z, uFloor.x, aPos.y * uFloor.z);
  gl_Position = uCam * vec4(vW, 1.0);
}`;

/** The floor is invisible; only the shadow that falls on it is drawn. */
export const FLOOR_FRAG = /* glsl */ `#version 300 es
precision highp float;
in vec3 vW;
${SHADE}
uniform vec4 uFloor;
uniform vec3 uShadowColor;
uniform vec4 uMask;
uniform vec4 uRoom;
uniform float uWide;
out vec4 frag;
void main() {
  float d = length(vW.xz) / uFloor.z;
  float a = (1.0 - lit(vW, uFloor.w, 0.002)) * uFloor.y * (1.0 - smoothstep(0.45, 0.95, d));
  float x = gl_FragCoord.x / uWide;
  a *= smoothstep(uMask.x, uMask.y, x) * (1.0 - smoothstep(uMask.z, uMask.w, x));
  a *= smoothstep(uRoom.x, uRoom.y, gl_FragCoord.y) * (1.0 - smoothstep(uRoom.z, uRoom.w, gl_FragCoord.y));
  frag = vec4(uShadowColor * a, a);
}`;
