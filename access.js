// Tells screen readers what is on the canvas. Blood reports each control's role and place; the app gives most of them no name,
// so the words drawn inside a control name it. All other words become the text on screen, line by line.
import { ROLE, A11Y_FLAG } from './abi.js'

const inside = ([x, y, w, h], px, py) => px >= x && px < x + w && py >= y && py < y + h
const WAIT = 150

/** `press` clicks a point of the canvas. */
export function access(controls, reading, press) {
  let timer = 0, last = '', next = null
  const show = () => {
    timer = 0
    const { found, lines } = next
    const now = JSON.stringify([found.map(c => [c.role, c.name, c.flags, c.value]), lines])
    if (now === last) return
    last = now
    // The nodes stay the same while there are as many, so that a screen reader does not lose its place.
    while (controls.children.length > found.length) controls.lastChild.remove()
    found.forEach((c, i) => {
      let b = controls.children[i]
      if (!b) { b = controls.appendChild(document.createElement('button')); b.type = 'button'; b.tabIndex = -1 }
      b.textContent = c.value ? `${c.name}: ${c.value}` : c.name
      b.disabled = !!(c.flags & A11Y_FLAG.disabled)
      if (c.flags & A11Y_FLAG.selected) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current')
      b.onclick = () => press(c.rect[0] + c.rect[2] / 2, c.rect[1] + c.rect[3] / 2)
    })
    while (reading.children.length > lines.length) reading.lastChild.remove()
    lines.forEach((text, i) => {
      const p = reading.children[i] ?? reading.appendChild(document.createElement('p'))
      if (p.textContent !== text) p.textContent = text
    })
  }
  return frame => {
    const found = frame.controls.filter(c => [ROLE.button, ROLE.listItem, ROLE.textField, ROLE.switch].includes(c.role) && c.rect[2] > 0 && c.rect[3] > 0)
      .map(c => ({ ...c, words: [] }))
    const free = []
    for (const r of frame.runs) {
      const x = r.x + r.w / 2, y = r.y + r.h / 2
      const [, top, wide, high] = r.bounds, clipped = r.bounds.some(n => n !== 0)
      if (!r.text.trim() || (clipped && (!(wide > 0) || y < top || y >= top + high))) continue
      const c = found.findLast(c => inside(c.rect, x, y))
      if (c) c.words.push(r.text); else free.push(r)
    }
    for (const c of found) {
      const words = c.words.filter(w => /[\p{L}\p{N}]/u.test(w)).join(' ')
      if (c.name) c.value ||= words === c.name ? '' : words; else c.name = words
    }
    // Runs whose middles are close stand on one line.
    const lines = []
    for (const r of free) {
      const y = r.y + r.h / 2, line = lines.find(l => Math.abs(l.y - y) < 4)
      if (line) line.runs.push(r); else lines.push({ y, runs: [r] })
    }
    lines.sort((a, b) => a.y - b.y)
    next = { found: found.filter(c => c.name), lines: lines.map(l => l.runs.sort((a, b) => a.x - b.x).map(r => r.text).join('')) }
    timer ||= setTimeout(show, WAIT)
  }
}
