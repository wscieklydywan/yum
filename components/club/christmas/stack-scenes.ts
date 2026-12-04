export const SCENES = [
  { from: 0, name: 'Świąteczny salon' },
  { from: 10, name: 'Dachy w śniegu' },
  { from: 25, name: 'Nad chmurami' },
  { from: 50, name: 'Zorza polarna' },
]
export const SNOW_BY_SCENE = [50, 110, 36, 70]
const LIGHT_COLORS = ['#ff5a4a', '#f1c572', '#6bd38a', '#ffffff']

export function sceneFor(layers: number) {
  let index = 0
  SCENES.forEach((scene, i) => {
    if (layers >= scene.from) index = i
  })
  return index
}

function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function makeCanvas(w: number, h: number, dpr: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * dpr))
  canvas.height = Math.max(1, Math.round(h * dpr))
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { canvas, ctx }
}

/** Left-side rim light and right-side falloff on the burger itself. */
export function drawStackLight(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.save()
  ctx.globalCompositeOperation = 'source-atop'
  const side = ctx.createLinearGradient(x, 0, x + w, 0)
  side.addColorStop(0, 'rgba(255,240,210,0.28)')
  side.addColorStop(0.35, 'rgba(255,240,210,0)')
  side.addColorStop(0.75, 'rgba(0,0,0,0)')
  side.addColorStop(1, 'rgba(0,0,0,0.3)')
  ctx.fillStyle = side
  ctx.fillRect(x, y, w, h)
  ctx.restore()
}

function paintSky(ctx: CanvasRenderingContext2D, w: number, h: number, stops: [number, string][]) {
  const sky = ctx.createLinearGradient(0, 0, 0, h)
  for (const [offset, color] of stops) sky.addColorStop(offset, color)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
}

function paintStars(ctx: CanvasRenderingContext2D, w: number, maxY: number, count: number, seed: number) {
  const rand = seeded(seed)
  ctx.fillStyle = '#ffffff'
  for (let i = 0; i < count; i++) {
    const size = rand() < 0.15 ? 2 : 1.2
    ctx.globalAlpha = 0.25 + rand() * 0.65
    ctx.fillRect(rand() * w, rand() * maxY, size, size)
  }
  ctx.globalAlpha = 1
}

function paintMoon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  const halo = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 4)
  halo.addColorStop(0, 'rgba(220,230,255,0.28)')
  halo.addColorStop(1, 'rgba(220,230,255,0)')
  ctx.fillStyle = halo
  ctx.fillRect(x - r * 4, y - r * 4, r * 8, r * 8)
  const disc = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r)
  disc.addColorStop(0, '#fffdf2')
  disc.addColorStop(1, '#d9dcc8')
  ctx.fillStyle = disc
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(150,150,130,0.25)'
  for (const [cx, cy, cr] of [[0.3, 0.15, 0.18], [-0.25, 0.35, 0.12], [-0.1, -0.35, 0.1]]) {
    ctx.beginPath()
    ctx.arc(x + r * cx, y + r * cy, r * cr, 0, Math.PI * 2)
    ctx.fill()
  }
}

