// Paints a frame of the app on one 2D canvas. Blood's render.js draws the boxes. Lines, triangles and text are drawn here,
// because it leaves out the first two and knows only the system's fonts.
import { STRIDE, QUAD, CLIP, NO_CLIP, QUAD_OVERLAY, QUAD_OVERLAY_BAND_SHIFT } from './abi.js'
import { drawQuads2d, decodeHalf } from './render.js'

// The fonts of rich.Face, in its order. The app numbers them from 16.
export const FACES = ['400 {}px Notes', '600 {}px Notes', 'italic 400 {}px Notes', 'italic 600 {}px Notes', '400 {}px NotesCode', 'italic 400 {}px NotesCode', '400 {}px NotesMath']
const FIRST_FACE = 16
export const fontOf = (face, size) => (FACES[face - FIRST_FACE] ?? '{}px system-ui').replace('{}', size)

// Letters stand apart exactly as the app reckons, so that the cursor and links are where their text is.
export function setPen(pen) {
  pen.fontKerning = 'none'
  pen.textRendering = 'geometricPrecision'
  pen.textBaseline = 'alphabetic'
}

const viewOf = (bytes, count, stride) => count ? new DataView(bytes.buffer, bytes.byteOffset, count * stride) : null
const floats = (d, at, n) => Array.from({ length: n }, (_, i) => d.getFloat32(at + 4 * i, true))
const half = v => typeof v === 'number' ? v : Number(v)

// Colours of lines and triangles are linear light, already multiplied by their opacity.
function colour(d, at) {
  const [r, g, b, a] = [0, 2, 4, 6].map(o => half(decodeHalf(d.getUint16(at + o, true))))
  if (!(a > 0)) return null
  const srgb = c => { const l = Math.min(1, Math.max(0, c / a)); return Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055)) }
  return `rgba(${srgb(r)},${srgb(g)},${srgb(b)},${a})`
}

// All zero means no clip. Any other clip without a size hides everything.
function clipTo(pen, [x, y, w, h], radii) {
  if (x === 0 && y === 0 && w === 0 && h === 0) return
  pen.beginPath()
  if (radii?.some(r => r > 0)) pen.roundRect(x, y, w, h, radii); else pen.rect(x, y, Math.max(0, w), Math.max(0, h))
  pen.clip()
}

function clipSlot(pen, frame, slot) {
  if (slot === NO_CLIP) return
  if (slot >= frame.clipCount) { pen.beginPath(); pen.clip(); return } // shows nothing
  const d = viewOf(frame.clips, frame.clipCount, STRIDE.clip), at = slot * STRIDE.clip
  clipTo(pen, floats(d, at + CLIP.rect, 4), floats(d, at + CLIP.radii, 4))
}

// StrokeInst: ctrl, end_w: f32x4; arc, ink: f16x4; meta: u32x4 (clip, how much of a dash is drawn, caps, kind).
const ROUND = 1, STROKE_OVERLAY = 4, DASH = 16, ARC = 2
function line(pen, frame, d, at) {
  const ink = colour(d, at + 40)
  if (!ink) return
  const [ax, ay, bx, by, cx, cy, halfWidth, length] = floats(d, at, 8)
  const [from, to, , period] = [0, 2, 4, 6].map(o => half(decodeHalf(d.getUint16(at + 32 + o, true))))
  const [clip, duty, caps, kind] = [0, 4, 8, 12].map(o => d.getUint32(at + 48 + o, true))
  if (to <= from) return
  pen.save()
  clipSlot(pen, frame, clip)
  pen.beginPath()
  if (kind === ARC) {
    const sweep = by - bx
    pen.arc(ax, ay, cx, bx + sweep * from, bx + sweep * to, sweep < 0)
  } else {
    pen.moveTo(ax, ay)
    pen.quadraticCurveTo(bx, by, cx, cy)
  }
  // A part of a line is drawn as one long dash.
  if (caps & DASH && period > 0.01) pen.setLineDash([period * duty / 255, period * (1 - duty / 255)])
  else if (kind !== ARC && (from > 0 || to < 1)) { pen.setLineDash([(to - from) * length, 2 * length]); pen.lineDashOffset = -from * length }
  pen.lineWidth = 2 * halfWidth
  pen.lineCap = caps & ROUND ? 'round' : 'butt'
  pen.strokeStyle = ink
  pen.stroke()
  pen.restore()
}

// TriInst: a, b, c: f32x2; three colours: f16x4; meta: u32x4 (clip). Filled in the first colour: the app gives all three the same.
function triangle(pen, frame, d, at) {
  const ink = colour(d, at + 24)
  if (!ink) return
  const [ax, ay, bx, by, cx, cy] = floats(d, at, 6), clip = d.getUint32(at + 48, true)
  pen.save()
  clipSlot(pen, frame, clip === NO_CLIP ? clip : clip & 0xffff)
  pen.beginPath(); pen.moveTo(ax, ay); pen.lineTo(bx, by); pen.lineTo(cx, cy)
  pen.fillStyle = ink
  pen.fill()
  pen.restore()
}

function words(pen, run, rises) {
  if (!(run.w > 0 && run.h > 0)) return
  pen.save()
  clipTo(pen, run.bounds, run.radii)
  pen.font = fontOf(run.face, run.size)
  pen.textAlign = ['left', 'center', 'right'][run.align] ?? 'left'
  pen.fillStyle = run.ink
  pen.fillText(run.text, run.x + run.align * run.w / 2, run.y + run.h / 2 + (rises[run.face - FIRST_FACE] ?? 0.36) * run.size)
  pen.restore()
}

/** `rises`: how far under the middle of a line each font's baseline is, for a size of one. */
export function paint(pen, frame, width, height, scale, ground, rises) {
  pen.setTransform(scale, 0, 0, scale, 0, 0)
  pen.fillStyle = ground
  pen.fillRect(0, 0, width, height)
  const quads = viewOf(frame.quads, frame.count, STRIDE.quad)
  const strokes = viewOf(frame.strokes, frame.strokeCount, STRIDE.stroke)
  const tris = viewOf(frame.tris, frame.triCount, STRIDE.tri)
  for (const over of [false, true]) {
    const bands = new Set(frame.runs.filter(r => r.overlay === over).map(r => r.band)).add(0)
    for (let i = 0; i < frame.count; i++) {
      const flags = quads.getUint32(i * STRIDE.quad + QUAD.flags, true)
      if (!!(flags & QUAD_OVERLAY) === over) bands.add(flags >>> QUAD_OVERLAY_BAND_SHIFT & 0xff)
    }
    for (const band of [...bands].sort((a, b) => a - b)) {
      drawQuads2d(pen, frame, width, height, scale, over ? 'overlay' : 'base', false, band)
      setPen(pen)
      if (band === 0) {
        if (!over) for (let i = 0; i < frame.triCount; i++) triangle(pen, frame, tris, i * STRIDE.tri)
        for (let i = 0; i < frame.strokeCount; i++) {
          const at = i * STRIDE.stroke
          if (!!(strokes.getUint32(at + 56, true) & STROKE_OVERLAY) === over) line(pen, frame, strokes, at)
        }
      }
      for (const run of frame.runs) if (run.overlay === over && run.band === band) words(pen, run, rises)
    }
  }
}
