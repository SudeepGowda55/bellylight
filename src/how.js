// The cutaway on the how page, drawn from the same files as the game. Scrolling moves it from photo to photos worth asking for.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { unzip, glb, VIEW } from './world.js'
import { tipOf, lookOf } from './score.js'

const RESULTS = [ // docs/stop-test.md, 5 mm wall. Jaguars at the size the game uses
  ['Cat', 16.7, 36.8, 20.1, true], ['Jaguar', 22.2, 53.6, 31.4, true], ['Standing jaguar', 13.5, 43.2, 29.9, true], ['Bird', 0.6, 5.1, 4.6, false], ['Frog', 0.8, 1.8, 1.0, false],
]
document.getElementById('results').innerHTML = RESULTS.map(([n, a, b, c, ok]) => `<tr><th scope="row">${n}</th><td>${a.toFixed(1)}%</td><td>${b.toFixed(1)}%</td><td><b>${c.toFixed(1)}%</b></td><td><span class="${ok ? 'in' : 'out'}">${ok ? 'in the game' : 'left out'}</span></td></tr>`).join('')

const canvas = document.getElementById('cut'), photo = document.getElementById('photo'), steps = [...document.querySelectorAll('.story article')]
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const dir = `${import.meta.env.BASE_URL}shells/cat`
const [shell, level, clay, rawGeo, skinGeo, roomGeo] = await Promise.all([
  fetch(`${dir}/shell.json`).then((r) => r.json()), fetch(`${dir}/level.json`).then((r) => r.json()),
  unzip(`${dir}/clay.i8.gz`), glb(`${dir}/raw.glb.gz`), glb(`${dir}/skin.glb.gz`), glb(`${dir}/room.glb.gz`)])
document.getElementById('tried').textContent = level.tried.toLocaleString('en'); document.getElementById('kept').textContent = level.kept.toLocaleString('en')

const gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
gl.localClippingEnabled = true
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, 10, 4000)
scene.environment = new THREE.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture
const sun = new THREE.DirectionalLight('#ffd9f0', 2.2); sun.position.set(200, 260, 220); scene.add(sun)

rawGeo.scale(...Array(3).fill(shell.scaleMmPerUnit))
for (const g of [rawGeo, skinGeo, roomGeo]) g.computeVertexNormals()
const knife = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 60) // keeps x below the constant
const grey = new THREE.MeshStandardMaterial({ color: '#9d8fa8', roughness: 0.6 })
const raw = new THREE.Mesh(rawGeo, grey), wire = new THREE.Mesh(rawGeo, new THREE.MeshBasicMaterial({ color: '#4a0f52', wireframe: true, transparent: true, opacity: 0 }))
const skin = new THREE.Mesh(skinGeo, new THREE.MeshStandardMaterial({ color: '#ffd9b4', roughness: 0.6, clippingPlanes: [knife], side: THREE.DoubleSide }))

