// The three clay materials: the inside wall, the lodgers on it, and the glowing skin outside.
// Colours are written straight to the screen, so there is no tone mapping step after these.
import * as THREE from 'three'

const NOISE = /* glsl */ `
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec2 cells(vec3 x){ // nearest and second nearest point
  vec3 i = floor(x), f = fract(x); vec2 d = vec2(9.);
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) {
    vec3 g = vec3(a, b, c), o = vec3(hash(i + g), hash(i + g + 31.7), hash(i + g + 77.1));
    float l = length(g + .15 + .7 * o - f);
    if (l < d.x) d = vec2(l, d.x); else d.y = min(d.y, l);
  }
  return d;
}
vec3 bump(vec3 p, vec3 n, float h){ // height in mm to a tilted normal, from screen derivatives
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - g);
}`

// The lamp sits beside the lens, not in it, so ridges throw shade
const LAMP = /* glsl */ `
uniform vec3 lamp, eye, mouth; uniform float knife;
const vec3 CUT = vec3(1., .52, .25); // the bare face where the clay is sliced
vec3 lit(vec3 albedo, vec3 p, vec3 n, float shine){
  vec3 l = lamp - p; float d = length(l); l /= d;
  vec3 v = normalize(eye - p), m = mouth - p; float md = length(m);
  float near = 1. / (1. + d * d / 1150.);
  float wrap = max(0., dot(n, l) * .86 + .14);
  vec3 c = albedo * vec3(1.55, 1.28, .98) * 2.9 * wrap * near;                       // the lamp
  c += albedo * vec3(.62, .30, .74) * max(0., dot(n, m / md) * .7 + .3) * 700. / (md * md + 900.); // dusk through the neck
  c += albedo * vec3(.30, .10, .16);                                                  // light that has bounced around
  float s = pow(max(0., dot(n, normalize(l + v))), mix(12., 90., shine));
  c += vec3(1., .86, .66) * s * shine * near * 1.5;
  return 1. - exp(-c * 1.4);
}`

