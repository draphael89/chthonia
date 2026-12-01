// WebGL2 renderer. Everything runs at a fixed internal resolution, then a whole-number upscale:
//   1. gbuffer   baked layer + y-sorted sprites -> albedo/coverage, height/emissive/normal,
//                and aux (specular, material, shadow id, gloss)
//   2. occluders a ground-space height map of everything that can block light: the room's
//                baked casters plus one ellipse per moving actor
//   3. light     ambient + a cool fill + point lights (normal-mapped, with height, shadowed by
//                marching the occluder map) + specular + water + ground mist + flame glow
//   4. snap      lit colour -> palette through the 64^3 lookup table, Bayer dither anchored
//                to world pixels so it never crawls when the camera moves
//   5. overlay   colours that must not pass through the snap (the reserved danger hue, UI)
//   6. present   integer scale to the canvas, letterboxed, with a fade
// Debug views swap what pass 3 writes and skip the snap. Every effect has a flag in `fx`, so
// any one of them can be switched off for a blind comparison (?fx=-shadows).
// Animated effects take `time` from the simulation tick, never the wall clock.

import { PALETTE, buildLut, LUT_SIZE, LIGHTING, RAMPS } from './palette.js';

export const DEFAULT_VIEW = { w: 384, h: 216 };
export const VIEWS = ['final', 'lit', 'albedo', 'normal', 'height', 'emissive', 'light', 'occluders', 'shadow'];
export const MAX_LIGHTS = 24;
export const FX = ['shadows', 'ao', 'fill', 'spec', 'water', 'mist', 'glow', 'vignette', 'rim'];

/**
 * Per-room lighting mood profiles (see docs/OVERHAUL_SPEC.md section 3.2).
 * render(f) resolves f.mood as defaults; explicit f.ambient, f.fill, and f.mist always override.
 */
export const ROOM_MOODS = {
  bardo_sanctuary: {
    ambient: [0.38, 0.42, 0.56],
    fill: { dir: [-0.25, -0.45, 0.85], color: [0.16, 0.19, 0.28] },
    mist: { amount: 0.22, top: 10, color: [0.56, 0.62, 0.72] },
  },
  near_bank: {
    ambient: [0.30, 0.35, 0.50],
    fill: { dir: [-0.35, -0.55, 0.76], color: [0.11, 0.17, 0.25] },
    mist: { amount: 0.30, top: 9, color: [0.42, 0.52, 0.60] },
  },
  reed_shoals: {
    ambient: [0.27, 0.35, 0.54],
    fill: { dir: [-0.40, -0.50, 0.76], color: [0.13, 0.20, 0.31] },
    mist: { amount: 0.42, top: 11, color: [0.38, 0.52, 0.64] },
  },
  basalt_cairn: {
    ambient: [0.24, 0.27, 0.42],
    fill: { dir: [-0.20, -0.65, 0.73], color: [0.12, 0.14, 0.22] },
    mist: { amount: 0.20, top: 8, color: [0.36, 0.40, 0.52] },
  },
  kin_fire: {
    ambient: [0.34, 0.34, 0.44],
    fill: { dir: [-0.30, -0.45, 0.84], color: [0.16, 0.14, 0.18] },
    mist: { amount: 0.24, top: 9, color: [0.48, 0.46, 0.50] },
  },
  obsidian_spit: {
    ambient: [0.23, 0.29, 0.46],
    fill: { dir: [-0.45, -0.55, 0.70], color: [0.16, 0.21, 0.30] },
    mist: { amount: 0.34, top: 10, color: [0.44, 0.52, 0.62] },
  },
  boss_ford: {
    ambient: [0.25, 0.38, 0.47],
    fill: { dir: [-0.30, -0.60, 0.74], color: [0.12, 0.23, 0.27] },
    mist: { amount: 0.46, top: 12, color: [0.34, 0.54, 0.56] },
  },
};
/** occluder map margin around the view, so casters just off screen still shadow what is on it */
const OCC_MARGIN = 48;
const VIEW_CODE = { final: 0, lit: 0, albedo: 1, normal: 2, height: 3, emissive: 4, light: 5, occluders: 6, shadow: 7 };

const VS = `#version 300 es
uniform vec4 u_rect;    // x, y, w, h in target pixels, origin top-left
uniform vec2 u_target;
void main() {
  vec2 c[6] = vec2[6](vec2(0,0), vec2(1,0), vec2(0,1), vec2(0,1), vec2(1,0), vec2(1,1));
  vec2 p = u_rect.xy + c[gl_VertexID] * u_rect.zw;
  gl_Position = vec4(p.x / u_target.x * 2.0 - 1.0, 1.0 - p.y / u_target.y * 2.0, 0.0, 1.0);
}`;

