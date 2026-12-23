// Loads the hollow animals and draws them: the outside in the whole window, the lens picture in a circle on top.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { makeField, travel } from './rod.js'
import { tipOf, lookOf, headUpOf, add, cross } from './score.js'
import { roomMaterial, skinMaterial, lodgerMaterial } from './clay.js'
import { buildLodgers } from './lodgers.js'
import { KINDS } from './kinds.js'

export const VIEW = 70 // degrees across the lens picture

/** Fetch and unpack. `tell(bytes)` hears about every piece as it arrives. */
export async function unzip(url, tell) {
  const res = await fetch(url)
  if (!res.ok) throw Error(`${url}: ${res.status}`)
  const counted = tell ? new Response(res.body.pipeThrough(new TransformStream({ transform(bit, out) { tell(bit.length); out.enqueue(bit) } }))) : res
  const buf = await counted.arrayBuffer(), head = new Uint8Array(buf, 0, 2)
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf // the host already unpacked it
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}
export const glb = async (url, tell) => (await new GLTFLoader().parseAsync(await unzip(url, tell), '')).scene.getObjectByProperty('isMesh', true).geometry

/** How clear each point is of lodgers: 0 right at one, 1 in the open. */
function shadeFrom(geo, lodgers, wall, inner, outer) {
  const p = geo.attributes.position, shade = new Float32Array(p.count).fill(1)
  for (let i = 0; i < p.count; i++) for (const { kind, at } of lodgers) {
    const d2 = (p.getX(i) - at[0]) ** 2 + (p.getY(i) - at[1]) ** 2 + (p.getZ(i) - at[2]) ** 2 - wall * wall, r = KINDS[kind].r
    if (d2 < (r * outer) ** 2) { const t = Math.max(0, (Math.sqrt(Math.max(0, d2)) / r - inner) / (outer - inner)); shade[i] = Math.min(shade[i], t * t * (3 - 2 * t)) }
  }
  geo.setAttribute('shade', new THREE.BufferAttribute(shade, 1))
}

const screenQuad = (uniforms, fragmentShader, extra = {}) => {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false, transparent: true, ...extra,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader,
  }))
  mesh.frustumCulled = false
  return mesh
}

