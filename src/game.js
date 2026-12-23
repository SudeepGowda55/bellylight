import animals from '../pipeline/animals.json'
import { createWorld, VIEW } from './world.js'
import { maxDepth } from './rod.js'
import { judge, turn, cross, unit, dot, add, anyUp, angle, lookOf } from './score.js'
import { KINDS } from './kinds.js'
import * as sound from './sound.js'

const $ = (id) => document.getElementById(id), body = document.body
const ORDER = Object.keys(animals).filter((n) => animals[n].look)
const MIN = 12, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(hover: none)').matches

let world
try { world = createWorld($('world')) } catch (e) {
  $('broken').hidden = false; $('broken').textContent = 'This browser has 3D graphics (WebGL) switched off, and the game needs it.'
  throw e
}

// ---- state
let deck = [] // every card: { animal, card }
let at = 0, animal = null, card = null, prints = [] // prints[i] = { src, shots, caption }
let mode = 'home' // home, arrive, aim, moving, won, album
let shots = 0, misses = 0, still = 0, idle = 0, touched = false, winTimer = 0
let pose = { dir: [0, -1, 0], up: [0, 0, 1], depth: 40, lens: 30 }, lensTo = 30, ringTurn = 0
let glow = 0, glowTo = 1, spot = 0, hint = 0, flash = 0, open = 0, title = 0, near = 0, orbit = 0, orbitTo = 0, heldOrbit = false
let stage = { x: 0, y: 0, w: innerWidth, h: innerHeight }, hit = [0, 0, 0]

const save = () => { try { localStorage.setItem('bellylight', JSON.stringify(prints)) } catch { /* private window: the game still runs, it just forgets */ } }
const saved = () => { try { const p = JSON.parse(localStorage.getItem('bellylight')); return Array.isArray(p) ? p.filter((x) => typeof x?.src === 'string' && x.src.startsWith('data:image/') && Number.isInteger(x.shots) && typeof x.caption === 'string') : [] } catch { return [] } }

const cap = (s) => s[0].toUpperCase() + s.slice(1)
const captionOf = (c) => { const [a, b] = [...new Set(c.sees)].map((k) => KINDS[k].name); return `${cap(a)} and ${b}` }

// ---- moving the rod. Walls push back: a swing into clay slides the tip up the wall, a swing into the rim stops
function limit() { return maxDepth(animal.field, animal.shell.pivot, pose.dir) }
function swing(right, upwards) {
  const steps = Math.ceil(Math.max(Math.abs(right), Math.abs(upwards)) / 1.5)
  for (let i = 0; i < steps; i++) for (const [axis, deg] of [[pose.up, -right / steps], [cross(pose.dir, pose.up), upwards / steps]]) {
    if (!deg) continue
    const dir = unit(turn(pose.dir, axis, deg)), room = maxDepth(animal.field, animal.shell.pivot, dir)
    if (room < MIN) { sound.scrape(); continue }
    if (room < pose.depth) { pose.depth = room; sound.scrape() }
    let up = turn(pose.up, axis, deg); up = unit(add(up, dir, -dot(up, dir)))
    pose = { ...pose, dir, up }
  }
}
function slide(mm) {
  const max = limit(), to = Math.min(max, Math.max(MIN, pose.depth + mm))
  mm > 0 && to === max && pose.depth < max ? sound.scrape() : to !== pose.depth && sound.slide()
  pose.depth = to
}
/** Turn the ring, and with it the picture, clockwise by this many degrees. */
function roll(deg) { ringTurn += deg; pose.up = unit(turn(pose.up, pose.dir, -deg)); sound.tick() }

const lesson = () => card?.lesson
const can = { roll: () => mode === 'aim', slide: () => mode === 'aim' && lesson() !== 'roll', swing: () => mode === 'aim' && !['roll', 'slide'].includes(lesson()), shoot: () => mode === 'aim' && !['roll', 'slide', 'swing'].includes(lesson()) }
const used = () => { idle = 0; touched = true }