function paintRoofs(ctx: CanvasRenderingContext2D, w: number, h: number, top: number, color: string, snow: string, seed: number) {
  const rand = seeded(seed)
  let x = -w * 0.05
  while (x < w) {
    const bw = w * (0.16 + rand() * 0.16)
    const wall = top + rand() * h * 0.06
    const peak = wall - bw * (0.28 + rand() * 0.18)
    const cx = x + bw / 2
    const roofH = wall - peak
    if (rand() < 0.55) {
      ctx.fillStyle = color
      ctx.fillRect(x + bw * 0.68, peak + roofH * 0.05, bw * 0.1, roofH * 0.7)
      ctx.fillStyle = snow
      ctx.fillRect(x + bw * 0.66, peak + roofH * 0.03, bw * 0.14, 3)
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(x, h)
    ctx.lineTo(x, wall)
    ctx.lineTo(cx, peak)
    ctx.lineTo(x + bw, wall)
    ctx.lineTo(x + bw, h)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = snow
    ctx.lineWidth = Math.max(3, w * 0.012)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - 1, wall)
    ctx.lineTo(cx, peak)
    ctx.lineTo(x + bw + 1, wall)
    ctx.stroke()
    for (let k = 0; k < 2; k++) {
      if (rand() > 0.6) continue
      const ww = bw * 0.17
      const wh = ww * 1.15
      const wx = x + bw * (0.2 + k * 0.42)
      const wy = wall + h * 0.03 + rand() * h * 0.04
      const glow = ctx.createRadialGradient(wx + ww / 2, wy + wh / 2, 0, wx + ww / 2, wy + wh / 2, ww * 1.8)
      glow.addColorStop(0, 'rgba(255,190,100,0.35)')
      glow.addColorStop(1, 'rgba(255,190,100,0)')
      ctx.fillStyle = glow
      ctx.fillRect(wx - ww * 1.4, wy - wh * 1.4, ww * 3.8, wh * 3.8)
      ctx.fillStyle = '#ffcf7a'
      ctx.fillRect(wx, wy, ww, wh)
      ctx.fillStyle = color
      ctx.fillRect(wx + ww / 2 - 0.75, wy, 1.5, wh)
      ctx.fillRect(wx, wy + wh / 2 - 0.75, ww, 1.5)
    }
    x += bw * (0.85 + rand() * 0.2)
  }
}

