/** Fixed, borderless canvas with an explicit CSS width and height. Coordinates
 * are CSS pixels relative to the canvas, before the optional CSS hover. */
export type Pill = Pick<DOMRectReadOnly, 'x' | 'y' | 'width' | 'height'>

export interface FieldOptions {
  /** Initial destination, for restored scroll positions. No entrance animation. */
  initial?: Pill | null
  /** Write transforms and opacity only. Both fractions run from bar (0) to
   * pill (1). Start CSS hover only when settled is true. */
  onFrame?: (morph: number, fill: number, settled: boolean) => void
}

const duration = 720
const clamp = (t: number) => Math.min(1, Math.max(0, t))
const smooth = (t: number) => t * t * (3 - 2 * t)

// Invert the x coordinate of cubic-bezier(.4, 0, .2, 1).
function glide(time: number) {
  if (time <= 0 || time >= 1) return clamp(time)
  let lo = 0, hi = 1
  for (let i = 0; i < 14; i++) {
    const t = (lo + hi) / 2
    if (t * (1.2 + t * (1.6 * t - 1.8)) < time) lo = t
    else hi = t
  }
  return smooth((lo + hi) / 2)
}

/** Owns the bitmap and clock, never the scroll listener or header.
 * Call resize with the new *settled* capsule after layout or DPR changes;
 * call setVisible(false) if the hero itself has scrolled past the viewport.
 * On phones, supply the grid as a CSS background on the canvas instead. */