// ---- the flow of a game
const SAY = {
  roll: ['Turn the ring', 'The lens looks off to one side of the rod.'],
  slide: ['Now slide the rod', 'In and out, and keep turning.'],
  swing: ['Now swing it', touch ? 'Drag the picture. The rod tips in the neck.' : 'Drag the picture, or use the arrow keys.'],
  straight: ['Straight lens', touch ? 'It sees only what the rod points at. Match the photo, then press the button.' : 'It sees only what the rod points at. Match the photo, then press the button or Space.'],
}
function say(head, text = '', good = false) {
  const n = $('note'); n.children[0].textContent = head; n.children[1].textContent = text
  n.classList.toggle('good', good); n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop')
}

async function begin(i) {
  at = i; clearTimeout(winTimer)
  if (i >= deck.length) return finish()
  let next
  while (!next) try { next = await world.load(deck[i].animal, animals[deck[i].animal].look) } catch { say('The next animal did not load', 'Trying again.'); await new Promise((r) => setTimeout(r, 2500)) }
  if (next !== animal || mode === 'home') await arrive(next)
  card = deck[i].card; shots = 0; misses = 0; still = 0; idle = 0; touched = false; hint = 0
  body.classList.remove('compare')
  body.classList.toggle('no-slide', lesson() === 'roll'); body.classList.toggle('no-swing', lesson() === 'slide'); body.classList.toggle('no-shutter', ['roll', 'slide', 'swing'].includes(lesson()))
  $('wanted').src = $('ghost').src = world.photo(card.pose); $('caption').textContent = captionOf(card)
  $('card').parentElement.classList.remove('deal'); void $('card').offsetWidth; $('card').parentElement.classList.add('deal')
  const after = deck[i - 1]?.card.lesson === 'straight'
  say(...(SAY[lesson()] ?? (after ? ['Angled lens again', 'It reaches walls the straight one cannot.'] : ['Find this spot', 'Swing, slide and turn until your picture matches.'])))
  drawStrip()
  lensTo = lesson() === 'straight' ? 0 : 30
  mode = 'moving'
  if (card.start) await carry(card.start)
  mode = 'aim'
}

/** Draw the rod up, point it, and put it back down, so it never crosses clay. */
function carry(to) {
  const from = { ...pose }, t0 = performance.now(), long = calm ? 1 : 1100, turnBy = angle(from.dir, to.dir), axis = turnBy > 0.01 ? unit(cross(from.dir, to.dir)) : from.up
  const mid = Math.min(MIN + 4, from.depth, to.depth), carried = turn(from.up, axis, turnBy)
  const s = dot(cross(carried, to.up), to.dir), rest = (Math.atan2(s, dot(carried, to.up)) * 180) / Math.PI
  return new Promise((done) => {
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / long), e = k * k * (3 - 2 * k), dir = unit(turn(from.dir, axis, turnBy * e))
      pose = { ...pose, dir, up: unit(turn(turn(from.up, axis, turnBy * e), dir, rest * e)), depth: k < 0.4 ? from.depth + (mid - from.depth) * (k / 0.4) : k > 0.6 ? mid + (to.depth - mid) * ((k - 0.6) / 0.4) : mid }
      if (k < 1) return requestAnimationFrame(step)
      pose = { ...pose, dir: to.dir, up: to.up, depth: to.depth }; ringTurn = Math.round(ringTurn / 360) * 360; done()
    }
    step()
  })
}

const wait = (ms) => new Promise((r) => setTimeout(r, calm ? ms * 0.6 : ms))
async function arrive(next) {
  const first = mode === 'home'
  mode = 'arrive'; body.className = 'play arriving'
  if (next !== animal) { if (animal) { glowTo = 0; await wait(500) } place(next) }
  $('arrival').children[0].textContent = next.look.title; $('arrival').children[1].textContent = next.look.about
  glowTo = 1; sound.wake()
  await wait(first ? 1700 : 2300)
  body.classList.remove('arriving')
}
function place(next) {
  animal = next; world.show(next)
  const dir = next.shell.neckAxis.map((v) => -v)
  pose = { dir, up: anyUp(dir), depth: 30, lens: pose.lens }; orbit = orbitTo = next.look.turn
}

