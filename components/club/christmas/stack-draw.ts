export type Kind = 'patty' | 'cheese' | 'lettuce' | 'tomato' | 'bacon' | 'onion'

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

export function drawLayer(ctx: CanvasRenderingContext2D, kind: Kind, x: number, y: number, w: number, h: number) {
  if (w <= 0) return
  switch (kind) {
    case 'patty': {
      ctx.fillStyle = '#4a2412'
      roundRect(ctx, x, y, w, h, h * 0.45)
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'
      ctx.lineWidth = 1.5
      for (let i = x + 8; i < x + w - 6; i += 11) {
        ctx.beginPath()
        ctx.moveTo(i, y + h * 0.3)
        ctx.lineTo(i + 4, y + h * 0.7)
        ctx.stroke()
      }
      ctx.fillStyle = 'rgba(255,255,255,0.08)'
      roundRect(ctx, x + 4, y + 2, w - 8, h * 0.25, h * 0.12)
      ctx.fill()
      break
    }
    case 'cheese': {
      ctx.fillStyle = '#f5b730'
      ctx.fillRect(x, y, w, h * 0.55)
      ctx.beginPath()
      for (let i = x + 6; i < x + w - 6; i += 18) {
        ctx.moveTo(i, y + h * 0.5)
        ctx.lineTo(i + 6, y + h)
        ctx.lineTo(i + 12, y + h * 0.5)
      }
      ctx.fill()
      break
    }
    case 'lettuce': {
      ctx.fillStyle = '#4fa63a'
      ctx.beginPath()
      ctx.moveTo(x, y + h * 0.5)
      for (let i = 0; i <= w; i += 8) ctx.lineTo(x + i, y + h * 0.5 + (i % 16 === 0 ? -h * 0.4 : h * 0.4))
      ctx.lineTo(x + w, y + h)
      ctx.lineTo(x, y + h)
      ctx.closePath()
      ctx.fill()
      break
    }
    case 'tomato': {
      ctx.fillStyle = '#d7342a'
      roundRect(ctx, x, y + h * 0.1, w, h * 0.8, h * 0.35)
      ctx.fill()
      ctx.fillStyle = '#f6c3a0'
      for (let i = x + 10; i < x + w - 6; i += 16) {
        ctx.beginPath()
        ctx.ellipse(i, y + h * 0.5, 2.5, 1.5, 0, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }
    case 'bacon': {
      ctx.fillStyle = '#9e3423'
      ctx.beginPath()
      ctx.moveTo(x, y + h * 0.3)
      for (let i = 0; i <= w; i += 10) ctx.lineTo(x + i, y + h * 0.3 + Math.sin(i / 7) * h * 0.18)
      for (let i = w; i >= 0; i -= 10) ctx.lineTo(x + i, y + h * 0.85 + Math.sin(i / 7) * h * 0.18)
      ctx.closePath()
      ctx.fill()
      ctx.strokeStyle = '#f0b4a0'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (let i = 0; i <= w; i += 10) ctx.lineTo(x + i, y + h * 0.57 + Math.sin(i / 7) * h * 0.18)
      ctx.stroke()
      break
    }
    case 'onion': {
      ctx.strokeStyle = '#e9d8f0'
      ctx.lineWidth = h * 0.28
      for (let i = x + h * 0.6; i < x + w - h * 0.4; i += h * 1.5) {
        ctx.beginPath()
        ctx.ellipse(i, y + h * 0.5, h * 0.55, h * 0.3, 0, 0, Math.PI * 2)
        ctx.stroke()
      }
      break
    }
  }
}

export function shaded(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.38)'
  ctx.shadowBlur = 6
  ctx.shadowOffsetY = 3
  draw()
  ctx.restore()
}

export function drawBottomBun(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const body = ctx.createLinearGradient(0, y, 0, y + h)
  body.addColorStop(0, '#e9a95a')
  body.addColorStop(0.55, '#c97b32')
  body.addColorStop(1, '#8f4f1d')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(x + h * 0.25, y)
  ctx.lineTo(x + w - h * 0.25, y)
  ctx.quadraticCurveTo(x + w + h * 0.05, y + h * 0.15, x + w - h * 0.2, y + h)
  ctx.lineTo(x + h * 0.2, y + h)
  ctx.quadraticCurveTo(x - h * 0.05, y + h * 0.15, x + h * 0.25, y)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#f6d9a4'
  roundRect(ctx, x + h * 0.25, y, w - h * 0.5, h * 0.22, h * 0.11)
  ctx.fill()
}

export function drawTopBun(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const bottom = y + h
  const domeH = Math.min(h * 2.4, w * 0.42)
  const top = bottom - domeH
  const cx = x + w / 2

  const dome = ctx.createRadialGradient(cx - w * 0.18, top + domeH * 0.25, domeH * 0.1, cx, bottom - domeH * 0.3, w * 0.62)
  dome.addColorStop(0, '#f3bd6c')
  dome.addColorStop(0.55, '#d0843a')
  dome.addColorStop(1, '#8f4f1d')
  ctx.fillStyle = dome
  ctx.beginPath()
  ctx.moveTo(x, bottom)
  ctx.bezierCurveTo(x - w * 0.02, top + domeH * 0.1, x + w * 0.2, top, cx, top)
  ctx.bezierCurveTo(x + w * 0.8, top, x + w * 1.02, top + domeH * 0.1, x + w, bottom)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#fbefd6'
  const seeds = [[0.28, 0.55], [0.4, 0.35], [0.55, 0.28], [0.68, 0.42], [0.36, 0.7], [0.62, 0.65], [0.78, 0.68], [0.5, 0.52], [0.22, 0.78]]
  for (const [sx, sy] of seeds) {
    ctx.beginPath()
    ctx.ellipse(x + w * sx, top + domeH * sy, Math.max(1.6, w * 0.012), Math.max(1, w * 0.006), (sx - 0.5) * 1.2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Santa hat, sitting on the crown of the bun and flopping to the right.
  const hw = Math.max(34, Math.min(w * 0.5, 110))
  const trimH = hw * 0.2
  ctx.save()
  ctx.translate(cx - w * 0.04, top + domeH * 0.22)
  ctx.rotate(-0.12)

  const cloth = ctx.createLinearGradient(-hw / 2, 0, hw / 2, -hw)
  cloth.addColorStop(0, '#b3140d')
  cloth.addColorStop(0.5, '#e2271c')
  cloth.addColorStop(1, '#a3110b')
  ctx.fillStyle = cloth
  ctx.beginPath()
  ctx.moveTo(-hw * 0.46, -trimH * 0.4)
  ctx.bezierCurveTo(-hw * 0.4, -hw * 0.75, hw * 0.1, -hw * 1.05, hw * 0.48, -hw * 0.78)
  ctx.bezierCurveTo(hw * 0.68, -hw * 0.62, hw * 0.74, -hw * 0.42, hw * 0.7, -hw * 0.3)
  ctx.bezierCurveTo(hw * 0.55, -hw * 0.5, hw * 0.35, -hw * 0.55, hw * 0.28, -hw * 0.45)
  ctx.bezierCurveTo(hw * 0.36, -hw * 0.3, hw * 0.44, -trimH, hw * 0.46, -trimH * 0.4)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.beginPath()
  ctx.moveTo(hw * 0.28, -hw * 0.45)
  ctx.bezierCurveTo(hw * 0.36, -hw * 0.3, hw * 0.44, -trimH, hw * 0.46, -trimH * 0.4)
  ctx.lineTo(hw * 0.3, -trimH * 0.4)
  ctx.bezierCurveTo(hw * 0.3, -hw * 0.25, hw * 0.24, -hw * 0.38, hw * 0.28, -hw * 0.45)
  ctx.fill()

  const fur = ctx.createLinearGradient(0, -trimH, 0, trimH)
  fur.addColorStop(0, '#ffffff')
  fur.addColorStop(1, '#d9d6d2')
  ctx.fillStyle = fur
  roundRect(ctx, -hw * 0.56, -trimH * 0.75, hw * 1.12, trimH * 1.5, trimH * 0.75)
  ctx.fill()

  const pom = ctx.createRadialGradient(hw * 0.68, -hw * 0.32, 1, hw * 0.7, -hw * 0.28, hw * 0.16)
  pom.addColorStop(0, '#ffffff')
  pom.addColorStop(1, '#d4d0cc')
  ctx.fillStyle = pom
  ctx.beginPath()
  ctx.arc(hw * 0.7, -hw * 0.28, hw * 0.14, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawPineSprig(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.strokeStyle = '#4a3020'
  ctx.lineWidth = Math.max(1.2, len * 0.03)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(len, 0)
  ctx.stroke()
  for (let i = 0; i < 9; i++) {
    const p = (i + 1) / 10
    const nl = len * 0.22 * (1 - p * 0.55)
    for (const side of [-1, 1]) {
      ctx.strokeStyle = i % 2 ? '#1f6b3f' : '#2a8a52'
      ctx.lineWidth = Math.max(1, len * 0.022)
      ctx.beginPath()
      ctx.moveTo(len * p, 0)
      ctx.lineTo(len * p + nl * 0.55, side * nl)
      ctx.stroke()
    }
  }
  ctx.restore()
}

function drawBauble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, t: number) {
  const ball = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r)
  ball.addColorStop(0, '#ffffff')
  ball.addColorStop(0.18, color)
  ball.addColorStop(1, 'rgba(0,0,0,0.85)')
  ctx.fillStyle = ball
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#d9b25a'
  ctx.fillRect(x - r * 0.28, y - r * 1.12, r * 0.56, r * 0.3)
  ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 3 + x)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(x - r * 0.35, y - r * 0.4, r * 0.14, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

/** Festive pedestal: a gold-rimmed cake stand on a plaid tablecloth, dressed with pine and baubles. */
export function drawBoard(ctx: CanvasRenderingContext2D, width: number, y: number, h: number, t: number) {
  const cx = width / 2
  const plateW = width * 0.74
  const plateH = h * 0.7
  const stemH = h * 1.3
  const tableY = y + plateH + stemH

  // Tablecloth: deep red plaid running to the bottom of the world.
  const cloth = ctx.createLinearGradient(0, tableY, 0, tableY + h * 14)
  cloth.addColorStop(0, '#8e1610')
  cloth.addColorStop(1, '#3d0907')
  ctx.fillStyle = cloth
  ctx.fillRect(0, tableY, width, h * 40)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, tableY, width, h * 40)
  ctx.clip()
  ctx.globalAlpha = 0.16
  ctx.fillStyle = '#000000'
  for (let x = -width; x < width * 2; x += h * 2.2) ctx.fillRect(x, tableY, h * 0.7, h * 40)
  for (let row = 0; row < 18; row++) ctx.fillRect(0, tableY + row * h * 2.2 + h * 0.6, width, h * 0.7)
  ctx.globalAlpha = 0.07
  ctx.fillStyle = '#f1c572'
  for (let x = -width; x < width * 2; x += h * 2.2) ctx.fillRect(x + h * 1.5, tableY, 1.5, h * 40)
  ctx.restore()
  ctx.fillStyle = 'rgba(255,220,170,0.18)'
  ctx.fillRect(0, tableY, width, 1.5)

  // Pool of light where the spotlight hits the table.
  const pool = ctx.createRadialGradient(cx, tableY + h * 0.6, 4, cx, tableY + h * 0.6, plateW * 0.75)
  pool.addColorStop(0, 'rgba(255,214,150,0.38)')
  pool.addColorStop(1, 'rgba(255,214,150,0)')
  ctx.fillStyle = pool
  ctx.beginPath()
  ctx.ellipse(cx, tableY + h * 0.6, plateW * 0.75, h * 2.4, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(0,0,0,0.5)'
  ctx.beginPath()
  ctx.ellipse(cx, tableY + h * 0.25, plateW * 0.3, h * 0.42, 0, 0, Math.PI * 2)
  ctx.fill()

  // Stand: foot, stem and plate with a gold rim.
  const gold = ctx.createLinearGradient(cx - plateW / 2, 0, cx + plateW / 2, 0)
  gold.addColorStop(0, '#7a5a22')
  gold.addColorStop(0.3, '#f6dc8f')
  gold.addColorStop(0.55, '#c99a3c')
  gold.addColorStop(1, '#5e431a')
  ctx.fillStyle = gold
  ctx.beginPath()
  ctx.ellipse(cx, tableY, plateW * 0.24, h * 0.28, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - plateW * 0.05, y + plateH)
  ctx.quadraticCurveTo(cx - plateW * 0.02, tableY - stemH * 0.4, cx - plateW * 0.18, tableY)
  ctx.lineTo(cx + plateW * 0.18, tableY)
  ctx.quadraticCurveTo(cx + plateW * 0.02, tableY - stemH * 0.4, cx + plateW * 0.05, y + plateH)
  ctx.closePath()
  ctx.fill()

  const porcelain = ctx.createLinearGradient(0, y, 0, y + plateH)
  porcelain.addColorStop(0, '#ffffff')
  porcelain.addColorStop(1, '#cfc7bc')
  ctx.fillStyle = gold
  ctx.beginPath()
  ctx.ellipse(cx, y + plateH * 0.55, plateW / 2 + 3, plateH * 0.62, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = porcelain
  ctx.beginPath()
  ctx.ellipse(cx, y + plateH * 0.45, plateW / 2, plateH * 0.55, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.beginPath()
  ctx.ellipse(cx - plateW * 0.18, y + plateH * 0.25, plateW * 0.16, plateH * 0.1, -0.08, 0, Math.PI * 2)
  ctx.fill()

  // Decorations on the tablecloth, either side of the stand.
  const s = h * 3.4
  drawPineSprig(ctx, cx - plateW * 0.2, tableY + h * 0.35, s, Math.PI + 0.18)
  drawPineSprig(ctx, cx - plateW * 0.18, tableY + h * 0.5, s * 0.8, Math.PI - 0.12)
  drawPineSprig(ctx, cx + plateW * 0.2, tableY + h * 0.35, s, -0.18)
  drawPineSprig(ctx, cx + plateW * 0.18, tableY + h * 0.5, s * 0.8, 0.12)
  drawBauble(ctx, cx - plateW * 0.42, tableY + h * 0.35, h * 0.42, '#d71f16', t)
  drawBauble(ctx, cx - plateW * 0.3, tableY + h * 0.75, h * 0.3, '#f1c572', t)
  drawBauble(ctx, cx + plateW * 0.4, tableY + h * 0.4, h * 0.38, '#f1c572', t)
  drawBauble(ctx, cx + plateW * 0.29, tableY + h * 0.8, h * 0.28, '#d71f16', t)
}