export function createDotField(canvas: HTMLCanvasElement, options: FieldOptions = {}) {
  const doc = canvas.ownerDocument
  const win = doc.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const phone = win.matchMedia('(width < 768px)')
  const ctx = canvas.getContext('2d')
  let box = options.initial
  let goal = box ? duration : 0
  let time = goal, last = 0, frame = 0
  let visible = true, intersecting = true, dead = false
  let dots = new Float32Array(0)
  let radius = 0, width = 0, height = 0
  const levels = 20
  const paths = Array.from({length: levels + 1}, (_, i) => {
    const mix = i / levels
    return {color: `rgba(${33-21*mix},${43-12*mix},${54-30*mix},${0.18+0.82*mix})`, path: new Path2D()}
  })

  // Subdivide each source column into lanes. Consecutive rows fan out
  // sideways to create an approximately square lattice at the destination.
  function layout() {
    if (phone.matches || !ctx) {
      dots = new Float32Array(0)
      return
    }
    const cols = Math.max(1, Math.floor((width + 12) / 24))
    const rows = Math.max(1, Math.floor((height + 12) / 24))
    const w = box?.width ?? 1, h = box?.height ?? 1
    const lanes = Math.max(1, Math.round(Math.sqrt(rows * w / (cols * h))))
    const bands = Math.ceil(rows / lanes)
    // Put any short band in the middle, keeping both outer edges dense.
    const middle = Math.floor(bands / 2)
    const empty = bands * lanes - rows
    const dy = h / bands
    radius = Math.max(1.4, Math.hypot(dy, w / (cols * lanes)) * .53)
    dots = new Float32Array(cols * rows * 6)
    let k = 0
    for (let j = 0; j < rows; j++) {
      const y = j * 24 + 12
      const slot = j < (middle + 1) * lanes - empty ? j : j + empty
      const band = Math.floor(slot / lanes)
      const v = (band + .5) * dy - h / 2
      const inset = h / 2 - Math.sqrt(Math.max(0, (h/2)**2 - v*v))
      const n = band === middle ? lanes - empty : lanes
      for (let i = 0; i < cols; i++) {
        const x = i * 24 + 12
        const u = (i + .5) / cols
        dots[k++] = x
        dots[k++] = y
        dots[k++] = (box?.x ?? 0) + inset + u * (w - 2 * inset) - x
        dots[k++] = (box?.y ?? 0) + h / 2 + v - y
        dots[k++] = ((slot % lanes + .5) / n - .5) * (w - 2 * inset) / cols
        dots[k++] = 120 * (((i + .5) * 2 / cols - 1) ** 2 + j / rows)
      }
    }
  }

  function draw() {
    const fill = glide((time - 560) / 160)
    options.onFrame?.(glide(time / 380), fill, time === duration)
    if (!ctx || phone.matches) return
    ctx.clearRect(0, 0, width, height)
    if (time === duration) return
    for (const bucket of paths) bucket.path = new Path2D()
    for (let k = 0; k < dots.length; k += 6) {
      const p = smooth(clamp((time - dots[k+5]!) / 400))
      // Lift first, then bend inward. Open the lanes only on approach.
      const dy = dots[k+3]!
      const near = smooth(clamp(1 - Math.abs(dy * (1 - p)) / 68))
      const pack = near * smooth(clamp((p - .6) / .4))
      const x = dots[k]! + dots[k+2]! * p * (.55 + .45 * p) + dots[k+4]! * pack
      const y = dots[k+1]! + dy * p
      const ink = .23 * smooth(clamp((p - .36) / .64)) + .77 * pack
      const r = 1.4 + (radius - 1.4) * ink
      const path = paths[Math.round(ink * levels)]!.path
      path.moveTo(x + r, y)
      path.arc(x, y, r, 0, Math.PI * 2)
    }
    ctx.globalAlpha = 1 - fill
    for (const bucket of paths) {
      ctx.fillStyle = bucket.color
      ctx.fill(bucket.path)
    }
  }

  function tick(now: number) {
    frame = 0
    const dt = Math.max(0, now - last)
    last = now
    time += Math.sign(goal - time) * Math.min(dt, Math.abs(goal - time))
    draw()
    if (!dead && time !== goal && !frame) frame = win.requestAnimationFrame(tick)
  }

  function sync(snap = false) {
    if (dead) return
    if (doc.hidden || !visible || !intersecting || reduced.matches || phone.matches || !ctx || snap || time === goal) {
      win.cancelAnimationFrame(frame)
      frame = 0
      time = goal
      draw()
    } else if (!frame) {
      last = win.performance.now()
      frame = win.requestAnimationFrame(tick)
    }
  }

  function resize(target?: Pill) {
    if (dead) return
    if (target) box = target
    width = canvas.clientWidth
    height = canvas.clientHeight
    const ratio = win.devicePixelRatio || 1
    canvas.width = phone.matches ? 0 : Math.round(width * ratio)
    canvas.height = phone.matches ? 0 : Math.round(height * ratio)
    ctx?.setTransform(ratio, 0, 0, ratio, 0, 0)
    layout()
    if (phone.matches || reduced.matches) sync(true)
    else draw()
  }

  const visibility = () => sync()
  const media = () => resize()
  const observer = new win.IntersectionObserver(entries => {
    const next = entries[entries.length - 1]!.isIntersecting
    if (intersecting === next) return
    intersecting = next
    visibility()
  })
  observer.observe(canvas)
  canvas.addEventListener('contextrestored', media)
  doc.addEventListener('visibilitychange', visibility)
  reduced.addEventListener('change', media)
  phone.addEventListener('change', media)
  resize()

  return {
    /** Pass null to return to the grid, retaining the last packing coordinates. */
    setTarget(target: Pill | null, immediate = false) {
      if (dead) return
      if (target && (!box || target.x !== box.x || target.y !== box.y ||
          target.width !== box.width || target.height !== box.height)) {
        box = target
        layout()
      }
      goal = target ? duration : 0
      sync(immediate)
    },
    resize,
    setVisible(value: boolean) {
      if (visible === value) return
      visible = value
      visibility()
    },
    destroy() {
      dead = true
      win.cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('contextrestored', media)
      doc.removeEventListener('visibilitychange', visibility)
      reduced.removeEventListener('change', media)
      phone.removeEventListener('change', media)
      ctx?.clearRect(0, 0, width, height)
      dots = new Float32Array(0)
    }
  }
}