const FS_GBUFFER = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_color, u_data, u_aux, u_extra, u_layerAux;
uniform ivec2 u_origin, u_size, u_cam, u_layerSize;
uniform int u_th, u_id, u_baseY, u_reflect;
uniform bool u_hasExtra;
uniform float u_sway, u_time, u_flash, u_stand;
layout(location = 0) out vec4 o_color;
layout(location = 1) out vec4 o_data;
layout(location = 2) out vec4 o_aux;
layout(location = 3) out vec4 o_extra;
void main() {
  ivec2 screen = ivec2(int(gl_FragCoord.x), u_th - 1 - int(gl_FragCoord.y));
  ivec2 world = screen + u_cam;
  ivec2 local = world - u_origin;
  if (local.y < 0 || local.y >= u_size.y || ((u_sway <= 0.0) && (local.x < 0 || local.x >= u_size.x))) discard;
  if (u_reflect == 1) {
    // a mirror image in the water: upside down, shifted in coherent 2px scanline bands
    local.y = u_size.y - 1 - local.y;
    float bandY = floor(float(world.y) * 0.5);
    local.x += int(round(sin(bandY * 1.45 + u_time * 2.1) * 1.1));
    if (local.x < 0 || local.x >= u_size.x) discard;
  }
  if (u_sway > 0.0) {
    // wind: stepped in 3px height bands so stems sway cohesively without shearing 1px crumbs
    float hgt = floor(max(0.0, float(u_baseY - local.y)) / 3.0) * 3.0;
    if (hgt >= 3.0) {
      float lean = (sin(u_time * 1.7 + float(u_origin.x) * 0.09) * 0.6 + 0.6) * u_sway * hgt / 11.0;
      local.x -= int(round(lean));
      if (local.x < 0 || local.x >= u_size.x) discard;
    }
  }
  if (local.x < 0 || local.x >= u_size.x) discard;
  vec4 c = texelFetch(u_color, local, 0);
  if (c.a < 0.5) discard;
  vec4 d = texelFetch(u_data, local, 0);
  if (u_reflect == 1) {
    // only where there is water under it, with calm horizontal gaps: broken reflection, darker and colder
    if (any(lessThan(world, ivec2(0))) || any(greaterThanEqual(world, u_layerSize))) discard;
    vec4 la = texelFetch(u_layerAux, world, 0);
    if (int(la.g * 255.0 + 0.5) != 1) discard;
    if (((world.y + int(u_time * 1.5)) % 4) == 0) discard;
    o_color = vec4(c.rgb * vec3(0.42, 0.52, 0.66), 1.0);
    o_data = vec4(0.0, d.g * 0.48, 0.5, 0.5);
    o_aux = vec4(la.r, la.g, 0.0, la.a);
    o_extra = vec4(0.502, 0.502, 0.0, 0.0);
    return;
  }
  // a struck thing goes white for a few ticks: the oldest way to say a hit landed
  // (a negative flash dims toward black instead: the blink of someone who cannot be hit just now)
  o_color = vec4(mix(c.rgb, u_flash >= 0.0 ? vec3(1.0) : vec3(0.0), abs(u_flash)), 1.0);
  // (the flash glows a little, not fully: a struck body goes white inside its own outline, without a halo that hides it)
  o_data = vec4(d.r, max(d.g, max(u_flash, 0.0) * 0.15), d.b, d.a);
  vec4 a = texelFetch(u_aux, local, 0);
  o_aux = vec4(a.r, a.g, float(u_id) / 255.0, a.a);
  // blue of the fourth target: 1 where something stands (a sprite), 0 on the ground and whatever lies flat on it
  vec4 ex = u_hasExtra ? texelFetch(u_extra, local, 0) : vec4(0.502, 0.502, 0.0, 0.0);
  o_extra = vec4(ex.rg, u_stand, ex.a);
}`;

// Occluders. Static ones come from the room's baked map (r = height, g = id); a moving actor
// is one ellipse. Target pixel (x, y) is ground position (x - margin + cam.x, y - margin + cam.y).
const FS_OCC_LAYER = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_occ;
uniform ivec2 u_cam, u_size;
uniform int u_th, u_margin;
out vec4 o;
void main() {
  ivec2 t = ivec2(int(gl_FragCoord.x), u_th - 1 - int(gl_FragCoord.y));
  ivec2 w = t - ivec2(u_margin) + u_cam;
  if (any(lessThan(w, ivec2(0))) || any(greaterThanEqual(w, u_size))) { o = vec4(0.0); return; }
  o = texelFetch(u_occ, w, 0);
}`;
const FS_OCC_ELLIPSE = `#version 300 es
precision highp float; precision highp int;
uniform vec4 u_ell;     // centre x, y (target pixels), rx, ry
uniform vec2 u_hid;     // height / 255, id / 255
uniform int u_th;
out vec4 o;
void main() {
  vec2 t = vec2(gl_FragCoord.x, float(u_th) - gl_FragCoord.y);
  vec2 d = (t - u_ell.xy) / u_ell.zw;
  if (dot(d, d) > 1.0) discard;
  // a body is a dome, not a drum: tallest at its middle, so its shadow narrows to a tip as it
  // reaches away from the light instead of running out as a straight-sided block
  o = vec4(u_hid.x * (1.0 - 0.8 * dot(d, d)), u_hid.y, 0.0, 1.0);
}`;

const FS_LIGHT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_color, u_data, u_aux, u_occ;
uniform int u_th, u_view, u_n, u_margin;
uniform ivec2 u_cam, u_occSize;
uniform vec3 u_ambient, u_void, u_fillDir, u_fillCol, u_mistCol;
uniform vec4 u_lpos[${MAX_LIGHTS}];   // ground x, y (screen pixels), height, radius
uniform vec4 u_lcol[${MAX_LIGHTS}];   // colour * intensity, glow
uniform float u_lown[${MAX_LIGHTS}];  // shadow id the light belongs to (its carrier never blocks it)
uniform float u_emissive, u_shoulder, u_store, u_wrap, u_time, u_mist, u_mistTop, u_waterline;
uniform int u_tone, u_falloff;
uniform bool u_fxShadows, u_fxAo, u_fxFill, u_fxSpec, u_fxWater, u_fxMist, u_fxGlow, u_fxVignette, u_fxRim;
out vec4 o;

vec3 shoulder(vec3 L) {
  if (u_tone == 1) {   // 'hue': roll off the brightest channel and scale the rest with it, so warm light stays warm
    float m = max(max(L.r, L.g), L.b);
    return m <= 1.0 ? L : L * ((1.0 + u_shoulder * (1.0 - exp(-(m - 1.0) * 1.5))) / m);
  }
  return mix(L, 1.0 + u_shoulder * (1.0 - exp(-(L - 1.0) * 1.5)), step(1.0, L));   // 'channel'
}
// integer hash and value noise on world pixels: the same on every frame for the same world position
float hash(ivec2 p) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return float((h ^ (h >> 16u)) & 0xffffu) / 65535.0;
}
float vnoise(vec2 p) {
  vec2 f = floor(p), t = p - f; t = t * t * (3.0 - 2.0 * t);
  ivec2 i = ivec2(f);
  return mix(mix(hash(i), hash(i + ivec2(1, 0)), t.x), mix(hash(i + ivec2(0, 1)), hash(i + ivec2(1, 1)), t.x), t.y);
}
vec2 occAt(vec2 g) {   // ground position in screen pixels -> (height, id)
  ivec2 t = ivec2(floor(g)) + ivec2(u_margin);
  if (any(lessThan(t, ivec2(0))) || any(greaterThanEqual(t, u_occSize))) return vec2(0.0);
  vec4 c = texelFetch(u_occ, ivec2(t.x, u_occSize.y - 1 - t.y), 0);
  return vec2(c.r * 255.0, floor(c.g * 255.0 + 0.5));
}
// 1 = lit, 0 = in shadow: march from the surface point toward the light through the occluder map
float shadow(vec3 P, vec3 Lp, float id, float owner) {
  vec3 d = Lp - P;
  float dist = length(d.xy);
  int n = int(clamp(ceil(dist / 2.0), 4.0, 72.0));
  float s = 1.0;
  for (int i = 0; i < 72; i++) {
    if (i >= n) break;
    float t = (float(i) + 0.75) / float(n);
    vec3 q = P + d * t;
    vec2 oc = occAt(q.xy);
    if (oc.y == id || oc.y == owner || oc.x <= 0.0) continue;
    // grounded shadow raking: crisp near the caster, tapering smoothly away over 18..40 px
    float pen = clamp((q.z - oc.x) * 0.55 + 1.0, 0.0, 1.0);
    s = min(s, mix(pen, 1.0, smoothstep(16.0, 40.0, dist * t)));
    if (s <= 0.0) break;
  }
  return s;
}