function shoot() {
  if (mode !== 'aim') return
  shots++; flash = 0.9; sound.shutter()
  const r = judge(animal.field, animal.shell.pivot, pose, card)
  if (r.ok) return win()
  misses++; sound.no(); idle = 0
  const { centre, angle: skew, distance } = r.errors, wild = !r.clear || centre > 3.2 || skew > 3.2 || distance > 3
  const good = [centre <= 1 && 'centred', skew <= 1 && 'square-on', distance <= 1 && 'the right distance'].filter(Boolean).join(' and ')
  const why = { centre: 'Bring the middle of the photo to the middle of your picture', angle: 'Look at it from another side: move the rod, then turn the ring', distance: r.tooClose ? 'Back off a little' : 'Get a little closer' }[r.off]
  const help = misses >= 2 ? ` The blue ring on ${animal.look.title.toLowerCase()} marks the spot: bring your light to it.` : ''
  wild ? say('Another part of the belly', (misses >= 2 ? '' : 'Look for the same beads and beetles.') + help)
    : say(good ? `${cap(good)}, but ${{ centre: 'not centred', angle: 'not square-on', distance: r.tooClose ? 'too close' : 'too far' }[r.off]}` : 'Nearly', `${why}.` + help)
}

function win() {
  mode = 'won'; hint = 0; sound.yes(); glow = 2.6; body.classList.remove('compare')
  const src = world.photo(pose)
  prints[at] = { src, shots, caption: captionOf(card) }; save()
  say(shots === 1 ? 'Got it' : `Got it, in ${shots} shots`, '', true)
  fly(src, $('strip').children[at])
  winTimer = setTimeout(() => begin(at + 1), 2100)
}
function fly(src, to) {
  const a = $('lens').getBoundingClientRect(), b = to.getBoundingClientRect(), img = new Image()
  img.src = src; img.className = 'fly'; img.alt = ''
  Object.assign(img.style, { left: `${a.x}px`, top: `${a.y}px`, width: `${a.width}px`, height: `${a.height}px` }); body.append(img)
  const k = b.width / a.width, x = b.x + b.width / 2 - a.x - a.width / 2, y = b.y + b.height / 2 - a.y - a.height / 2
  img.animate([{ transform: 'scale(1.02)' }, { transform: 'scale(.86) rotate(-4deg)', offset: 0.45 }, { transform: `translate(${x}px, ${y}px) scale(${k})` }], { duration: calm ? 1 : 1300, easing: 'cubic-bezier(.6,0,.3,1)' }).onfinish = () => { img.remove(); drawStrip() }
}
function drawStrip() {
  $('strip').replaceChildren(...deck.flatMap(({ animal: name }, i) => {
    const li = document.createElement('li'); if (prints[i]) { li.className = 'got'; li.style.backgroundImage = `url(${prints[i].src})` } else if (i === at) li.className = 'now'
    li.title = prints[i]?.caption ?? (i === at ? 'This photo' : 'Still to take')
    if (i && deck[i - 1].animal !== name) li.classList.add('gap')
    return [li]
  }))
}

function finish() {
  mode = 'album'; body.className = 'album'; glowTo = 1.5; sound.done()
  const total = prints.reduce((s, p) => s + p.shots, 0), clean = prints.filter((p) => p.shots === 1).length
  $('tally').textContent = `${prints.length} photos in ${total} shots. ${clean} came out right first time.`
  $('prints').replaceChildren(...prints.map((p) => {
    const li = document.createElement('li'), img = new Image(), small = document.createElement('small')
    img.src = p.src; img.alt = `Your photo of ${p.caption.toLowerCase()}`; small.textContent = p.shots === 1 ? 'first shot' : `${p.shots} shots`
    li.append(img, p.caption, small); return li
  }))
  $('album').scrollTop = 0
}
/** The contact sheet as a picture to keep. */
async function saveSheet() {
  const cols = 4, w = 300, rows = Math.ceil(prints.length / cols), c = document.createElement('canvas'), g = c.getContext('2d')
  c.width = cols * w + 80; c.height = rows * (w + 34) + 190
  g.fillStyle = '#fffaf2'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#2b0730'
  g.font = '400 74px Rakkas'; g.fillText('Bellylight', 52, 104); g.font = '26px "Afacad Variable"'; g.textAlign = 'right'; g.fillText($('tally').textContent, c.width - 54, 98); g.textAlign = 'center'
  await Promise.all(prints.map(async (p, i) => {
    const img = new Image(); img.src = p.src; await img.decode()
    const x = 40 + (i % cols) * w + w / 2, y = 150 + Math.floor(i / cols) * (w + 34) + 130
    g.save(); g.beginPath(); g.arc(x, y, 130, 0, 7); g.clip(); g.drawImage(img, x - 130, y - 130, 260, 260); g.restore()
    g.font = '21px "Afacad Variable"'; g.fillText(p.shots === 1 ? 'first shot' : `${p.shots} shots`, x, y + 160)
  }))
  c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'bellylight-contact-sheet.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) })
}