function paintCloud(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, color: string) {
  ctx.fillStyle = color
  const puffs = [[-0.38, 0.1, 0.22], [-0.15, -0.08, 0.3], [0.12, -0.12, 0.28], [0.35, 0.05, 0.22], [0, 0.12, 0.35]]
  for (const [px, py, pr] of puffs) {
    ctx.beginPath()
    ctx.ellipse(cx + px * w, cy + py * w * 0.5, pr * w * 0.6, pr * w * 0.38, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}

function paintMountains(ctx: CanvasRenderingContext2D, w: number, h: number, top: number, color: string, snow: string, seed: number) {
  const rand = seeded(seed)
  const pts: [number, number][] = []
  let x = -w * 0.15
  let i = 0
  while (x < w * 1.15) {
    pts.push([x, i % 2 === 0 ? top + h * 0.12 + rand() * h * 0.06 : top + rand() * h * 0.06])
    x += w * (0.1 + rand() * 0.1)
    i++
  }
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(pts[0][0], h)
  for (const [px, py] of pts) ctx.lineTo(px, py)
  ctx.lineTo(pts[pts.length - 1][0], h)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = snow
  for (let p = 1; p < pts.length - 1; p += 2) {
    const [px, py] = pts[p]
    const [ax, ay] = pts[p - 1]
    const [bx, by] = pts[p + 1]
    const f = 0.32
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px + (ax - px) * f, py + (ay - py) * f)
    ctx.lineTo(px + (ax - px) * f * 0.4, py + (ay - py) * f * 0.75)
    ctx.lineTo(px, py + (ay - py) * f * 0.9)
    ctx.lineTo(px + (bx - px) * f * 0.45, py + (by - py) * f * 0.7)
    ctx.lineTo(px + (bx - px) * f, py + (by - py) * f)
    ctx.closePath()
    ctx.fill()
  }
}

const BOKEH = Array.from({ length: 14 }, (_, i) => ({
  x: (i * 0.37 + 0.11) % 1,
  y: ((i * 0.53 + 0.2) % 0.8) + 0.05,
  r: 10 + ((i * 7) % 22),
  color: ['255,90,74', '241,197,114', '107,211,138'][i % 3],
}))

/** Static part of each backdrop, rendered once per resize so frames only blit an image. */
export function renderScene(index: number, w: number, h: number, dpr: number) {
  const { canvas, ctx } = makeCanvas(w, h, dpr)
  if (index === 0) {
    paintSky(ctx, w, h, [[0, '#0d1626'], [0.7, '#1b1418'], [1, '#120d0b']])
    for (const b of BOKEH) {
      const x = b.x * w
      const y = b.y * h
      const glow = ctx.createRadialGradient(x, y, 0, x, y, b.r)
      glow.addColorStop(0, `rgba(${b.color},0.16)`)
      glow.addColorStop(0.7, `rgba(${b.color},0.08)`)
      glow.addColorStop(1, `rgba(${b.color},0)`)
      ctx.fillStyle = glow
      ctx.fillRect(x - b.r, y - b.r, b.r * 2, b.r * 2)
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0, 18)
    ctx.quadraticCurveTo(w / 2, 58, w, 18)
    ctx.stroke()
  } else if (index === 1) {
    paintSky(ctx, w, h, [[0, '#071226'], [0.55, '#16305a'], [1, '#2c4a74']])
    paintStars(ctx, w, h * 0.55, 50, 7)
    paintMoon(ctx, w * 0.78, h * 0.17, Math.max(14, w * 0.06))
    paintRoofs(ctx, w, h, h * 0.58, '#1a2c4a', '#b9c8df', 11)
    paintRoofs(ctx, w, h, h * 0.72, '#0c1730', '#eef4ff', 23)
  } else if (index === 2) {
    paintSky(ctx, w, h, [[0, '#0b0f2e'], [0.5, '#2f2860'], [0.85, '#8a5a8c'], [1, '#e39a8a']])
    paintStars(ctx, w, h * 0.45, 70, 5)
    const sun = ctx.createRadialGradient(w * 0.3, h * 0.95, 0, w * 0.3, h * 0.95, w * 0.8)
    sun.addColorStop(0, 'rgba(255,190,140,0.55)')
    sun.addColorStop(1, 'rgba(255,190,140,0)')
    ctx.fillStyle = sun
    ctx.fillRect(0, 0, w, h)
    const rand = seeded(13)
    for (let i = 0; i < 9; i++) paintCloud(ctx, (i / 8) * w + rand() * 20, h * (0.8 + rand() * 0.05), w * 0.4, 'rgba(190,150,200,0.75)')
    for (let i = 0; i < 9; i++) paintCloud(ctx, (i / 8) * w + rand() * 30 - 20, h * (0.88 + rand() * 0.06), w * 0.45, 'rgba(255,232,238,0.95)')
  } else {
    paintSky(ctx, w, h, [[0, '#020611'], [0.6, '#061a2c'], [1, '#0d2f3d']])
    paintStars(ctx, w, h * 0.8, 140, 3)
    paintMountains(ctx, w, h, h * 0.58, '#12293a', '#9fb6c6', 21)
    paintMountains(ctx, w, h, h * 0.7, '#08141f', '#e4eef5', 9)
  }
  return canvas
}

export function renderSpotlight(w: number, h: number, dpr: number) {
  const { canvas, ctx } = makeCanvas(w, h, dpr)
  const cone = ctx.createLinearGradient(0, 0, 0, h)
  cone.addColorStop(0, 'rgba(255,220,160,0.16)')
  cone.addColorStop(1, 'rgba(255,220,160,0.02)')
  ctx.fillStyle = cone
  ctx.beginPath()
  ctx.moveTo(w * 0.4, 0)
  ctx.lineTo(w * 0.6, 0)
  ctx.lineTo(w * 0.98, h)
  ctx.lineTo(w * 0.02, h)
  ctx.closePath()
  ctx.fill()
  return canvas
}

export function renderVignette(w: number, h: number, dpr: number) {
  const { canvas, ctx } = makeCanvas(w, h, dpr)
  const v = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.35, w / 2, h * 0.55, Math.max(w, h) * 0.8)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.55)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, w, h)
  return canvas
}

export type Sprites = {
  glows: HTMLCanvasElement[]
  cloud: HTMLCanvasElement
  cloudW: number
  cloudH: number
  aurora: HTMLCanvasElement
  auroraW: number
  auroraH: number
}