void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 c = texelFetch(u_color, q, 0), d = texelFetch(u_data, q, 0), a = texelFetch(u_aux, q, 0);
  vec2 p = vec2(float(q.x), float(u_th - 1 - q.y)) + 0.5;      // screen pixel centre, y down
  vec2 world = p + vec2(u_cam);
  bool empty = c.a < 0.5;
  float h = empty ? 0.0 : d.r * 255.0, e = empty ? 0.0 : d.g;
  float id = floor(a.b * 255.0 + 0.5);
  int mat = empty ? 0 : int(a.g * 255.0 + 0.5);
  vec2 nxy = (d.ba * 255.0 - 128.0) / 127.0;
  vec3 albedo = empty ? u_void : c.rgb;
  float specAmt = a.r, gloss = a.a;

  // water: coherent horizontal pixel-art wave bands and animated normals (zero 1px orphan confetti)
  float ripple = 0.0;
  if (mat == 1 && u_fxWater) {
    float wx2 = floor(world.x * 0.5) * 2.0;
    float wy = floor(world.y);
    float n1 = vnoise(vec2(wx2 * 0.036 + u_time * 0.14, wy * 0.16 - u_time * 0.06));
    float n2 = vnoise(vec2(wx2 * 0.08 - u_time * 0.09, wy * 0.36 + u_time * 0.18));
    ripple = n1 * 0.68 + n2 * 0.32;
    nxy = vec2((n2 - 0.5) * 0.14, (ripple - 0.5) * 0.34);
    // crisp 3-6px horizontal current strokes drifting gently downstream
    float qx = floor((world.x + u_time * 2.2) / 3.0);
    float run = vnoise(vec2(qx * 0.32, wy * 1.43));
    float lane = hash(ivec2(int(wy), 77));
    if (run > 0.67 && lane > 0.45) albedo *= 1.45;
  }
  vec3 N = vec3(nxy, sqrt(max(0.0, 1.0 - dot(nxy, nxy))));
  vec3 P = vec3(p.x, p.y + h, h);                              // the surface point: on the ground under the pixel, raised by its height
  // Open ground is lit per pixel. Subtle low-frequency world-space earth undulation bends every
  // light's falloff so fires pool naturally over bank relief instead of tracing geometric rings.
  bool ground = !empty && floor(a.b * 255.0 + 0.5) == 0.0 && int(a.g * 255.0 + 0.5) != 1;
  float groundWarp = ground ? ((vnoise(world * vec2(0.055, 0.085)) - 0.5) * 0.26 + (vnoise(world * vec2(0.12, 0.17) + vec2(17.3, 9.1)) - 0.5) * 0.10) : 0.0;
  vec3 V = normalize(vec3(0.0, 0.62, 0.78));                   // toward the viewer: south and up

  // contact shade: ground next to something tall sits in its skirt of shadow
  float ao = 1.0;
  if (u_fxAo && h < 6.0) {
    float k = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.7853982;
      vec2 oc = occAt(P.xy + vec2(cos(ang), sin(ang) * 0.6) * (i % 2 == 0 ? 3.5 : 6.5));
      if (oc.y != id && oc.x > h + 5.0) k += (i % 2 == 0 ? 1.0 : 0.6);
    }
    ao = 1.0 - min(0.45, k * 0.09);
  }

  vec3 L = u_ambient * ao + vec3(e * u_emissive);
  if (u_fxFill) L += u_fillCol * max((dot(N, u_fillDir) + 0.35) / 1.35, 0.0) * ao;
  vec3 spec = vec3(0.0), glow = vec3(0.0), mistLight = u_ambient * 1.6;
  float lit = 0.0, shadeView = 1.0;
  vec3 rimL = vec3(0.0);
  // foliage (material 2) paints its own rims, chosen per clump; the light pass adds none to it
  bool rims = u_fxRim && !empty && id > 0.0 && e < 0.3 && mat != 2;
  // the pool keeps off the frame's sides: near the left and right edges light on the ground
  // gives out, so the dark always closes the frame whatever the camera does
  float vw = float(textureSize(u_color, 0).x);
  float edgeK = ground ? smoothstep(4.0, 42.0, min(p.x, vw - p.x)) : 1.0;
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= u_n) break;
    vec4 lp = u_lpos[i];
    vec3 Lp = vec3(lp.xy, lp.z);
    vec3 dv = Lp - P;
    float r2 = lp.w * lp.w, d2 = dot(dv.xy, dv.xy);
    // the flame's own halo, in the air around it: screen distance from where the light is drawn
    if (u_fxGlow && u_lcol[i].a > 0.0) {
      vec2 gd = p - vec2(lp.x, lp.y - min(lp.z, 9.0));          // the halo sits on the flame, not up at the light's height
      float gr = lp.w * 0.17;
      glow += u_lcol[i].rgb * u_lcol[i].a * exp(-dot(gd, gd) / (gr * gr));
    }
    float dRatio = d2 / max(r2, 1.0);
    // warm grazing bounce on tall stones/actors reaches slightly further than flat ground wash
    float rimRatio = d2 / max(r2 * 1.55, 1.0);
    if (rims && rimRatio < 1.0 && dRatio >= 1.0) {
      float raFar = (1.0 - rimRatio) * 0.85;
      vec2 dirFar = dv.xy / max(length(dv.xy), 1e-4);
      float facingFar = max(dot(N.xy, dirFar), 0.0);
      if (facingFar > 0.2) {
        float shFar = u_fxShadows && !empty ? shadow(P, Lp, id, u_lown[i]) : 1.0;
        rimL += u_lcol[i].rgb * raFar * shFar * smoothstep(0.2, 0.8, facingFar) * 0.55;
      }
      continue;
    }
    // bend ground falloff gently with broad relief so no light ever stamps geometric circles
    float warped = ground ? clamp(dRatio + groundWarp * smoothstep(0.04, 0.55, dRatio), 0.0, 1.0) : dRatio;
    if (warped >= 1.0) continue;
    // 'even': (1 - d²/r²)², a nearly even disc with a soft rim; 'focused': (1 - d/r)², bright at the source
    float att = u_falloff == 1 ? 1.0 - sqrt(warped) : 1.0 - warped;
    att *= att * edgeK;
    float sh = u_fxShadows && !empty ? shadow(P, Lp, id, u_lown[i]) : 1.0;
    shadeView = min(shadeView, sh);
    vec3 Ld = dv / max(length(dv), 1e-4);
    float ndl = max((dot(N, Ld) + u_wrap) / (1.0 + u_wrap), 0.0);
    L += u_lcol[i].rgb * att * ndl * sh;
    lit += att * sh;
    // warm bounce on fire-facing stone/prop facets: lights entire sculptural planes cleanly
    // (avoiding brittle 1px rim noise while keeping warm highlights along lit edges)
    if (rims) {
      vec2 dir = dv.xy / max(length(dv.xy), 1e-4);
      float ra = sqrt(att);
      float facing = max(dot(N.xy, dir), 0.0);
      // strong cohesive bounce across whole fire-facing facets
      rimL += u_lcol[i].rgb * ra * sh * smoothstep(0.18, 0.78, facing) * 0.72;
      // subtle grazing edge only where the normal also leans toward the light
      vec2 sd = normalize(vec2(dir.x, dir.y - 0.45));
      ivec2 step1 = ivec2(int(round(sd.x)), -int(round(sd.y)));
      ivec2 lim = textureSize(u_aux, 0) - 1;
      vec4 na = texelFetch(u_aux, clamp(q + step1, ivec2(0), lim), 0);
      if (floor(na.b * 255.0 + 0.5) != id && facing > 0.12) rimL += u_lcol[i].rgb * ra * sh * 0.45;
    }
    mistLight += u_lcol[i].rgb * att * 0.58;
    if (u_fxSpec && specAmt > 0.0) {
      float nh = max(dot(N, normalize(Ld + V)), 0.0);
      spec += u_lcol[i].rgb * att * sh * specAmt * pow(nh, mix(6.0, 90.0, gloss));
    }
    // a light's reflection on water: coherent 2px+ shimmering horizontal bars under every flame
    if (mat == 1 && u_fxWater) {
      float dy = p.y - (lp.y - lp.z * 0.2);
      float rqx = floor(world.x * 0.5);
      float qScreenX = rqx * 2.0 + 1.0 - float(u_cam.x);
      float dx = abs(qScreenX - lp.x + (ripple - 0.5) * 5.0);
      if (dy > 0.0) {
        float len = lp.z * 1.45 + 16.0;
        float core = smoothstep(2.4 + dy * 0.11, 0.0, dx) * smoothstep(len, len * 0.15, dy);
        float dash = step(0.46, vnoise(vec2(rqx * 0.16 + u_time * 0.35, floor(world.y) * 1.8 - floor(u_time * 5.0) * 0.35)));
        spec += u_lcol[i].rgb * core * dash * 0.34;
      }
    }
  }
  if (empty) L = vec3(1.0);
  vec3 col = albedo * shoulder(L) + spec;
  // the rim adds light of its own colour over whatever is there, so a dark outline turns warm
  col += rimL * (0.2 + 0.25 * dot(albedo, vec3(0.33)));

  // ground mist: thickest low and over the water (or softly framing the edges when there is no river,
  // as in the Bardo threshold), lit by whatever light is near; tall things stand out of it
  if (u_fxMist && u_mist > 0.0) {
    float m = vnoise(vec2(world.x * 0.012 + u_time * 0.04, world.y * 0.11 + u_time * 0.006)) * 0.62
            + vnoise(vec2(world.x * 0.03 - u_time * 0.025, world.y * 0.27)) * 0.38;
    float low = clamp(1.0 - h / u_mistTop, 0.0, 1.0);
    float bank = u_waterline > 0.5
      ? smoothstep(u_waterline + 26.0, u_waterline - 22.0, world.y)
      : smoothstep(0.28, 0.76, length((p / vec2(textureSize(u_color, 0)) - 0.5) * vec2(1.0, 1.15)));
    float dens = smoothstep(0.52, 0.86, m * 0.62 + bank * 0.5) * low * u_mist;
    col = mix(col, u_mistCol * shoulder(mistLight), dens);
  }
  col += glow;
  if (u_fxVignette) {
    vec2 v = (p / vec2(textureSize(u_color, 0)) - 0.5) * vec2(1.0, 0.9);
    col *= 1.0 - smoothstep(0.38, 0.82, length(v)) * 0.42;
  }

  if (u_view == 1) col = albedo;
  else if (u_view == 2) col = vec3(N.xy * 0.5 + 0.5, N.z);
  else if (u_view == 3) col = vec3(h / 48.0);
  else if (u_view == 4) col = c.rgb * e;
  else if (u_view == 5) col = shoulder(L) * 0.5;
  else if (u_view == 6) { vec2 oc = occAt(p); col = vec3(oc.x / 48.0, fract(oc.y * 0.381), oc.y > 0.0 ? 0.6 : 0.0); }
  else if (u_view == 7) col = vec3(shadeView * ao);
  // alpha tells the snap where it may dither: open ground only. Sprites and water stay clean.
  o = vec4(col * u_store, ground ? 1.0 : 0.0);
}`;

const FS_SNAP = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D;
uniform sampler2D u_lit, u_pal;
uniform sampler3D u_lut;
uniform ivec2 u_cam;
uniform int u_th, u_snap;
uniform float u_load, u_dither;
out vec4 o;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec4 litPx = texelFetch(u_lit, q, 0);
  vec3 c = clamp(litPx.rgb * u_load, 0.0, 1.0);
  if (u_snap == 0) { o = vec4(c, 1.0); return; }
  ivec3 cell = ivec3(round(c * ${(LUT_SIZE - 1).toFixed(1)}));
  vec4 l = texelFetch(u_lut, ivec3(cell.b, cell.g, cell.r), 0);
  ivec2 w = ivec2(q.x, u_th - 1 - q.y) + u_cam + ivec2(4096);
  float thr = (BAYER[(w.y & 3) * 4 + (w.x & 3)] + 0.5) / 16.0;
  float wt = l.b * 0.5 * u_dither * litPx.a;
  int idx = int(round((wt > thr ? l.g : l.r) * 255.0));
  o = vec4(texelFetch(u_pal, ivec2(idx, 0), 0).rgb, 1.0);
}`;