// ---- hands: pointer
const lensEl = $('lens'), ring = $('ring')
const polar = (e) => { const r = lensEl.getBoundingClientRect(), x = e.clientX - r.x - r.width / 2, y = e.clientY - r.y - r.height / 2; return { x, y, r: Math.hypot(x, y) / (r.width / 2), a: (Math.atan2(y, x) * 180) / Math.PI, d: r.width } }
const spin = (from, to) => ((to - from + 540) % 360) - 180
function grab(el, start, move) {
  let last = null, id = null
  el.addEventListener('pointerdown', (e) => { if (id !== null || e.button) return; id = e.pointerId; try { el.setPointerCapture(id) } catch { /* pointer already gone */ } sound.wake(); last = start(e); e.preventDefault() })
  el.addEventListener('pointermove', (e) => { if (e.pointerId === id && last) last = move(e, last) ?? last })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, (e) => { if (e.pointerId === id) { id = null; last = null } })
}
grab(ring, (e) => { const p = polar(e); return { ...p, turning: p.r > 0.9 || !can.swing() } }, (e, last) => {
  const p = polar(e), out = { ...p, turning: last.turning }
  if (last.turning) { if (can.roll() && p.r > 0.08) { roll(spin(last.a, p.a)); used() } } else if (can.swing()) {
    // one to one: the clay under the finger stays under the finger
    const k = VIEW / p.d / (1 + pose.depth / 38)
    swing(-(p.x - last.x) * k, (p.y - last.y) * k); used()
  }
  return out
})
const RANGE = () => animal.level.reach
const slideTo = (e) => { const r = $('slider').getBoundingClientRect(), k = r.width > r.height ? (e.clientX - r.x - 24) / (r.width - 48) : (e.clientY - r.y - 24) / (r.height - 48); if (can.slide()) { slide(MIN + Math.min(1, Math.max(0, k)) * (RANGE() - MIN) - pose.depth); used() } return e }
grab($('slider'), slideTo, slideTo)
grab($('stage'), (e) => e.clientX, (e, x) => { orbit -= (e.clientX - x) * 0.5; orbitTo = orbit; heldOrbit = true; return e.clientX })
addEventListener('wheel', (e) => { if (mode !== 'aim') return; const d = Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 30 : 1))); can.slide() ? slide(d * 0.06) : roll(d * 0.12); used() }, { passive: true })
$('shutter').addEventListener('click', () => { sound.wake(); if (can.shoot()) shoot() })
const compare = (v) => body.classList.toggle('compare', v && mode === 'aim')
grab($('card'), () => { compare(true); return true }, () => true)
for (const t of ['pointerup', 'pointercancel']) $('card').addEventListener(t, () => compare(false))
$('card').addEventListener('contextmenu', (e) => e.preventDefault())

// ---- hands: keyboard. Held keys move steadily; a single press still moves a little
const held = new Set()
const KEYS = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, KeyA: 1, KeyD: 1, KeyQ: 1, KeyE: 1, KeyW: 1, KeyS: 1 }
function keyStep(code, n) { // n = 1 is one sixtieth of a second
  const sw = can.swing(), sl = can.slide(), side = { ArrowLeft: -1, ArrowRight: 1 }[code], lift = { ArrowUp: 1, ArrowDown: -1 }[code]
  if (side) sw ? swing(side * 0.45 * n, 0) : can.roll() && roll(-side * 1.5 * n)
  else if (lift) sw ? swing(0, lift * 0.45 * n) : sl && slide(-lift * 0.55 * n)
  else if (code === 'KeyA' || code === 'KeyQ') can.roll() && roll(-1.5 * n)
  else if (code === 'KeyD' || code === 'KeyE') can.roll() && roll(1.5 * n)
  else if (code === 'KeyW') sl && slide(-0.55 * n)
  else if (code === 'KeyS') sl && slide(0.55 * n)
}
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (KEYS[e.code] && body.classList.contains('play')) { e.preventDefault(); if (!e.repeat) { held.add(e.code); keyStep(e.code, 2); used() } return }
  if (e.repeat) return
  if (e.code === 'Space' || e.code === 'Enter') {
    if (body.classList.contains('play') && !(e.target.closest?.('a, #mute, #brand'))) { e.preventDefault(); sound.wake(); if (can.shoot()) shoot() }
  } else if (e.code === 'KeyC') compare(true)
  else if (e.code === 'KeyM') setMute(sound.toggle())
})
addEventListener('keyup', (e) => { held.delete(e.code); if (e.code === 'KeyC') compare(false) })
addEventListener('blur', () => { held.clear(); compare(false) })