export function roomMaterial(shared, tint) {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...shared, clayA: { value: new THREE.Color(...tint[0]) }, clayB: { value: new THREE.Color(...tint[1]) }, slip: { value: new THREE.Color(...tint[2]) } },
    vertexShader: `attribute float shade; varying vec3 vP, vN; varying float vS;
      void main(){ vP = position; vN = normal; vS = shade; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `${NOISE}${LAMP}
      uniform vec3 clayA, clayB, slip; varying vec3 vP, vN; varying float vS;
      void main(){
        if (vP.x > knife) discard;
        if (!gl_FrontFacing) { if (knife > 1e3) discard; gl_FragColor = vec4(CUT, 1.); return; }
        vec3 n = normalize(vN), p = vP;
        float low = noise(p * .045), mid = noise(p * .16 + 9.);
        // coils of clay laid one on another, partly wiped flat by hand
        float y = (p.y + 5. * low + 1.4 * mid) / 6.4, coil = abs(fract(y) - .5) * 2.;
        float seam = smoothstep(.62, 1., coil), wiped = smoothstep(.35, .62, noise(p * .07 + 40.));
        // finger drags: long marks running round the pot
        float drag = noise(vec3(p.x * .09, p.y * .85 + 3. * noise(p * .05), p.z * .09));
        vec2 dent = cells(p / 17.);
        float thumb = 1. - smoothstep(.0, .42, dent.x);
        float h = -.95 * seam * (1. - .75 * wiped) + .55 * drag * wiped - .9 * thumb * thumb + .10 * noise(p * 1.9) + .35 * mid;
        n = bump(p, n, h);
        vec3 a = mix(clayA, clayB, smoothstep(.25, .8, low * .6 + mid * .4));
        float streak = noise(vec3(p.x * .33, p.y * .035, p.z * .33) + 5.);
        a = mix(a, slip, .8 * smoothstep(.60, .70, streak + .06 * noise(p * .9)) * smoothstep(.35, .6, low + .1));
        a *= 1. - .42 * seam * (1. - .6 * wiped);
        a *= .9 + .2 * noise(p * 3.1);
        gl_FragColor = vec4(lit(a, p, n, .16) * mix(.35, 1., vS), 1.);
      }`,
  })
}

export function lodgerMaterial(shared) {
  return new THREE.ShaderMaterial({
    uniforms: shared, vertexColors: false, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 paint; varying vec3 vP, vN; varying vec4 vC;
      void main(){ vP = position; vN = normal; vC = paint; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `${LAMP} varying vec3 vP, vN; varying vec4 vC;
      void main(){
        if (vP.x > knife) discard;
        vec3 n = normalize(gl_FrontFacing ? vN : -vN), v = normalize(eye - vP), a = vC.rgb;
        float f = 1. - max(0., dot(n, v));
        if (vC.a > .95) a = mix(a, vec3(.05, .35, .95), smoothstep(.25, .9, f)) + vec3(.5, .1, .5) * pow(f, 4.); // beetle shell
        gl_FragColor = vec4(lit(a, vP, n, vC.a), 1.);
      }`,
  })
}

export function skinMaterial(shared, paint, tint) {
  const plane = (p) => new THREE.Vector4(...p)
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      ...shared, dots: { value: plane(paint.dots ?? [0, 1, 0, -1e4]) }, band: { value: plane(paint.band ?? [0, 1, 0, -1e4]) }, frieze: { value: plane(paint.frieze ?? [0, 1, 0, -1e4]) },
      lips: { value: plane(paint.lips ?? [0, 1, 0, -1e4]) }, lipsFrom: { value: paint.lipsFrom ?? 0 }, bandFrom: { value: paint.bandFrom ?? -1e4 }, eyes: { value: (paint.eyes ?? [[0, 1e4, 0, 1], [0, 1e4, 0, 1]]).map(plane) },
      base: { value: new THREE.Color(...tint) },
    },
    vertexShader: `attribute float shade; varying vec3 vP, vN, vW; varying float vS;
      void main(){ vP = position; vN = normal; vS = shade; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${NOISE}
      uniform vec3 lamp, hit, target, base; uniform float glow, spot, hint, time, mirror, ground, dim, bare, knife; uniform vec4 dots, band, frieze, lips; uniform float lipsFrom, bandFrom; uniform vec4 eyes[2]; varying vec3 vP, vN, vW; varying float vS;
      void main(){
        if (vP.x > knife) discard;
        if (!gl_FrontFacing) { if (knife > 1e3 || mirror > 0.) discard; gl_FragColor = vec4(1., .52, .25, 1.); return; } // sliced clay
        vec3 p = vP, n = normalize(vN);
        float low = noise(p * .05 + 3.), grit = noise(p * 1.7);
        n = bump(p, n, (1. - bare) * (.16 * grit + .5 * noise(p * vec3(.12, .5, .12))));
        vec3 a = base * (.84 + .22 * low + .08 * grit);
        // painted after the photo: a net of dots, red lips round the teeth, red eyes, a red band, a frieze
        float dd = dot(p, dots.xyz) + dots.w;
        if (dd > 0.) { vec2 c = cells(p / 4.7); a = mix(a, mix(vec3(.60, .42, .35), a * 1.22, smoothstep(.06, .15, c.y - c.x) * (1. - smoothstep(.52, .60, c.x))), smoothstep(0., 2.5, dd)); }
        vec3 red = vec3(.74, .12, .07) * (.75 + .25 * grit);
        float ld = dot(p, lips.xyz) + lips.w, mouth = (1. - smoothstep(10.4, 11., abs(ld))) * smoothstep(0., .8, p.z - lipsFrom);
        if (mouth > 0.) {
          float s = abs(fract(atan(p.x, p.z - 18.) * 8.5) - .5), bite = abs(ld) / 7.4; // two rows of pointed teeth
          vec3 inner = mix(vec3(.17, .02, .05), vec3(1., .95, .84), (1. - smoothstep(0., .06, s - .22 - .24 * bite)) * smoothstep(.05, .13, bite));
          a = mix(a, mix(red, inner, (1. - smoothstep(7.2, 7.7, abs(ld))) * smoothstep(5.2, 5.8, p.z - lipsFrom)), mouth);
        }
        for (int i = 0; i < 2; i++) { float e = distance(vec3(abs(p.x), p.yz), eyes[i].xyz) / eyes[i].w; a = mix(a, mix(vec3(.10, .01, .04), red * 1.15, smoothstep(.34, .42, e)), 1. - smoothstep(.95, 1.05, e)); }
        float bd = abs(dot(p, band.xyz) + band.w + 1.2 * noise(p * .12));
        a = mix(a, red, (1. - smoothstep(2.6, 3.2, bd)) * smoothstep(0., 1., p.z - bandFrom));
        float fd = dot(p, frieze.xyz) + frieze.w;
        if (fd > 0.) {
          float row = fd / 13., t = atan(p.x, p.z) * 9., k = fract(row), line = step(k, .12);
          float zig = smoothstep(.10, .14, abs(k - .55 - .28 * (abs(fract(t / 3.14 + floor(row) * .5) - .5) * 4. - 1.)));
          a = mix(a, mod(floor(row), 2.) < 1. ? vec3(.20, .07, .10) : vec3(.70, .13, .08), max(line, 1. - zig) * (.8 + .2 * grit));
        }
        a = mix(a, vec3(.60, .60, .64), bare); // before the paint: Meshy's plain grey
        // dusk outside: a lilac key, a pink rim, and the ground's own colour from below
        vec3 v = normalize(cameraPosition - vW), wn = n;
        float key = max(0., dot(wn, normalize(vec3(-.5, .75, .6)))), rim = pow(1. - max(0., dot(wn, v)), 2.6);
        vec3 c = a * (1. - .32 * dim) * (vec3(.24, .13, .27) + vec3(1., .74, 1.02) * key + vec3(.30, .06, .24) * max(0., -wn.y));
        c += vec3(1., .36, .72) * rim * .38 * (.35 + max(0., dot(wn, normalize(vec3(.8, .3, -.5)))));
        // candle light coming through the wall
        vec3 l = lamp - p; float d = length(l), through = max(0., dot(-n, l / d) * .8 + .2);
        float g = glow * through * 3700. / (d * d + 640.);
        g += glow * 520. / (d * d + 2600.); // a little finds its way into the head and the legs
        g *= mix(.22, 1., vS) * (.82 + .36 * noise(p * .11 + 20.));
        c += a * mix(vec3(1., .10, .03), vec3(1.25, .62, .16), clamp(g * .55, 0., 1.)) * g * 1.5;
        c += a * bare * (.35 + 1.1 * key);
        c += a * smoothstep(-4., 8., dd) * (1. - bare) * (.26 + .62 * key) * vec3(1., .90, .66); // the head stands clear of the dusk
        // where the lens is looking
        float s = distance(p, hit); c += vec3(1.3, .95, .5) * spot * (exp(-s * s / 60.) * .9 + .5 * exp(-pow(s - 15., 2.) / 3.));
        // the spot a stuck player is after
        c = 1. - exp(-c * 1.35);
        // the spot a player is after: painted over the glow, so it stays blue on lit clay
        float q = distance(p, target), ring = exp(-pow(q - 18. - 2.5 * sin(time * 2.), 2.) / 9.);
        c = mix(c, vec3(.05, .50, 1.), hint * min(1., 1.25 * ring + (.35 + .2 * sin(time * 4.)) * exp(-q * q / 120.)));
        float sink = clamp((ground - vW.y) / 80., 0., 1.);
        gl_FragColor = vec4(c, mirror > 0. ? .42 * (1. - sink) * (1. - sink) : 1.);
      }`,
  })
}