// Palette-preserving Voronoi-seam coherence pass: eliminates accidental 1px cross-ramp
// snap crumbs (e.g. obsidian[1] isolated inside stone[1]/indigo[1] shadows) WITHOUT ever
// touching intentional high-contrast details (embers, eyes, outlines, glints) or inventing
// any off-palette colour. Every output pixel is an exact PALETTE entry from the snapped frame.
const FS_COHERE = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_src;
uniform int u_enable;
out vec4 o;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec3 c = texelFetch(u_src, q, 0).rgb;
  if (u_enable == 0) { o = vec4(c, 1.0); return; }
  ivec2 sz = textureSize(u_src, 0);
  if (q.x <= 0 || q.y <= 0 || q.x >= sz.x - 1 || q.y >= sz.y - 1) { o = vec4(c, 1.0); return; }
  vec3 best = c;
  float bestD = 9.0;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      if (dx == 0 && dy == 0) continue;
      vec3 nc = texelFetch(u_src, q + ivec2(dx, dy), 0).rgb;
      vec3 diff = nc - c;
      float d2 = dot(diff, diff);
      if (d2 < 1e-6) { o = vec4(c, 1.0); return; }   // already connected to an 8-neighbour: keep untouched!
      // prefer orthogonal neighbours slightly when distances tie
      float score = d2 + ((dx != 0 && dy != 0) ? 0.0004 : 0.0);
      if (score < bestD) { bestD = score; best = nc; }
    }
  }
  // Only mend perceptually close cross-ramp snap boundaries (RGB distance < 0.16);
  // deliberate high-contrast 1px details (eyes, sparks, embers, rims) stay 100% crisp!
  vec3 bd = best - c;
  if (dot(bd, bd) < 0.0256) { o = vec4(best, 1.0); return; }
  o = vec4(c, 1.0);
}`;

// Overlay: drawn over the snapped frame, exact colours, no lighting. The only way the
// reserved danger hue reaches the screen.
const FS_OVERLAY = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_color, u_gextra;
uniform ivec2 u_origin, u_size, u_cam;
uniform int u_th;
uniform bool u_groundOnly;
uniform ivec3 u_through;   // a disc on the frame (x, y, radius; radius 0: none) inside which a ground overlay is drawn over standing things too
out vec4 o;
void main() {
  ivec2 screen = ivec2(int(gl_FragCoord.x), u_th - 1 - int(gl_FragCoord.y));
  ivec2 local = screen + u_cam - u_origin;
  if (any(lessThan(local, ivec2(0))) || any(greaterThanEqual(local, u_size))) discard;
  vec4 c = texelFetch(u_color, local, 0);
  if (c.a < 0.5) discard;
  // a telegraph is painted on the ground: anything standing there stays in front of it
  // (a stone, a reed, a body: every sprite marks its pixels as standing unless it is drawn as flat)
  // ...except right round a hero who is hidden behind one of them: whatever hides the hero must
  // not hide the danger at the hero's feet (the game passes the disc; it draws the hero's shape
  // through the same thing on the same condition)
  if (u_groundOnly && texelFetch(u_gextra, ivec2(gl_FragCoord.xy), 0).b > 0.5) {
    ivec2 d = screen - u_through.xy;
    if (u_through.z <= 0 || d.x * d.x + d.y * d.y > u_through.z * u_through.z) discard;
  }
  o = vec4(c.rgb, 1.0);
}`;