// ---- buttons
const setMute = (off) => { $('mute').classList.toggle('off', off); $('mute').setAttribute('aria-label', off ? 'Turn sound on' : 'Turn sound off') }
setMute(sound.muted()); $('mute').addEventListener('click', () => setMute(sound.toggle()))
const goHome = () => { clearTimeout(winTimer); if (mode === 'moving' || mode === 'arrive') return; mode = 'home'; card = null; hint = 0; glowTo = 1; body.className = 'home'; homeButtons() }
function homeButtons() { const some = prints.length > 0 && prints.length < deck.length; $('start').textContent = some ? 'Carry on' : 'Look inside'; $('start').disabled = false; $('again').hidden = !some }
$('brand').addEventListener('click', goHome)
$('start').addEventListener('click', () => { if (mode !== 'home') return; sound.wake(); if (prints.length >= deck.length) prints = []; begin(prints.length) })
const restart = () => { prints = []; save(); sound.wake(); mode = 'home'; begin(0) }
$('again').addEventListener('click', restart); $('replay').addEventListener('click', restart); $('save').addEventListener('click', saveSheet)

$('knurl').innerHTML = Array.from({ length: 60 }, (_, i) => `<path d="M0 ${i % 5 ? -56.6 : -57.4}V${i % 5 ? -53.4 : -51.8}" transform="rotate(${i * 6})" stroke="${i ? '#ffb9e0' : '#7df3ff'}" stroke-opacity="${i ? 0.5 : 1}" stroke-width="${i ? 0.55 : 2.6}" stroke-linecap="round"/>`).join('')

