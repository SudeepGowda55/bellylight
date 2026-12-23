// All sound is made here: a small clay whistle, clicks and scrapes, in a room about the size of a pot.
let ac, out, wet, noise, on = true, tune
const store = (v) => { try { return v === undefined ? localStorage.getItem('bellylight-mute') : localStorage.setItem('bellylight-mute', v) } catch { return null } }
on = store() !== '1'

/** Browsers only allow sound after a press, so the first press calls this. */
export function wake() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return }
  try { ac = new AudioContext() } catch { return }
  out = ac.createGain(); out.gain.value = on ? 0.8 : 0
  const squash = ac.createDynamicsCompressor(); out.connect(squash).connect(ac.destination)
  const n = ac.sampleRate * 1.6, room = ac.createBuffer(2, n, ac.sampleRate)
  for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ac.sampleRate * 0.28)) }
  wet = ac.createConvolver(); wet.buffer = room
  const back = ac.createGain(); back.gain.value = 0.35; wet.connect(back).connect(out)
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  hum()
}
export const muted = () => !on
export function toggle() { on = !on; store(on ? '0' : '1'); wake(); if (out) out.gain.setTargetAtTime(on ? 0.8 : 0, ac.currentTime, 0.03); return !on }

function whistle(hz, at = 0, long = 0.5, loud = 0.16) {
  if (!ac) return
  const t = ac.currentTime + at, g = ac.createGain(), o = ac.createOscillator(), o2 = ac.createOscillator(), g2 = ac.createGain(), wob = ac.createOscillator(), dep = ac.createGain()
  o.frequency.setValueAtTime(hz * 0.97, t); o.frequency.exponentialRampToValueAtTime(hz, t + 0.05); o2.frequency.value = hz * 3; g2.gain.value = 0.05
  wob.frequency.value = 5.2; dep.gain.setValueAtTime(0, t); dep.gain.linearRampToValueAtTime(hz * 0.006, t + long); wob.connect(dep).connect(o.frequency)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + 0.04); g.gain.setTargetAtTime(0, t + long * 0.6, long * 0.22)
  o.connect(g); o2.connect(g2).connect(g); g.connect(out); g.connect(wet)
  puff(at, long * 0.7, hz * 2, loud * 0.12, 3)
  for (const x of [o, o2, wob]) { x.start(t); x.stop(t + long * 2.2) }
}
function puff(at, long, hz, loud, q = 1.2) {
  if (!ac) return
  const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain()
  s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q
  g.gain.setValueAtTime(loud, t); g.gain.exponentialRampToValueAtTime(0.0001, t + long)
  s.connect(f).connect(g); g.connect(out); g.connect(wet); s.start(t, Math.random()); s.stop(t + long)
}
const NOTES = [293.66, 349.23, 392, 440, 523.25, 587.33, 698.46]
function hum() { // a few slow notes, never the same twice
  let k = 3
  const play = () => {
    if (document.hidden) return
    k = Math.max(0, Math.min(6, k + Math.round(Math.random() * 4 - 2)))
    whistle(NOTES[k] / 2, 0, 1.7, 0.035); if (Math.random() < 0.4) whistle(NOTES[Math.min(6, k + 2)] / 2, 0.7, 1.3, 0.025)
  }
  clearInterval(tune); tune = setInterval(play, 3400)
}
let last = 0
const spaced = (ms) => { const t = performance.now(); if (t - last < ms) return false; last = t; return true }
export const tick = () => spaced(28) && puff(0, 0.03, 2600, 0.12, 5)
export const slide = () => spaced(60) && puff(0, 0.09, 700, 0.07, 1)
export const scrape = () => spaced(90) && puff(0, 0.12, 1500, 0.2, 1.6)
export const shutter = () => { puff(0, 0.04, 3200, 0.5, 1); puff(0.07, 0.06, 1800, 0.45, 1) }
export const yes = () => [0, 2, 4, 5].forEach((n, i) => whistle(NOTES[n], 0.12 + i * 0.13, i === 3 ? 0.9 : 0.35))
export const no = () => { whistle(NOTES[1] / 2, 0.12, 0.3, 0.13); whistle(NOTES[0] / 2, 0.36, 0.45, 0.13) }
export const done = () => [0, 3, 4, 5, 4, 6, 5].forEach((n, i) => whistle(NOTES[n], i * 0.2, i === 6 ? 1.6 : 0.4))