// The slice: a sheet at the knife that shows clay wherever the distance file says clay
const [nx, ny, nz] = shell.grid.dims, tex = new THREE.Data3DTexture(new Uint8Array(clay).map((v) => v ^ 128), nz, ny, nx)
tex.format = THREE.RedFormat; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.unpackAlignment = 1; tex.needsUpdate = true
const U = { x: { value: 60 }, cover: { value: 0 }, lamp: { value: new THREE.Vector3() }, glow: { value: 0 } }
const slice = new THREE.Mesh(new THREE.PlaneGeometry(nz, ny).rotateY(Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: { ...U, map: { value: tex }, low: { value: new THREE.Vector3(...shell.grid.origin) }, size: { value: new THREE.Vector3(nx, ny, nz) } }, side: THREE.DoubleSide,
  vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
  fragmentShader: `precision highp sampler3D; varying vec3 w; uniform sampler3D map; uniform vec3 low, size;
    void main(){ vec3 t = (w - low + .5) / size; float d = (texture(map, t.zyx).r * 255. - 128.) * .1; if (d > 0.) discard;
      vec3 c = mix(vec3(1., .86, .52), vec3(.93, .33, .10), smoothstep(0., .7, -d)); gl_FragColor = vec4(c, 1.); }`,
}))
slice.position.set(0, shell.grid.origin[1] + (ny - 1) / 2, shell.grid.origin[2] + (nz - 1) / 2)
const room = new THREE.Mesh(roomGeo, new THREE.ShaderMaterial({
  uniforms: U,
  vertexShader: 'attribute float _cover; varying vec3 p, n; varying float a, b; void main(){ p = position; n = normal; float s = mod(_cover, 2.); b = s; a = step(1.5, mod(_cover, 4.)) * (1. - s); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `varying vec3 p, n; varying float a, b; uniform float x, cover, glow; uniform vec3 lamp;
    void main(){ if (p.x > x) discard; vec3 m = normalize(n), l = lamp - p; float d = length(l), key = max(0., dot(m, normalize(vec3(.8, .5, .4)))) * .75 + .35;
      vec3 clay = vec3(.88, .30, .12), map = mix(mix(vec3(.40, .16, .46), vec3(1., .50, .08), smoothstep(.4, .6, a)), vec3(.42, .93, 1.), smoothstep(.4, .6, b));
      vec3 c = mix(clay, map, cover) * key; c += mix(clay, map, cover) * vec3(1.4, 1., .6) * glow * max(0., dot(m, l / d)) * 900. / (d * d + 500.);
      gl_FragColor = vec4(1. - exp(-c * 1.7), 1.); }`,
}))
const brass = new THREE.MeshStandardMaterial({ color: '#ffc45e', metalness: 1, roughness: 0.25 })
const rod = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 190, 24).translate(0, 95, 0), brass)
const far = 48, cone = new THREE.Mesh(new THREE.ConeGeometry(Math.tan((VIEW / 2) * Math.PI / 180) * far, far, 48, 1, true).translate(0, -far / 2, 0), new THREE.MeshBasicMaterial({ color: '#7df3ff', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }))
scene.add(raw, wire, skin, slice, room, rod, cone)

const size = () => { gl.setPixelRatio(Math.min(devicePixelRatio, 1.75)); gl.setSize(canvas.clientWidth, canvas.clientHeight, false) }
size(); addEventListener('resize', size)
const near = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a))), soft = (k) => k * k * (3 - 2 * k), Y = new THREE.Vector3(0, 1, 0)
let at = 0
const shots = level.cards.filter((c) => c.pose.lens) // show the angled ones
function frame(ms) {
  requestAnimationFrame(frame)
  const H = innerHeight, box = canvas.getBoundingClientRect(); if (box.bottom < 0 || box.top > H) return
  // 0 photo, 1 model, 2 cut, 3 finder: whichever panel is mid-screen
  const line = innerWidth > 760 ? H / 2 : H * 0.78, first = steps[0].getBoundingClientRect(), want = Math.min(3, Math.max(0, (line - first.top - first.height / 2) / first.height))
  at += (want - at) * (calm ? 1 : 0.12)
  const show = soft(near(at, 0.3, 0.75)), mesh = soft(near(at, 0.75, 1.05)) * (1 - near(at, 1.2, 1.5)), cut = soft(near(at, 1.35, 1.95)), map = soft(near(at, 2.4, 2.85))
  photo.style.opacity = 1 - show; photo.style.transform = `scale(${1 - 0.12 * show})`; canvas.style.opacity = show
  raw.visible = at < 1.4; wire.visible = mesh > 0.01 && raw.visible; wire.material.opacity = mesh * 0.3
  skin.visible = slice.visible = room.visible = !raw.visible
  const x = 56 - 56 * cut; knife.constant = x; U.x.value = x; slice.position.x = x - 0.05; U.cover.value = map
  const t = ms / 1000, k = map > 0.5 && !calm ? Math.floor(t / 2) % shots.length : 0, pose = shots[k].pose
  const tip = new THREE.Vector3(...tipOf(shell.pivot, pose)), look = new THREE.Vector3(...lookOf(pose))
  rod.visible = cone.visible = cut > 0.98
  rod.position.copy(tip); rod.quaternion.setFromUnitVectors(Y, new THREE.Vector3(...pose.dir).negate())
  cone.position.copy(tip); cone.scale.setScalar(shots[k].mm / far); cone.quaternion.setFromUnitVectors(Y, look.negate()); U.lamp.value.copy(tip); U.glow.value = cut > 0.98 ? 1 : 0
  const wide = innerWidth > 760, a = ((38 + 40 * soft(near(at, 1.1, 2)) + (calm ? 0 : 5 * Math.sin(t * 0.4))) * Math.PI) / 180, dist = wide ? 620 : 900
  camera.aspect = box.width / box.height; camera.position.set(Math.sin(a) * dist, 90, Math.cos(a) * dist); camera.lookAt(0, 2, 0)
  camera.setViewOffset(box.width, box.height, wide ? -box.width * 0.17 : 0, wide ? 0 : box.height * 0.2, box.width, box.height)
  gl.render(scene, camera)
}
requestAnimationFrame(frame)