export function makeSprites(w: number, h: number): Sprites {
  const glows = LIGHT_COLORS.map((color) => {
    const { canvas, ctx } = makeCanvas(32, 32, 1)
    const glow = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
    glow.addColorStop(0, color)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, 32, 32)
    return canvas
  })

  const cloudW = Math.max(120, w * 0.45)
  const cloudH = cloudW * 0.45
  const cloud = makeCanvas(cloudW, cloudH, 1)
  paintCloud(cloud.ctx, cloudW / 2, cloudH * 0.55, cloudW * 0.8, 'rgba(255,240,245,0.85)')

  const auroraW = w * 1.3
  const auroraH = h * 0.45
  const aurora = makeCanvas(auroraW, auroraH, 1)
  const curtain = aurora.ctx.createLinearGradient(0, 0, 0, auroraH * 0.7)
  curtain.addColorStop(0, 'rgba(120,255,190,0)')
  curtain.addColorStop(0.25, 'rgba(120,255,190,0.55)')
  curtain.addColorStop(0.6, 'rgba(80,200,255,0.22)')
  curtain.addColorStop(1, 'rgba(160,90,255,0)')
  aurora.ctx.fillStyle = curtain
  for (let x = 0; x < auroraW; x += 2) {
    const p = x / auroraW
    const y = auroraH * 0.15 + Math.sin(p * Math.PI * 3) * auroraH * 0.1 + Math.sin(p * Math.PI * 7) * auroraH * 0.04
    aurora.ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(p * Math.PI * 5))
    aurora.ctx.save()
    aurora.ctx.translate(x, y)
    aurora.ctx.fillRect(0, 0, 2, auroraH * 0.7)
    aurora.ctx.restore()
  }
  return { glows, cloud: cloud.canvas, cloudW, cloudH, aurora: aurora.canvas, auroraW, auroraH }
}

/** Cheap animated layer per scene: only sprite blits and a few small shapes per frame. */
export function drawSceneFx(ctx: CanvasRenderingContext2D, index: number, w: number, h: number, t: number, alpha: number, s: Sprites) {
  if (alpha <= 0) return
  if (index === 0) {
    const count = Math.max(7, Math.round(w / 42))
    for (let i = 0; i <= count; i++) {
      const p = i / count
      const lx = p * w
      const ly = 18 + 4 * 40 * p * (1 - p) + 6
      const flicker = 0.65 + 0.35 * Math.sin(t * 2.2 + i * 1.7)
      ctx.globalAlpha = alpha * 0.5 * flicker
      ctx.drawImage(s.glows[i % s.glows.length], lx - 16, ly - 16, 32, 32)
      ctx.globalAlpha = alpha * (0.6 + 0.4 * flicker)
      ctx.fillStyle = LIGHT_COLORS[i % LIGHT_COLORS.length]
      ctx.beginPath()
      ctx.ellipse(lx, ly, 2.6, 3.6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (index === 1) {
    const p = (t / 20) % 1
    const sx = w + 60 - p * (w + 160)
    const sy = h * 0.2 + Math.sin(p * Math.PI * 2) * h * 0.04
    ctx.globalAlpha = alpha * 0.9
    ctx.fillStyle = '#081022'
    ctx.beginPath()
    ctx.ellipse(sx, sy, 9, 4, 0, 0, Math.PI * 2)
    ctx.fill()
    for (let r = 0; r < 3; r++) {
      ctx.beginPath()
      ctx.ellipse(sx - 16 - r * 11, sy - 3 - Math.sin(t * 8 + r) * 1.2, 4.5, 2.5, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#ff4a3a'
    ctx.fillRect(sx - 44, sy - 5, 2.2, 2.2)
  } else if (index === 2) {
    for (let k = 0; k < 3; k++) {
      const scale = 0.7 + k * 0.2
      const cw = s.cloudW * scale
      const cx = ((t * (6 + k * 5) + k * w * 0.47) % (w + cw)) - cw
      ctx.globalAlpha = alpha * (0.45 + k * 0.15)
      ctx.drawImage(s.cloud, cx, h * (0.14 + k * 0.17), cw, s.cloudH * scale)
    }
  } else {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    for (let k = 0; k < 2; k++) {
      ctx.globalAlpha = alpha * (0.45 + 0.25 * Math.sin(t * 0.6 + k * 2))
      const x = -s.auroraW * 0.12 + Math.sin(t * 0.15 + k * 1.7) * w * 0.12
      ctx.drawImage(s.aurora, x, h * (0.04 + k * 0.1), s.auroraW, s.auroraH * (1 - k * 0.25))
    }
    ctx.restore()
  }
  ctx.globalAlpha = 1
}