// ---- every frame
let then = performance.now(), slow = 0
const ease = (dt, rate) => 1 - Math.exp(-dt * rate)
function frame(now) {
  requestAnimationFrame(frame)
  const real = (now - then) / 1000, dt = Math.min(0.05, real); then = now
  if (!animal) return
  slow = real > 0.028 ? slow + Math.min(real, 0.25) : Math.max(0, slow - 0.02); if (slow > 1.5) { slow = 0; world.slower() } // 1.5 s of slow frames: draw fewer pixels
  const t = now / 1000
  for (const k of held) { keyStep(k, dt * 60); used() }
  if (mode === 'home') { // the lamp wanders by itself, along ways the rod can really go
    const axis = animal.shell.neckAxis.map((v) => -v), side = anyUp(axis), s = t * (calm ? 0.05 : 0.42)
    const dir = unit(turn(axis, unit(turn(side, axis, s * 57)), 15 + 9 * Math.sin(s * 1.7)))
    const max = maxDepth(animal.field, animal.shell.pivot, dir); if (max > MIN) pose = { dir, up: anyUp(dir), depth: Math.min(max, 52 + 22 * Math.sin(s * 1.1)), lens: 30 }
  } else pose.lens += (lensTo - pose.lens) * ease(dt, 7)

  if (mode === 'aim' && card) {
    const r = judge(animal.field, animal.shell.pivot, pose, card), worst = r.errors[r.off]
    near = r.clear ? Math.max(0, 1 - Math.max(0, worst - 0.5) / 4) : 0
    if (['roll', 'slide', 'swing'].includes(lesson())) { // lessons: the shutter fires by itself once the pictures agree
      still = r.ok && worst < 0.7 ? still + real : 0
      if (still > 0.3) shoot()
    } else near = 0
    idle += real
    if (idle > 25 && !misses && !lesson()) { say('Stuck?', touch ? 'Hold your finger on the photo to lay it over your picture.' : 'Hold C, or press on the photo, to lay it over your picture.'); idle = -1e9 }
  } else if (mode !== 'won') near = 0
  const coach = mode === 'aim' && lesson() && (!touched || idle > 5) ? lesson() : ''
  for (const c of ['roll', 'slide', 'swing']) body.classList.toggle(`coach-${c}`, coach === c)

  const playing = body.classList.contains('play') && !body.classList.contains('arriving')
  glow += (glowTo - glow) * ease(dt, 2.6); spot += ((playing ? 1 : 0) - spot) * ease(dt, 3); hint += ((mode === 'aim' && misses >= 2 ? 1 : 0) - hint) * ease(dt, 3)
  flash *= 1 - ease(dt, 7); open += ((playing ? 1 : 0) - open) * ease(dt, 5); title += ((mode === 'home' ? 1 : 0) - title) * ease(dt, 6)
  // the animal turns so the light, or the marked spot, faces us
  if (playing && !heldOrbit) {
    const to = misses >= 2 && mode === 'aim' ? card.at : hit, want = (Math.atan2(to[0], to[2]) * 180) / Math.PI, off = spin(orbitTo, want)
    if (Math.abs(off) > 58) orbitTo += off - Math.sign(off) * 40
  }
  if (mode === 'home') orbitTo = animal.look.turn + 9 * Math.sin(t * 0.22)
  orbit += (orbitTo - orbit) * ease(dt, 2.2)

  const want = mode === 'home' ? homeStage() : body.classList.contains('arriving') ? { x: 0, y: innerHeight * 0.04, w: innerWidth, h: innerHeight * 0.72 } : mode === 'album' ? { x: 0, y: 40, w: innerWidth > 760 ? innerWidth * 0.33 : innerWidth, h: innerHeight - 60 } : $('stage').getBoundingClientRect()
  const k = calm ? 1 : ease(dt, 4.5); for (const s of ['x', 'y', 'w', 'h']) stage[s] += ((want[{ w: 'width', h: 'height' }[s]] ?? want[s]) - stage[s]) * k
  const e = lensEl.getBoundingClientRect()
  const seen = world.frame({ pose, stage, eye: body.classList.contains('play') ? { x: e.x, y: e.y, w: e.width, h: e.height } : null, turn: orbit, tilt: 13, time: calm ? 0 : t, glow, spot, hint, target: card?.at, flash, open, title, dim: open })
  hit = seen.hit
  lensEl.style.setProperty('--near', near.toFixed(2)); $('knurl').setAttribute('transform', `rotate(${ringTurn.toFixed(1)})`)
  if (playing) { const s = $('slider').style, f = (d) => Math.min(1, Math.max(0, (d - MIN) / (RANGE() - MIN))).toFixed(3); s.setProperty('--at', f(pose.depth)); s.setProperty('--max', f(limit())); $('slider').setAttribute('aria-valuenow', Math.round(f(pose.depth) * 100)) }
}
const homeStage = () => (innerWidth > 760 ? { x: 0, y: innerHeight * 0.14, w: innerWidth, h: innerHeight * 0.69 } : { x: 0, y: innerHeight * 0.13, w: innerWidth, h: innerHeight * 0.66 })

// ---- start
;(async () => {
  try {
    const [first, ...levels] = await Promise.all([world.load(ORDER[0], animals[ORDER[0]].look), ...ORDER.map((n) => fetch(`${import.meta.env.BASE_URL}shells/${n}/level.json`).then((r) => r.json()))])
    deck = ORDER.flatMap((name, i) => levels[i].cards.map((c) => ({ animal: name, card: c })))
    prints = saved().slice(0, deck.length)
    await document.fonts.load('40px Rakkas', 'Bellylight')
    place(first); world.setTitle($('title')); addEventListener('resize', () => world.setTitle($('title')))
    homeButtons(); requestAnimationFrame(frame)
    for (const n of ORDER.slice(1)) await world.load(n, animals[n].look).catch(() => {}) // fetched while you play the first one; begin() tries again if this fails
  } catch (e) {
    console.error(e)
    $('broken').hidden = false; $('broken').textContent = 'The clay did not load. Check the connection and reload the page.'
  }
})()

// Read-only, for checking the game while it runs
window.bellylight = { get now() { return structuredClone({ mode, at, pose, card, shots, misses, cards: deck.length, animal: animal?.name, ratio: world.ratio, stage, look: animal && lookOf(pose) }) } }