export function createWorld(canvas) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  gl.autoClear = false
  let ratio = Math.min(devicePixelRatio, 1.75)
  const v3 = () => ({ value: new THREE.Vector3() }), f = (v = 0) => ({ value: v })
  const knife = f(1e4) // in the arrival the animal is cut open: clay with a larger x is not drawn
  const shared = { lamp: v3(), eye: v3(), mouth: v3(), knife }
  const skinU = { lamp: v3(), hit: v3(), target: v3(), glow: f(), spot: f(), hint: f(), time: f(), ground: f(), mirror: f(), dim: f(), bare: f(), knife }

  // Outside
  const behind = new THREE.Scene(), outside = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 10, 6000)
  const sky = screenQuad({ time: skinU.time, aspect: f(1), glow: skinU.glow, at: { value: new THREE.Vector2() }, dim: f() }, `
    varying vec2 vUv; uniform float time, aspect, glow, dim; uniform vec2 at;
    float h(float n){ return fract(sin(n * 91.7) * 4375.5); }
    void main(){
      vec2 p = vec2(vUv.x * aspect, vUv.y), a = vec2(at.x * aspect, at.y);
      vec3 c = mix(vec3(.50, .055, .36), vec3(.17, .02, .24), smoothstep(.18, 1., vUv.y));
      c = mix(c, vec3(.27, .025, .28), smoothstep(.34, 0., vUv.y));
      for (int i = 0; i < 15; i++) { // lanterns far out of focus
        float n = float(i), r = .035 + .07 * h(n + 3.);
        vec2 q = vec2(fract(h(n) + time * .0025 * (h(n + 9.) - .5)) * (aspect + .3) - .15, .42 + .55 * h(n + 5.) + .012 * sin(time * .25 + n));
        float d = length(p - q) / r;
        vec3 k = mix(vec3(1., .30, .55), vec3(1., .62, .22), h(n + 7.));
        c += k * (.075 + .05 * h(n + 2.)) * smoothstep(1., .86, d) * (.75 + .45 * smoothstep(.5, 1., d));
      }
      c += vec3(1., .42, .22) * glow * .30 * exp(-dot(p - a, p - a) * 9.);
      c *= 1. - dim * .35;
      c += (h(dot(gl_FragCoord.xy, vec2(.0137, .0719))) - .5) * .012;
      gl_FragColor = vec4(c, 1.);
    }`)
  behind.add(sky)

  // The name, painted on the dusk behind the animal and lit by its lamp
  const word = screenQuad({ map: { value: null }, box: { value: new THREE.Vector4(0, 0, 1, 1) }, at: sky.material.uniforms.at, aspect: sky.material.uniforms.aspect, glow: skinU.glow, show: f() }, `
    varying vec2 vUv; uniform sampler2D map; uniform vec4 box; uniform vec2 at; uniform float aspect, glow, show;
    void main(){
      vec2 t = (vUv - box.xy) / box.zw; if (min(t.x, t.y) < 0. || max(t.x, t.y) > 1.) discard;
      float a = texture2D(map, t).r, d = length((vUv - at) * vec2(aspect, 1.));
      vec3 c = mix(vec3(.93, .30, .58), vec3(1., .80, .42), exp(-d * d * 7.) * glow);
      c += vec3(1., .5, .2) * .35 * glow * exp(-d * d * 14.);
      gl_FragColor = vec4(c, a * show);
    }`)
  word.renderOrder = 1; behind.add(word)

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { lamp: skinU.lamp, glow: skinU.glow, size: f(60) }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: `varying vec3 w; uniform vec3 lamp; uniform float glow, size;
      void main(){ float r = length(w.xz) / size, l = length(w.xz - lamp.xz) / size;
        float foot = exp(-r * r * 1.6);
        vec3 c = vec3(.12, .01, .14) * foot + vec3(1., .40, .16) * glow * .55 * exp(-l * l * .55);
        gl_FragColor = vec4(c, max(foot * .72, glow * .5 * exp(-l * l * .55))); }`,
  }))
  floor.renderOrder = -8; outside.add(floor)

  const motes = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    uniforms: { time: skinU.time, size: f(1) }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 seed; uniform float time, size; varying float a; varying vec3 k;
      void main(){ vec3 p = position + 14. * vec3(sin(time * .21 * seed.x + seed.y * 6.), sin(time * .17 * seed.z + seed.w * 6.), cos(time * .19 * seed.y + seed.x * 6.));
        a = .25 + .75 * pow(.5 + .5 * sin(time * (.5 + seed.z) + seed.w * 40.), 3.); k = mix(vec3(1., .36, .62), vec3(1., .74, .32), step(.45, seed.x));
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = size * (1.2 + 3. * seed.w) * 700. / -v.z; }`,
    fragmentShader: 'varying float a; varying vec3 k; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(k, a * smoothstep(1., 0., d) * .8); }',
  }))
  const N = 260, place = new Float32Array(N * 3).map((_, i) => (Math.random() - 0.5) * (i % 3 === 1 ? 330 : 620))
  motes.geometry.setAttribute('position', new THREE.BufferAttribute(place, 3))
  motes.geometry.setAttribute('seed', new THREE.BufferAttribute(new Float32Array(N * 4).map(Math.random), 4))
  motes.frustumCulled = false; outside.add(motes)

  // The rod outside the neck: brass tube, dark grip, aqua notch on the side the lens leans to
  const pmrem = new THREE.PMREMGenerator(gl)
  outside.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture
  const rod = new THREE.Group(), metal = (color, roughness, metalness = 1) => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.9 })
  const part = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; rod.add(m); return m }
  const brass = metal('#ffb84d', 0.22), plum = metal('#4a0f52', 0.28, 0.6), aqua = new THREE.MeshBasicMaterial({ color: '#7df3ff' })
  part(new THREE.CylinderGeometry(2.5, 2.5, 164, 32), brass, 82)
  part(new THREE.CylinderGeometry(6.2, 5.4, 46, 40), plum, 184)
  for (const y of [160, 208]) part(new THREE.TorusGeometry(6, 1.1, 12, 40).rotateX(Math.PI / 2), brass, y)
  part(new THREE.SphereGeometry(6.2, 32, 16), brass, 212)
  part(new THREE.CapsuleGeometry(1.3, 30, 6, 12), aqua, 184).position.z = 5.9
  outside.add(rod)

  // Inside
  const inside = new THREE.Scene(), lens = new THREE.PerspectiveCamera(VIEW, 1, 0.6, 400)
  const film = new THREE.WebGLRenderTarget(16, 16, { samples: 4 }), still = new THREE.WebGLRenderTarget(560, 560, { samples: 4 })
  const glassU = { map: { value: film.texture }, px: f(1), flash: f(), open: f(1) }
  const glass = screenQuad(glassU, `varying vec2 vUv; uniform sampler2D map; uniform float px, flash, open;
    void main(){ vec2 q = (vUv - .5) * 2.; float r = length(q), edge = fwidth(r);
      vec3 c = texture2D(map, vUv).rgb;
      c *= 1. - .55 * smoothstep(.62, 1.05, r);
      c += vec3(.55, .35, .75) * .10 * smoothstep(.86, 1., r) * smoothstep(-.2, 1., q.y);
      c = mix(c, vec3(1., .95, .86), flash);
      gl_FragColor = vec4(c, 1. - smoothstep(open - edge * 1.5, open, r)); }`)
  const glassScene = new THREE.Scene().add(glass), flat = new THREE.Camera()

  let now = null // the animal on the table
  const cache = new Map()

  function load(name, look, tell) {
    if (!cache.has(name)) cache.set(name, (async () => {
      const dir = `${import.meta.env.BASE_URL}shells/${name}`
      const [shell, level, clay, skinGeo, roomGeo] = await Promise.all([
        fetch(`${dir}/shell.json`).then((r) => r.json()), fetch(`${dir}/level.json`).then((r) => r.json()),
        unzip(`${dir}/clay.i8.z`, tell), glb(`${dir}/skin.glb.z`, tell), glb(`${dir}/room.glb.z`, tell)])
      for (const g of [skinGeo, roomGeo]) g.computeVertexNormals()
      shadeFrom(roomGeo, level.lodgers, 0, 0.55, 1.5); shadeFrom(skinGeo, level.lodgers, shell.wallMm, 0.5, 1.15)
      const out = new THREE.Group(), room = new THREE.Group(), fitting = new THREE.Group() // fitting: the lid, which is ours and not Meshy's
      const skinMat = skinMaterial(skinU, look.paint, look.skin), roomMat = roomMaterial(shared, look.wall)
      const mirrorMat = skinMaterial({ ...skinU, mirror: f(1) }, look.paint, look.skin); mirrorMat.transparent = true
      skinGeo.computeBoundingBox()
      const box = skinGeo.boundingBox, skin = new THREE.Mesh(skinGeo, skinMat), mirror = new THREE.Mesh(skinGeo, mirrorMat)
      mirror.scale.y = -1; mirror.position.y = 2 * box.min.y; mirror.renderOrder = -7
      if (shell.open) { // a wide mouth gets a lid that holds the rod
        const r = shell.hole.radiusMm + 1.5, lid = new THREE.CylinderGeometry(r, r, 5, 64), stand = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...shell.neckAxis))
        lid.setAttribute('paint', new THREE.Float32BufferAttribute(Array.from({ length: lid.attributes.position.count }, () => [0.42, 0.10, 0.42, 0.7]).flat(), 4))
        lid.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...shell.pivot).addScaledVector(new THREE.Vector3(...shell.neckAxis), -1), stand, new THREE.Vector3(1, 1, 1)))
        room.add(new THREE.Mesh(lid, lodgerMaterial(shared))); fitting.add(new THREE.Mesh(lid, plum))
        for (const [ringR, tube] of [[r, 1.6], [6, 1.5]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(ringR, tube, 12, 72).rotateX(Math.PI / 2), brass); ring.quaternion.copy(stand); ring.position.set(...shell.pivot).addScaledVector(new THREE.Vector3(...shell.neckAxis), 1.6); fitting.add(ring) }
      }
      const throat = new THREE.Mesh(roomGeo, roomMat) // seen from outside through the neck, or when cut open
      const lodgers = buildLodgers(level.lodgers, lodgerMaterial(shared)), guests = lodgers.clone(); guests.visible = false
      return { name, look, shell, level, fitting, guests, field: makeField(shell, new Int8Array(clay)), box, height: box.max.y - box.min.y,
        out: out.add(skin, mirror, throat, fitting, guests), room: room.add(new THREE.Mesh(roomGeo, roomMat), lodgers) }
    })().catch((e) => { cache.delete(name); throw e })) // so the next call tries again
    return cache.get(name)
  }
  function show(animal) {
    if (now) { outside.remove(now.out); inside.remove(now.room) }
    now = animal
    outside.add(now.out); inside.add(now.room)
    shared.mouth.value.set(...now.shell.pivot)
    skinU.ground.value = now.box.min.y; floor.position.y = now.box.min.y; floor.material.uniforms.size.value = now.height * 0.34
    rod.position.set(...now.shell.pivot)
  }

  const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3(), basis = new THREE.Matrix4()
  function aim(pose) {
    const tip = tipOf(now.shell.pivot, pose), look = lookOf(pose), head = headUpOf(pose), side = cross(look, head)
    lens.position.set(...tip); lens.up.set(...head); lens.lookAt(...add(tip, look)); lens.updateMatrixWorld()
    const off = Math.min(6, Math.max(0, now.field(...tip)) * 0.8)
    const lamp = add(add(tip, head, off * 0.8), side, off * 0.6)
    shared.lamp.value.set(...lamp); shared.eye.value.set(...tip)
    return { tip, look }
  }
  function shoot(target, pose) {
    aim(pose)
    gl.setRenderTarget(target); gl.setClearColor(0xa884d8, 1); gl.clear(); gl.render(inside, lens); gl.setRenderTarget(null)
  }

  /** A round print of what this pose sees. */
  function photo(pose) {
    shoot(still, pose)
    const n = still.width, px = new Uint8Array(n * n * 4); gl.readRenderTargetPixels(still, 0, 0, n, n, px)
    const c = document.createElement('canvas'); c.width = c.height = n
    const g = c.getContext('2d'), img = g.createImageData(n, n)
    for (let y = 0; y < n; y++) img.data.set(px.subarray((n - 1 - y) * n * 4, (n - y) * n * 4), y * n * 4)
    g.putImageData(img, 0, 0)
    const shade = g.createRadialGradient(n / 2, n / 2, n * 0.31, n / 2, n / 2, n * 0.52)
    shade.addColorStop(0, 'rgba(20,0,20,0)'); shade.addColorStop(1, 'rgba(20,0,20,.55)'); g.fillStyle = shade; g.fillRect(0, 0, n, n)
    return c.toDataURL('image/jpeg', 0.86)
  }

  const size = () => { gl.setPixelRatio(ratio); gl.setSize(innerWidth, innerHeight, false) }
  size(); addEventListener('resize', size)

  /**
   * One frame. `stage` and `eye` are screen rectangles { x, y, w, h } in CSS pixels: where the animal and the lens picture go.
   * `turn` and `tilt` place the outside camera, in degrees.
   */
  function frame({ pose, stage, eye, turn, tilt = 12, time, glow, spot = 0, hint = 0, target, flash = 0, open = 1, title = 0, dim = 0, bare = 0, cut = 1e4 }) {
    const W = innerWidth, H = innerHeight
    const { tip, look } = aim(pose)
    skinU.time.value = time; skinU.glow.value = glow; skinU.spot.value = spot; skinU.hint.value = hint
    skinU.lamp.value.set(...tip); skinU.bare.value = bare; knife.value = cut; now.guests.visible = cut < 1e3; now.fitting.visible = bare < 1 || cut < 1e3
    const mm = travel(now.field, tip, look, 0, 120); skinU.hit.value.set(...add(tip, look, mm))
    if (target) skinU.target.value.set(...target)
    // rod outside: points back out of the neck, notch towards the lean of the lens
    up.set(...pose.dir).negate(); back.set(...pose.up); right.crossVectors(up, back)
    rod.quaternion.setFromRotationMatrix(basis.makeBasis(right, up, back)); rod.position.set(...add(now.shell.pivot, pose.dir, pose.depth - 1))
    // camera: the animal fills `stage`, wherever that is
    const tall = now.shell.open ? 1 : 0, mid = now.box.min.y + now.height * (0.54 + 0.12 * tall), span = now.height * (1.5 + 0.25 * tall), a = (turn * Math.PI) / 180, e = (tilt * Math.PI) / 180
    const fit = Math.min(stage.h, stage.w * 1.36), full = (span * H) / fit, dist = full / 2 / Math.tan((camera.fov * Math.PI) / 360)
    camera.aspect = W / H; camera.position.set(Math.sin(a) * Math.cos(e) * dist, mid + Math.sin(e) * dist, Math.cos(a) * Math.cos(e) * dist); camera.lookAt(0, mid, 0)
    camera.setViewOffset(W, H, W / 2 - (stage.x + stage.w / 2), H / 2 - (stage.y + stage.h / 2), W, H)
    camera.updateMatrixWorld(); motes.material.uniforms.size.value = ratio * (fit / H)
    back.set(...tip).project(camera)
    const su = sky.material.uniforms; su.at.value.set(back.x / 2 + 0.5, back.y / 2 + 0.5); su.aspect.value = W / H; su.dim.value = skinU.dim.value = dim
    word.material.uniforms.show.value = title; word.visible = title > 0.01 && !!word.material.uniforms.map.value
    gl.setViewport(0, 0, W, H); gl.setClearColor(0x2a0633, 1); gl.clear(); gl.render(behind, flat); gl.render(outside, camera)
    if (eye && open > 0.01) {
      const n = Math.max(16, Math.round(eye.w * ratio)); if (film.width !== n) film.setSize(n, n)
      shoot(film, pose)
      glassU.flash.value = flash; glassU.open.value = open
      gl.setViewport(eye.x, H - eye.y - eye.h, eye.w, eye.h); gl.render(glassScene, flat); gl.setViewport(0, 0, W, H)
    }
    return { lampX: (back.x / 2 + 0.5) * W, hit: skinU.hit.value.toArray() }
  }

  /** Paint the page's title into the scene, in the place its element holds. */
  function setTitle(el) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), k = 2, c = document.createElement('canvas')
    c.width = Math.ceil(r.width * k); c.height = Math.ceil(r.height * 1.2 * k) // room for the tails of y and g
    const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; g.letterSpacing = s.letterSpacing; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
    g.fillText(el.textContent, r.width / 2, r.height * 0.797)
    const u = word.material.uniforms; u.map.value?.dispose(); u.map.value = new THREE.CanvasTexture(c)
    u.box.value.set(r.x / innerWidth, 1 - (r.y + r.height * 1.2) / innerHeight, r.width / innerWidth, (r.height * 1.2) / innerHeight)
  }

  return { load, show, photo, frame, setTitle, slower() { if (ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); size() } }, get ratio() { return ratio }, gl }
}