const FS_PRESENT = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D u_src;
uniform vec4 u_dst;
uniform ivec2 u_srcSize;
uniform int u_ch;
uniform float u_fade;
uniform ivec2 u_shift;
out vec4 o;
void main() {
  vec2 pc = vec2(gl_FragCoord.x, float(u_ch) - gl_FragCoord.y);
  // the shake: the finished frame moved by whole internal pixels; what it uncovers is the void
  ivec2 s = ivec2(floor((pc - u_dst.xy) / u_dst.zw * vec2(u_srcSize))) + u_shift;
  if (any(lessThan(s, ivec2(0))) || any(greaterThanEqual(s, u_srcSize))) { o = vec4(vec3(0.02, 0.02, 0.035) * (1.0 - u_fade), 1.0); return; }
  s.y = u_srcSize.y - 1 - s.y;
  o = vec4(texelFetch(u_src, s, 0).rgb * (1.0 - u_fade), 1.0);
}`;

const hex3 = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ scale?: number, w?: number, h?: number, fx?: Record<string, boolean> }} [opts] scale: force a
 *   whole-number upscale (0 = fit); w, h: internal resolution; fx: effect switches (default all on)
 */
export function createRenderer(canvas, opts = {}) {
  const VIEW_W = opts.w ?? DEFAULT_VIEW.w, VIEW_H = opts.h ?? DEFAULT_VIEW.h;
  const OCC_W = VIEW_W + OCC_MARGIN * 2, OCC_H = VIEW_H + OCC_MARGIN * 2;
  const fx = Object.fromEntries(FX.map((k) => [k, opts.fx?.[k] ?? true]));
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser has no WebGL2.');
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float');
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  function program(fs, name) {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name} shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name} link: ${gl.getProgramInfoLog(p)}`);
    const u = new Proxy({}, { get: (c, k) => (k in c ? c[k] : (c[k] = gl.getUniformLocation(p, /** @type {string} */ (k)))) });
    return { p, u };
  }
  const P = {
    gbuffer: program(FS_GBUFFER, 'gbuffer'), occLayer: program(FS_OCC_LAYER, 'occLayer'), occEllipse: program(FS_OCC_ELLIPSE, 'occEllipse'),
    light: program(FS_LIGHT, 'light'), snap: program(FS_SNAP, 'snap'), cohere: program(FS_COHERE, 'cohere'), overlay: program(FS_OVERLAY, 'overlay'), present: program(FS_PRESENT, 'present'),
  };

  function tex2d(w, h, internal, format, type, data = null) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  function target(textures) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer incomplete: 0x${st.toString(16)}`);
    return fb;
  }
  const rgba8 = (w, h, data = null) => tex2d(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data);

  const gAlbedo = rgba8(VIEW_W, VIEW_H), gData = rgba8(VIEW_W, VIEW_H), gAux = rgba8(VIEW_W, VIEW_H), gExtra = rgba8(VIEW_W, VIEW_H);
  const fbG = target([gAlbedo, gData, gAux, gExtra]);
  const occTex = rgba8(OCC_W, OCC_H);
  const fbOcc = target([occTex]);
  // lit colour can exceed 1 (the shoulder reaches 1.6); without float targets store it halved
  const litTex = floatTargets ? tex2d(VIEW_W, VIEW_H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : rgba8(VIEW_W, VIEW_H);
  const store = floatTargets ? 1 : 0.5;
  const fbLit = target([litTex]);
  const snapTex = rgba8(VIEW_W, VIEW_H);
  const fbSnap = target([snapTex]);
  const outTex = rgba8(VIEW_W, VIEW_H);
  const fbOut = target([outTex]);

  const palData = new Uint8Array(PALETTE.length * 4);
  PALETTE.forEach((c, i) => { palData.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 4); });
  const palTex = rgba8(PALETTE.length, 1, palData);
  const lutTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_3D, lutTex);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, buildLut());
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  /** texture set for a PixelBuf */
  function upload(buf, prev) {
    const planes = (t) => [[t.color, buf.color], [t.data, buf.data], [t.aux, buf.aux], ...(buf.extra && t.extra ? [[t.extra, buf.extra]] : [])];
    if (prev && prev.w === buf.w && prev.h === buf.h && !!prev.extra === !!buf.extra) {
      for (const [t, d] of planes(prev)) { gl.bindTexture(gl.TEXTURE_2D, t); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, buf.w, buf.h, gl.RGBA, gl.UNSIGNED_BYTE, d); }
      return prev;
    }
    if (prev) for (const k of ['color', 'data', 'aux', 'extra']) if (prev[k]) gl.deleteTexture(prev[k]);
    return { w: buf.w, h: buf.h, color: rgba8(buf.w, buf.h, buf.color), data: rgba8(buf.w, buf.h, buf.data), aux: rgba8(buf.w, buf.h, buf.aux), extra: buf.extra ? rgba8(buf.w, buf.h, buf.extra) : null };
  }

  let layer = null, occLayer = null;
  const live = new Set();
  const voidColor = hex3(RAMPS.void[0]);
  /** light uniforms, reused every frame */
  const pos = new Float32Array(MAX_LIGHTS * 4), col = new Float32Array(MAX_LIGHTS * 4), own = new Float32Array(MAX_LIGHTS);
  const stats = { drawCalls: 0, lights: 0, sprites: 0, floatTargets, scale: 1 };
  let scaleOverride = opts.scale | 0;
  /** how the last frame was put on the canvas: where, how large, from which camera and with what shake (for reading clicks back) */
  let presented = null;

  function setRect(prog, x, y, w, h, tw, th) {
    gl.uniform4f(prog.u.u_rect, x, y, w, h);
    gl.uniform2f(prog.u.u_target, tw, th);
  }
  function bind(prog, unit, name, tex, kind = gl.TEXTURE_2D) {
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); gl.uniform1i(prog.u[name], unit);
  }

  const r = {
    VIEW_W, VIEW_H, VIEWS, fx,
    stats,
    set scale(v) { scaleOverride = v | 0; },

    /**
     * The frame pixel under a point of the page, as last presented: the letterbox and the whole-number
     * upscale undone. Null outside the picture, or before anything has been drawn.
     * @param {number} clientX @param {number} clientY
     * @returns {{ x: number, y: number } | null}
     */
    viewPoint(clientX, clientY) {
      if (!presented) return null;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const x = Math.floor((((clientX - rect.left) * canvas.width) / rect.width - presented.dx) / presented.k);
      const y = Math.floor((((clientY - rect.top) * canvas.height) / rect.height - presented.dy) / presented.k);
      return x < 0 || y < 0 || x >= VIEW_W || y >= VIEW_H ? null : { x, y };
    },
    /**
     * The world pixel the player sees under a point of the page: viewPoint, then the shake the
     * frame was shown with and the camera it was drawn from. What a click means.
     * @returns {{ x: number, y: number } | null}
     */
    worldPoint(clientX, clientY) {
      const v = this.viewPoint(clientX, clientY);
      return v && { x: presented.camX + v.x + presented.shiftX, y: presented.camY + v.y + presented.shiftY };
    },

    /** the room's baked ground layer (world origin at 0, 0) */
    setLayer(buf) { layer = upload(buf, layer); },

    /**
     * the room's static light blockers: an RGBA8 map at room size, r = height, g = shadow id
     * @param {{ w: number, h: number, rgba: Uint8Array } | null} occ
     */
    setOccluders(occ) {
      if (occLayer) { gl.deleteTexture(occLayer.tex); occLayer = null; }
      if (occ) occLayer = { w: occ.w, h: occ.h, tex: rgba8(occ.w, occ.h, occ.rgba) };
    },

    /** a sprite's texture set; call update() when its pixels change */
    createSprite(buf) {
      const s = { tex: upload(buf, null), update(b) { s.tex = upload(b, s.tex); }, dispose() { for (const k of ['color', 'data', 'aux', 'extra']) if (s.tex[k]) gl.deleteTexture(s.tex[k]); live.delete(s); } };
      live.add(s);
      return s;
    },
    disposeSprites() { for (const s of [...live]) s.dispose(); },

    /**
     * @param {{ cam: { x: number, y: number }, time: number,
     *   sprites: Array<{ sprite: any, x: number, y: number, id?: number, sway?: number, baseY?: number, flash?: number, flat?: boolean }>,
     *   reflections?: Array<{ sprite: any, x: number, y: number }>,   mirror images, drawn only onto water
     *   overlays?: Array<{ sprite: any, x: number, y: number, groundOnly?: boolean, through?: number[] }>,
     *   casters?: Array<{ x: number, y: number, rx: number, ry: number, h: number, id: number }>,
     *   lights: Array<{ x: number, y: number, z: number, radius: number, color: number, intensity: number, glow?: number }>,
     *   ambient: number[], fill?: { dir: number[], color: number[] }, mist?: { amount: number, top: number, color: number[], waterline: number },
     *   view?: string, fade?: number, dither?: number, shift?: { x: number, y: number } }} f
     *   shift: the finished frame is shown moved by this many whole internal pixels (screen shake)
     *   sprites in draw order (back to front); positions in world pixels (top-left); casters and
     *   lights in world pixels on the ground
     */
    render(f) {
      const cam = { x: Math.round(f.cam.x), y: Math.round(f.cam.y) };
      const view = f.view ?? 'final', code = VIEW_CODE[view] ?? 0;
      stats.drawCalls = 0;
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

      // 1. gbuffer
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbG);
      gl.viewport(0, 0, VIEW_W, VIEW_H);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0.5, 0.5]);
      gl.clearBufferfv(gl.COLOR, 2, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.COLOR, 3, [0.502, 0.502, 0, 0]);
      gl.useProgram(P.gbuffer.p);
      gl.uniform2i(P.gbuffer.u.u_cam, cam.x, cam.y);
      gl.uniform1i(P.gbuffer.u.u_th, VIEW_H);
      gl.uniform1f(P.gbuffer.u.u_time, f.time ?? 0);
      if (layer) { bind(P.gbuffer, 4, 'u_layerAux', layer.aux); gl.uniform2i(P.gbuffer.u.u_layerSize, layer.w, layer.h); }
      /** o: { id, sway (0..1 strength), baseY (sprite-local row of its root), reflect (bool) } */
      const draw = (prog, tex, x, y, o = {}, stand = 0) => {
        const sx = x - cam.x, sy = y - cam.y, pad = o.sway ? 4 : 0;
        if (sx >= VIEW_W || sy >= VIEW_H || sx + tex.w <= 0 || sy + tex.h <= 0) return;
        bind(prog, 0, 'u_color', tex.color);
        if (prog === P.gbuffer) {
          bind(prog, 1, 'u_data', tex.data); bind(prog, 2, 'u_aux', tex.aux); bind(prog, 3, 'u_extra', tex.extra ?? tex.aux);
          gl.uniform1i(prog.u.u_hasExtra, tex.extra ? 1 : 0);
          gl.uniform1i(prog.u.u_id, o.id ?? 0);
          gl.uniform1f(prog.u.u_sway, o.sway ?? 0); gl.uniform1i(prog.u.u_baseY, o.baseY ?? tex.h);
          gl.uniform1i(prog.u.u_reflect, o.reflect ? 1 : 0);
          gl.uniform1f(prog.u.u_flash, o.flash ?? 0);
          gl.uniform1f(prog.u.u_stand, stand);
        }
        gl.uniform2i(prog.u.u_origin, x, y); gl.uniform2i(prog.u.u_size, tex.w, tex.h);
        const x0 = Math.max(0, sx - pad), x1 = Math.min(VIEW_W, sx + tex.w + pad);
        setRect(prog, x0, Math.max(0, sy), x1 - x0, Math.min(VIEW_H, sy + tex.h) - Math.max(0, sy), VIEW_W, VIEW_H);
        gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
      };
      if (layer) draw(P.gbuffer, layer, 0, 0);
      // reflections go straight onto the water, under everything that stands
      for (const s of f.reflections ?? []) draw(P.gbuffer, s.sprite.tex, Math.round(s.x), Math.round(s.y), { reflect: true });
      stats.sprites = 0;
      // every sprite stands on the ground unless it says it lies flat on it (a shadow, an ash heap, debris)
      for (const s of f.sprites) { draw(P.gbuffer, s.sprite.tex, Math.round(s.x), Math.round(s.y), s, s.flat ? 0 : 1); stats.sprites++; }

      // 2. occluders
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbOcc);
      gl.viewport(0, 0, OCC_W, OCC_H);
      gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      if (occLayer) {
        gl.useProgram(P.occLayer.p);
        bind(P.occLayer, 0, 'u_occ', occLayer.tex);
        gl.uniform2i(P.occLayer.u.u_cam, cam.x, cam.y); gl.uniform2i(P.occLayer.u.u_size, occLayer.w, occLayer.h);
        gl.uniform1i(P.occLayer.u.u_th, OCC_H); gl.uniform1i(P.occLayer.u.u_margin, OCC_MARGIN);
        setRect(P.occLayer, 0, 0, OCC_W, OCC_H, OCC_W, OCC_H);
        gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
      }
      if (f.casters?.length) {
        gl.useProgram(P.occEllipse.p);
        gl.uniform1i(P.occEllipse.u.u_th, OCC_H);
        for (const k of f.casters) {
          const cx = k.x - cam.x + OCC_MARGIN, cy = k.y - cam.y + OCC_MARGIN;
          gl.uniform4f(P.occEllipse.u.u_ell, cx, cy, k.rx, k.ry);
          gl.uniform2f(P.occEllipse.u.u_hid, Math.min(255, k.h) / 255, k.id / 255);
          setRect(P.occEllipse, Math.floor(cx - k.rx - 1), Math.floor(cy - k.ry - 1), Math.ceil(k.rx * 2 + 2), Math.ceil(k.ry * 2 + 2), OCC_W, OCC_H);
          gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
        }
      }

      // 3. light
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbLit);
      gl.viewport(0, 0, VIEW_W, VIEW_H);
      gl.useProgram(P.light.p);
      bind(P.light, 0, 'u_color', gAlbedo); bind(P.light, 1, 'u_data', gData); bind(P.light, 2, 'u_aux', gAux); bind(P.light, 3, 'u_occ', occTex);
      pos.fill(0); col.fill(0); own.fill(-1);
      const rawLights = f.dynamicLights?.length ? [...(f.lights ?? []), ...f.dynamicLights] : (f.lights ?? []);
      const lights = rawLights.slice(0, MAX_LIGHTS);
      lights.forEach((l, i) => {
        pos.set([l.x - cam.x, l.y - cam.y, l.z ?? LIGHTING.LIGHT_Z, l.radius], i * 4);
        const c = hex3(l.color);
        col.set([c[0] * l.intensity, c[1] * l.intensity, c[2] * l.intensity, l.glow ?? 0], i * 4);
        own[i] = l.owner ?? -1;
      });
      stats.lights = lights.length;
      const mood = (f.mood && ROOM_MOODS[f.mood]) || null;
      const amb = f.ambient ?? mood?.ambient ?? ROOM_MOODS.near_bank.ambient;
      const fill = f.fill ?? mood?.fill ?? null;
      const mist = mood?.mist || f.mist ? { ...(mood?.mist ?? {}), ...(f.mist ?? {}) } : null;
      const U = P.light.u;
      gl.uniform4fv(U['u_lpos[0]'], pos); gl.uniform4fv(U['u_lcol[0]'], col); gl.uniform1fv(U['u_lown[0]'], own);
      gl.uniform1i(U.u_n, lights.length);
      gl.uniform1i(U.u_th, VIEW_H);
      gl.uniform1i(U.u_view, code);
      gl.uniform1i(U.u_margin, OCC_MARGIN);
      gl.uniform2i(U.u_cam, cam.x, cam.y);
      gl.uniform2i(U.u_occSize, OCC_W, OCC_H);
      gl.uniform3fv(U.u_ambient, amb);
      gl.uniform3fv(U.u_void, voidColor);
      const fd = fill?.dir ?? [0, 0, 1], fl = Math.hypot(fd[0], fd[1], fd[2]) || 1;
      gl.uniform3f(U.u_fillDir, fd[0] / fl, fd[1] / fl, fd[2] / fl);
      gl.uniform3fv(U.u_fillCol, fill?.color ?? [0, 0, 0]);
      gl.uniform3fv(U.u_mistCol, mist?.color ?? [0, 0, 0]);
      gl.uniform1f(U.u_mist, mist?.amount ?? 0);
      gl.uniform1f(U.u_mistTop, mist?.top ?? 8);
      gl.uniform1f(U.u_waterline, mist?.waterline ?? 0);
      gl.uniform1f(U.u_time, f.time ?? 0);
      gl.uniform1f(U.u_emissive, LIGHTING.EMISSIVE);
      gl.uniform1f(U.u_shoulder, LIGHTING.SHOULDER);
      gl.uniform1i(U.u_tone, LIGHTING.TONE === 'hue' ? 1 : 0);
      gl.uniform1i(U.u_falloff, LIGHTING.FALLOFF === 'focused' ? 1 : 0);
      gl.uniform1f(U.u_store, store);
      gl.uniform1f(U.u_wrap, LIGHTING.WRAP);
      for (const k of FX) gl.uniform1i(U[`u_fx${k[0].toUpperCase()}${k.slice(1)}`], fx[k] ? 1 : 0);
      setRect(P.light, 0, 0, VIEW_W, VIEW_H, VIEW_W, VIEW_H);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;

      // 4. snap to the palette
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbSnap);
      gl.useProgram(P.snap.p);
      bind(P.snap, 0, 'u_lit', litTex); bind(P.snap, 1, 'u_pal', palTex); bind(P.snap, 2, 'u_lut', lutTex, gl.TEXTURE_3D);
      gl.uniform2i(P.snap.u.u_cam, cam.x, cam.y);
      gl.uniform1i(P.snap.u.u_th, VIEW_H);
      gl.uniform1i(P.snap.u.u_snap, view === 'final' ? 1 : 0);
      gl.uniform1f(P.snap.u.u_load, 1 / store);
      gl.uniform1f(P.snap.u.u_dither, f.dither ?? 0);
      setRect(P.snap, 0, 0, VIEW_W, VIEW_H, VIEW_W, VIEW_H);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;

      // 4b. Voronoi-seam coherence: mend accidental 1px cross-ramp snap crumbs (final view only)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbOut);
      gl.useProgram(P.cohere.p);
      bind(P.cohere, 0, 'u_src', snapTex);
      gl.uniform1i(P.cohere.u.u_enable, view === 'final' ? 1 : 0);
      setRect(P.cohere, 0, 0, VIEW_W, VIEW_H, VIEW_W, VIEW_H);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;

      // 5. overlay: exact colours over the snapped frame
      if (f.overlays?.length && view === 'final') {
        gl.useProgram(P.overlay.p);
        gl.uniform2i(P.overlay.u.u_cam, cam.x, cam.y);
        gl.uniform1i(P.overlay.u.u_th, VIEW_H);
        bind(P.overlay, 1, 'u_gextra', gExtra);
        for (const s of f.overlays) {
          gl.uniform1i(P.overlay.u.u_groundOnly, s.groundOnly ? 1 : 0);
          gl.uniform3i(P.overlay.u.u_through, s.through ? Math.round(s.through[0]) : 0, s.through ? Math.round(s.through[1]) : 0, s.through ? Math.round(s.through[2]) : 0);
          draw(P.overlay, s.sprite.tex, Math.round(s.x), Math.round(s.y));
        }
      }

      // 6. present: largest whole-number scale that fits, centred
      const dpr = (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1;
      const cw = Math.max(1, Math.round(canvas.clientWidth * dpr)) || VIEW_W, ch = Math.max(1, Math.round(canvas.clientHeight * dpr)) || VIEW_H;
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      const k = scaleOverride > 0 ? scaleOverride : Math.max(1, Math.floor(Math.min(cw / VIEW_W, ch / VIEW_H)));
      stats.scale = k;
      const dw = VIEW_W * k, dh = VIEW_H * k, dx = Math.floor((cw - dw) / 2), dy = Math.floor((ch - dh) / 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(voidColor[0] * 0.5, voidColor[1] * 0.5, voidColor[2] * 0.5, 1); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(P.present.p);
      bind(P.present, 0, 'u_src', outTex);
      gl.uniform4f(P.present.u.u_dst, dx, dy, dw, dh);
      gl.uniform2i(P.present.u.u_srcSize, VIEW_W, VIEW_H);
      gl.uniform1i(P.present.u.u_ch, ch);
      gl.uniform1f(P.present.u.u_fade, Math.max(0, Math.min(1, f.fade ?? 0)));
      const shiftX = Math.round(f.shift?.x ?? 0), shiftY = Math.round(f.shift?.y ?? 0);
      gl.uniform2i(P.present.u.u_shift, shiftX, shiftY);
      setRect(P.present, dx, dy, dw, dh, cw, ch);
      gl.drawArrays(gl.TRIANGLES, 0, 6); stats.drawCalls++;
      // the camera's numbers, not the object: the game moves its camera between frames
      presented = { dx, dy, k, camX: cam.x, camY: cam.y, shiftX, shiftY };
    },

    /** the last frame at internal resolution, rows top-down, RGBA */
    readFrame() {
      const px = new Uint8Array(VIEW_W * VIEW_H * 4), out = new Uint8Array(VIEW_W * VIEW_H * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbOut);
      gl.readPixels(0, 0, VIEW_W, VIEW_H, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      for (let y = 0; y < VIEW_H; y++) out.set(px.subarray((VIEW_H - 1 - y) * VIEW_W * 4, (VIEW_H - y) * VIEW_W * 4), y * VIEW_W * 4);
      return { w: VIEW_W, h: VIEW_H, rgba: out };
    },

    glError: () => gl.getError(),
  };
  return r;
}
