'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { toast } from 'sonner'
import { Gift, Hand, Heart, Hourglass, Magnet, RotateCcw, Trophy, Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import { GameRankingPanel } from './christmas-ranking'
import { GameFullscreen, GameIntro, GameLauncherBar, MuteButton, fitCanvas, gameStageClass, plural, sizeKey, type RuleSection } from './game-shell'
import { drawSceneFx, makeCanvas, makeSprites, renderScene, renderVignette, type Sprites } from './stack-scenes'
import { roundRect } from './stack-draw'
import { createGameAudio } from './game-audio'
import {
  CHRISTMAS_CHALLENGES_KEY,
  CHRISTMAS_STATE_KEY,
  christmasErrorMessage,
  fetchChristmasChallenges,
  fetchChristmasState,
  finishChristmasGame,
  startChristmasGame,
  type ChristmasFinishResult,
  isGameBoardKey,
} from '@/lib/christmas'

type EffectKind = 'slow' | 'magnet' | 'turbo'
type ItemKind = 'gift' | 'star' | 'coal' | 'heart' | EffectKind
type Item = { kind: ItemKind; variant: number; x: number; y: number; vy: number; rot: number; vr: number }
type Popup = { text: string; color: string; x: number; y: number; life: number }
type Phase = 'idle' | 'playing' | 'over'
type ActiveEffect = { kind: EffectKind; left: number; total: number }

const LIVES = 3
const GIFT_COLORS: [string, string][] = [['#d71f16', '#f1c572'], ['#1f7a4a', '#ffffff'], ['#2b5fb8', '#f1c572'], ['#f1c572', '#d71f16']]
const SCORE: Record<ItemKind, number> = { gift: 1, star: 5, coal: 0, heart: 2, slow: 0, magnet: 0, turbo: 0 }
const EFFECTS: Record<EffectKind, { duration: number; label: string; color: string; good: boolean }> = {
  slow: { duration: 10, label: 'Spowolnienie!', color: '#7cc8ff', good: true },
  magnet: { duration: 8, label: 'Magnes!', color: '#ff6b6b', good: true },
  turbo: { duration: 7, label: 'Turbo!', color: '#ffb020', good: false },
}
const EFFECT_ORDER: EffectKind[] = ['slow', 'magnet', 'turbo']
const SLOW_SCALE = 0.5
const TURBO_SCALE = 1.5
const HEART_COOLDOWN = 18
const isEffect = (kind: ItemKind): kind is EffectKind => kind in EFFECTS

function paintBadge(ctx: CanvasRenderingContext2D, s: number, color: string, ring: string) {
  const c = s / 2
  const glow = ctx.createRadialGradient(c, c, s * 0.2, c, c, c)
  glow.addColorStop(0, color + 'aa')
  glow.addColorStop(1, color + '00')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, s, s)
  ctx.fillStyle = ring
  ctx.beginPath()
  ctx.arc(c, c, s * 0.36, 0, Math.PI * 2)
  ctx.fill()
  ctx.lineWidth = s * 0.05
  ctx.strokeStyle = color
  ctx.stroke()
}

function paintSlow(ctx: CanvasRenderingContext2D, s: number) {
  paintBadge(ctx, s, '#7cc8ff', '#0d2a4a')
  const c = s / 2
  ctx.fillStyle = '#e8f6ff'
  ctx.fillRect(c - s * 0.15, c - s * 0.21, s * 0.3, s * 0.05)
  ctx.fillRect(c - s * 0.15, c + s * 0.16, s * 0.3, s * 0.05)
  ctx.beginPath()
  ctx.moveTo(c - s * 0.12, c - s * 0.16)
  ctx.lineTo(c + s * 0.12, c - s * 0.16)
  ctx.lineTo(c, c)
  ctx.lineTo(c + s * 0.12, c + s * 0.16)
  ctx.lineTo(c - s * 0.12, c + s * 0.16)
  ctx.lineTo(c, c)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#7cc8ff'
  ctx.beginPath()
  ctx.moveTo(c - s * 0.07, c + s * 0.15)
  ctx.lineTo(c + s * 0.07, c + s * 0.15)
  ctx.lineTo(c, c + s * 0.05)
  ctx.closePath()
  ctx.fill()
}

function paintMagnet(ctx: CanvasRenderingContext2D, s: number) {
  paintBadge(ctx, s, '#ff6b6b', '#3a0d10')
  const c = s / 2
  const r = s * 0.15
  ctx.lineWidth = s * 0.1
  ctx.lineCap = 'butt'
  ctx.strokeStyle = '#e8343a'
  ctx.beginPath()
  ctx.arc(c, c + s * 0.02, r, 0, Math.PI)
  ctx.moveTo(c - r, c + s * 0.02)
  ctx.lineTo(c - r, c - s * 0.12)
  ctx.moveTo(c + r, c + s * 0.02)
  ctx.lineTo(c + r, c - s * 0.12)
  ctx.stroke()
  ctx.fillStyle = '#e6e9ee'
  ctx.fillRect(c - r - s * 0.05, c - s * 0.2, s * 0.1, s * 0.09)
  ctx.fillRect(c + r - s * 0.05, c - s * 0.2, s * 0.1, s * 0.09)
}

function paintTurbo(ctx: CanvasRenderingContext2D, s: number) {
  paintBadge(ctx, s, '#ffb020', '#3a2200')
  const c = s / 2
  ctx.fillStyle = '#ffd35a'
  ctx.beginPath()
  ctx.moveTo(c + s * 0.05, c - s * 0.24)
  ctx.lineTo(c - s * 0.13, c + s * 0.03)
  ctx.lineTo(c - s * 0.01, c + s * 0.03)
  ctx.lineTo(c - s * 0.06, c + s * 0.24)
  ctx.lineTo(c + s * 0.14, c - s * 0.04)
  ctx.lineTo(c + s * 0.02, c - s * 0.04)
  ctx.closePath()
  ctx.fill()
}

function paintGift(ctx: CanvasRenderingContext2D, s: number, [box, ribbon]: [string, string]) {
  const pad = s * 0.12
  const bw = s - pad * 2
  ctx.fillStyle = box
  roundRect(ctx, pad, pad + s * 0.18, bw, bw * 0.82, s * 0.08)
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.fillRect(pad, pad + s * 0.18 + bw * 0.5, bw, bw * 0.32)
  ctx.fillStyle = box
  roundRect(ctx, pad - s * 0.04, pad + s * 0.12, bw + s * 0.08, s * 0.2, s * 0.05)
  ctx.fill()
  ctx.fillStyle = ribbon
  ctx.fillRect(s / 2 - s * 0.07, pad + s * 0.12, s * 0.14, bw * 0.88)
  ctx.fillRect(pad - s * 0.04, pad + s * 0.17, bw + s * 0.08, s * 0.09)
  for (const side of [-1, 1]) {
    ctx.beginPath()
    ctx.ellipse(s / 2 + side * s * 0.13, pad + s * 0.07, s * 0.13, s * 0.08, side * 0.5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(pad + s * 0.05, pad + s * 0.36, s * 0.08, bw * 0.4)
}

function paintStar(ctx: CanvasRenderingContext2D, s: number) {
  const c = s / 2
  const glow = ctx.createRadialGradient(c, c, 0, c, c, c)
  glow.addColorStop(0, 'rgba(255,225,140,0.7)')
  glow.addColorStop(1, 'rgba(255,225,140,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, s, s)
  const body = ctx.createLinearGradient(0, 0, s, s)
  body.addColorStop(0, '#fff2b8')
  body.addColorStop(0.5, '#f1c572')
  body.addColorStop(1, '#c98a1e')
  ctx.fillStyle = body
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s * 0.18 : s * 0.4
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r)
  }
  ctx.closePath()
  ctx.fill()
}

function paintCoal(ctx: CanvasRenderingContext2D, s: number) {
  const c = s / 2
  const glow = ctx.createRadialGradient(c, c, s * 0.2, c, c, c)
  glow.addColorStop(0, 'rgba(255,110,60,0.45)')
  glow.addColorStop(1, 'rgba(255,110,60,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, s, s)
  const body = ctx.createRadialGradient(c - s * 0.12, c - s * 0.14, s * 0.04, c, c, s * 0.42)
  body.addColorStop(0, '#b4b4c0')
  body.addColorStop(0.55, '#6c6c78')
  body.addColorStop(1, '#3a3a44')
  ctx.fillStyle = body
  ctx.beginPath()
  const pts = [0.38, 0.33, 0.4, 0.3, 0.36, 0.41, 0.31, 0.37]
  pts.forEach((r, i) => {
    const a = (i / pts.length) * Math.PI * 2
    ctx.lineTo(c + Math.cos(a) * s * r, c + Math.sin(a) * s * r)
  })
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'
  ctx.lineWidth = Math.max(1.5, s * 0.04)
  ctx.lineJoin = 'round'
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.arc(c - s * 0.12, c - s * 0.12, s * 0.06, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ff7a3a'
  ctx.globalAlpha = 0.85
  ctx.beginPath()
  ctx.arc(c + s * 0.08, c + s * 0.06, s * 0.06, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1
}

function paintSack(ctx: CanvasRenderingContext2D, w: number, h: number, logo?: HTMLImageElement | null) {
  ctx.clearRect(0, 0, w, h)
  const body = ctx.createLinearGradient(0, 0, w, 0)
  body.addColorStop(0, '#7a120c')
  body.addColorStop(0.4, '#d71f16')
  body.addColorStop(1, '#6a0f0a')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(w * 0.08, h * 0.22)
  ctx.lineTo(w * 0.92, h * 0.22)
  ctx.quadraticCurveTo(w * 1.02, h * 0.95, w * 0.78, h)
  ctx.lineTo(w * 0.22, h)
  ctx.quadraticCurveTo(-w * 0.02, h * 0.95, w * 0.08, h * 0.22)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#3a0805'
  ctx.beginPath()
  ctx.ellipse(w / 2, h * 0.22, w * 0.42, h * 0.1, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, w * 0.04, h * 0.14, w * 0.92, h * 0.14, h * 0.07)
  ctx.fill()
  const patchW = w * 0.66
  const patchH = h * 0.4
  const patchY = h * 0.62
  ctx.fillStyle = '#fff6e6'
  ctx.beginPath()
  ctx.ellipse(w / 2, patchY, patchW / 2, patchH / 2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#f1c572'
  ctx.lineWidth = Math.max(1, h * 0.025)
  ctx.stroke()
  if (logo && logo.naturalWidth > 0) {
    const maxW = patchW * 0.78
    const maxH = patchH * 0.7
    const scale = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight)
    const lw = logo.naturalWidth * scale
    const lh = logo.naturalHeight * scale
    ctx.drawImage(logo, w / 2 - lw / 2, patchY - lh / 2, lw, lh)
  } else {
    ctx.fillStyle = '#d71f16'
    ctx.font = `italic 900 ${Math.round(h * 0.24)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Yummy', w / 2, patchY, patchW * 0.8)
  }
}

function paintHeart(ctx: CanvasRenderingContext2D, s: number) {
  const c = s / 2
  const glow = ctx.createRadialGradient(c, c, s * 0.1, c, c, c)
  glow.addColorStop(0, 'rgba(255,90,120,0.6)')
  glow.addColorStop(1, 'rgba(255,90,120,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, s, s)
  const body = ctx.createLinearGradient(0, s * 0.2, 0, s * 0.85)
  body.addColorStop(0, '#ff7a8a')
  body.addColorStop(1, '#c8102e')
  ctx.fillStyle = body
  ctx.beginPath()
  ctx.moveTo(c, s * 0.82)
  ctx.bezierCurveTo(s * 0.12, s * 0.56, s * 0.1, s * 0.22, s * 0.32, s * 0.2)
  ctx.bezierCurveTo(s * 0.43, s * 0.19, c, s * 0.28, c, s * 0.34)
  ctx.bezierCurveTo(c, s * 0.28, s * 0.57, s * 0.19, s * 0.68, s * 0.2)
  ctx.bezierCurveTo(s * 0.9, s * 0.22, s * 0.88, s * 0.56, c, s * 0.82)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.ellipse(s * 0.33, s * 0.33, s * 0.07, s * 0.045, -0.6, 0, Math.PI * 2)
  ctx.fill()
}

const EFFECT_ICONS: Record<EffectKind, typeof Hourglass> = { slow: Hourglass, magnet: Magnet, turbo: Zap }

const ICON_PX = 40
const paintIcon = {
  gift: (c: CanvasRenderingContext2D) => paintGift(c, ICON_PX, GIFT_COLORS[0]),
  star: (c: CanvasRenderingContext2D) => paintStar(c, ICON_PX),
  heart: (c: CanvasRenderingContext2D) => paintHeart(c, ICON_PX),
  coal: (c: CanvasRenderingContext2D) => paintCoal(c, ICON_PX),
  slow: (c: CanvasRenderingContext2D) => paintSlow(c, ICON_PX),
  magnet: (c: CanvasRenderingContext2D) => paintMagnet(c, ICON_PX),
  turbo: (c: CanvasRenderingContext2D) => paintTurbo(c, ICON_PX),
}

/** Renders the exact in-game sprite so the rules match what falls from the sky. */
function SpriteIcon({ kind }: { kind: keyof typeof paintIcon }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = ICON_PX * dpr
    canvas.height = ICON_PX * dpr
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    paintIcon[kind](ctx)
  }, [kind])
  return <canvas ref={ref} className="size-10" aria-hidden="true" />
}

const GIFT_RULES: RuleSection[] = [
  {
    heading: 'Jak grać',
    items: [{ icon: <Hand className="size-6 text-white" aria-hidden="true" />, text: 'Przesuwaj worek palcem, myszką lub strzałkami. Masz 3 życia.' }],
  },
  {
    heading: 'Łap',
    items: [
      { icon: <SpriteIcon kind="gift" />, text: 'Prezent', badge: '+1 pkt', tone: 'good' },
      { icon: <SpriteIcon kind="star" />, text: 'Gwiazdka', badge: '+5 pkt', tone: 'good' },
      { icon: <SpriteIcon kind="heart" />, text: 'Serduszko', badge: '+1 życie', tone: 'good' },
      { icon: <SpriteIcon kind="slow" />, text: 'Klepsydra – wolniej przez 10 s', tone: 'good' },
      { icon: <SpriteIcon kind="magnet" />, text: 'Magnes – przyciąga prezenty przez 8 s', tone: 'good' },
    ],
  },
  {
    heading: 'Unikaj',
    items: [
      { icon: <SpriteIcon kind="coal" />, text: 'Węgiel', badge: '−1 życie', tone: 'bad' },
      { icon: <SpriteIcon kind="turbo" />, text: 'Piorun – szybciej przez 7 s', tone: 'bad' },
      { icon: <SpriteIcon kind="gift" />, text: 'Upuszczony prezent', badge: '−1 życie', tone: 'bad' },
    ],
  },
]

function EffectChips({ effects }: { effects: ActiveEffect[] }) {
  if (!effects.length) return null
  return (
    <ul className="flex flex-col items-end gap-1.5" aria-live="polite" aria-label="Aktywne bonusy">
      {effects.map((e) => {
        const Icon = EFFECT_ICONS[e.kind]
        const meta = EFFECTS[e.kind]
        return (
          <li
            key={e.kind}
            className="flex items-center gap-1.5 overflow-hidden rounded-full bg-black/45 py-1 pl-2 pr-2.5 text-xs font-black tabular-nums"
            style={{ color: meta.color, boxShadow: `inset 0 0 0 1.5px ${meta.color}66` }}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{e.left}s</span>
            <span className="relative h-1 w-10 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
              <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-1000 ease-linear" style={{ width: `${(e.left / e.total) * 100}%`, background: meta.color }} />
            </span>
            <span className="sr-only">{meta.good ? 'bonus' : 'utrudnienie'} {meta.label}</span>
          </li>
        )
      })}
    </ul>
  )
}

function GiftGameStage({ competitive, ended, bestKnown, onBest }: { competitive: boolean; ended: boolean; bestKnown: number; onBest: (score: number) => void }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [score, setScore] = useState(0)
  const [lives, setLives] = useState(LIVES)
  const [result, setResult] = useState(0)
  const [saved, setSaved] = useState<ChristmasFinishResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { mutate } = useSWRConfig()
  const { data: challenges } = useSWR(competitive ? CHRISTMAS_CHALLENGES_KEY : null, fetchChristmasChallenges)
  const gameRef = useRef<Promise<string | null> | null>(null)
  const finishRef = useRef<(score: number) => void>(() => {})
  const phaseRef = useRef<Phase>('idle')
  const resetRef = useRef<() => void>(() => {})
  const aimRef = useRef<(clientX: number, refresh?: boolean) => void>(() => {})
  const keysRef = useRef({ left: false, right: false })
  const [effects, setEffects] = useState<ActiveEffect[]>([])
  const [muted, setMuted] = useState(false)
  const audioRef = useRef<ReturnType<typeof createGameAudio> | null>(null)
  if (!audioRef.current && typeof window !== 'undefined') audioRef.current = createGameAudio()

  useEffect(() => {
    audioRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => () => audioRef.current?.dispose(), [])

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    // desynchronized lets the browser present frames without waiting on the compositor, cutting input lag.
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true })
    if (!ctx) return

    let width = 0
    let height = 0
    let lastSize = ''
    let rect = wrap.getBoundingClientRect()
    let background: HTMLCanvasElement | null = null
    let vignette: HTMLCanvasElement | null = null
    let fx: Sprites | null = null
    let sprites: { gifts: HTMLCanvasElement[]; star: HTMLCanvasElement; coal: HTMLCanvasElement; heart: HTMLCanvasElement; sack: HTMLCanvasElement; effects: Record<EffectKind, HTMLCanvasElement> } | null = null
    const sound = (name: Parameters<NonNullable<typeof audioRef.current>['play']>[0]) => audioRef.current?.play(name)
    let size = 40
    let sackW = 80
    let sackH = 64
    let repaintSack: (() => void) | null = null
    let logo: HTMLImageElement | null = null
    const logoImg = new Image()
    logoImg.crossOrigin = 'anonymous'
    logoImg.onload = () => {
      logo = logoImg
      repaintSack?.()
    }
    logoImg.src = '/images/yummy-logo.webp'

    const resize = () => {
      rect = wrap.getBoundingClientRect()
      const key = sizeKey(wrap)
      if (key === lastSize) return
      lastSize = key
      const fit = fitCanvas(canvas, wrap)
      width = fit.width
      height = fit.height
      if (width < 2 || height < 2) return
      size = Math.max(30, Math.min(60, width * 0.11))
      sackW = size * 2
      sackH = size * 1.6
      background = renderScene(1, width, height, fit.dpr)
      vignette = renderVignette(width, height, fit.dpr)
      fx = makeSprites(width, height)
      const item = (paint: (c: CanvasRenderingContext2D) => void) => {
        const { canvas: c, ctx: cx } = makeCanvas(size, size, fit.dpr)
        paint(cx)
        return c
      }
      const sack = makeCanvas(sackW, sackH, fit.dpr)
      paintSack(sack.ctx, sackW, sackH, logo)
      repaintSack = () => paintSack(sack.ctx, sackW, sackH, logo)
      sprites = {
        gifts: GIFT_COLORS.map((colors) => item((c) => paintGift(c, size, colors))),
        star: item((c) => paintStar(c, size)),
        coal: item((c) => paintCoal(c, size)),
        heart: item((c) => paintHeart(c, size)),
        sack: sack.canvas,
        effects: {
          slow: item((c) => paintSlow(c, size)),
          magnet: item((c) => paintMagnet(c, size)),
          turbo: item((c) => paintTurbo(c, size)),
        },
      }
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(wrap)

    const flakes = Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 2, vy: 0.02 + Math.random() * 0.05, drift: Math.random() * 6 }))

    const g = {
      items: [] as Item[],
      popups: [] as Popup[],
      sackX: 0.5,
      aimX: 0.5,
      elapsed: 0,
      spawnIn: 0.6,
      score: 0,
      lives: LIVES,
      hurt: 0,
      catchBounce: 0,
      effectCooldown: 0,
      heartCooldown: 0,
      timers: { slow: 0, magnet: 0, turbo: 0 } as Record<EffectKind, number>,
      flash: { color: '#ffffff', life: 0 },
      hudKey: '',
      font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
    }

    const syncHud = () => {
      const active = EFFECT_ORDER.filter((k) => g.timers[k] > 0)
      const key = active.map((k) => `${k}${Math.ceil(g.timers[k])}`).join('|')
      if (key === g.hudKey) return
      g.hudKey = key
      setEffects(active.map((k) => ({ kind: k, left: Math.ceil(g.timers[k]), total: EFFECTS[k].duration })))
    }

    const activate = (kind: EffectKind, x: number, y: number) => {
      // Slow and turbo cancel each other so the pace never feels random.
      if (kind === 'slow') g.timers.turbo = 0
      if (kind === 'turbo') g.timers.slow = 0
      g.timers[kind] = EFFECTS[kind].duration
      g.flash = { color: EFFECTS[kind].color, life: 1 }
      g.popups.push({ text: EFFECTS[kind].label, color: EFFECTS[kind].color, x, y, life: 1 })
      sound(kind)
      syncHud()
    }

    const reset = () => {
      g.timers = { slow: 0, magnet: 0, turbo: 0 }
      g.flash.life = 0
      g.hudKey = ''
      setEffects([])
      g.items = []
      g.popups = []
      g.sackX = 0.5
      g.aimX = 0.5
      g.elapsed = 0
      g.spawnIn = 0.6
      g.score = 0
      g.lives = LIVES
      g.hurt = 0
      g.effectCooldown = 0
      g.heartCooldown = 0
    }
    resetRef.current = reset

    aimRef.current = (clientX, refresh) => {
      if (refresh) rect = wrap.getBoundingClientRect()
      g.aimX = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    }

    const loseLife = () => {
      g.lives -= 1
      g.hurt = 1
      setLives(g.lives)
      if (g.lives <= 0) {
        sound('over')
        g.timers = { slow: 0, magnet: 0, turbo: 0 }
        syncHud()
        phaseRef.current = 'over'
        setResult(g.score)
        onBest(g.score)
        finishRef.current(g.score)
        setPhase('over')
      }
    }

    // Monotonic and uncapped: a quick early boost that settles in the first ~30s,
    // plus a sqrt term that keeps growing forever but ever more gently.
    const difficulty = () => {
      const e = g.elapsed
      return (0.5 * e) / (e + 20) + 0.1 * Math.sqrt(e) + 0.009 * Math.max(0, e - 20)
    }

    const spawn = () => {
      const d = difficulty()
      const coalChance = Math.min(0.35, 0.08 + d * 0.15)
      const roll = Math.random()
      let kind: ItemKind = roll < 0.05 ? 'star' : roll < 0.05 + coalChance ? 'coal' : 'gift'
      const onScreen = new Set(g.items.map((it) => it.kind))
      // Hearts only drop when a life is missing; cooldowns keep specials from flooding the screen.
      if (kind === 'gift' && g.lives < LIVES && g.elapsed > 6 && g.heartCooldown <= 0 && !onScreen.has('heart') && Math.random() < 0.1) {
        kind = 'heart'
        g.heartCooldown = HEART_COOLDOWN
      } else if (kind === 'gift' && g.elapsed > 5 && g.effectCooldown <= 0 && Math.random() < 0.14) {
        const turboWeight = Math.min(0.4, 0.25 + g.elapsed * 0.002)
        const r = Math.random()
        const pick: EffectKind = r < turboWeight ? 'turbo' : r < turboWeight + (1 - turboWeight) / 2 ? 'slow' : 'magnet'
        if (g.timers[pick] <= 0 && !onScreen.has(pick)) {
          kind = pick
          g.effectCooldown = 6 + Math.random() * 4
        }
      }
      const margin = size / width
      g.items.push({
        kind,
        variant: Math.floor(Math.random() * GIFT_COLORS.length),
        x: margin + Math.random() * (1 - margin * 2),
        y: -size,
        vy: height * (0.26 + d * 0.38) * (kind === 'star' ? 1.25 : isEffect(kind) || kind === 'heart' ? 0.85 : 1) * (0.9 + Math.random() * 0.2),
        rot: Math.random() * 0.6 - 0.3,
        vr: Math.random() * 2 - 1,
      })
    }

    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!background || !vignette || !fx || !sprites) return
      const t = now / 1000
      const playing = phaseRef.current === 'playing'
      const scale = playing ? (g.timers.slow > 0 ? SLOW_SCALE : 1) * (g.timers.turbo > 0 ? TURBO_SCALE : 1) : 1
      const sdt = dt * scale

      if (playing) {
        for (const k of EFFECT_ORDER) {
          if (g.timers[k] <= 0) continue
          const before = Math.ceil(g.timers[k])
          g.timers[k] = Math.max(0, g.timers[k] - dt)
          const after = Math.ceil(g.timers[k])
          if (g.timers[k] === 0) {
            sound('expire')
            g.popups.push({ text: EFFECTS[k].good ? 'Koniec bonusu' : 'Uff, normalnie', color: EFFECTS[k].color, x: g.sackX * width, y: height * 0.45, life: 1 })
          } else if (after < before && after <= 3) {
            sound('tick')
          }
        }
        syncHud()
      }

      ctx.drawImage(background, 0, 0, width, height)
      drawSceneFx(ctx, 1, width, height, t, 1, fx)

      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.beginPath()
      for (const f of flakes) {
        f.y += f.vy * sdt * 3
        f.drift += dt
        if (f.y > 1) { f.y = -0.02; f.x = Math.random() }
        const x = f.x * width + Math.sin(f.drift) * 5
        const y = f.y * height
        ctx.moveTo(x + f.r, y)
        ctx.arc(x, y, f.r, 0, Math.PI * 2)
      }
      ctx.fill()

      const sackTop = height - sackH - height * 0.05
      if (playing) {
        g.elapsed += dt
        g.effectCooldown = Math.max(0, g.effectCooldown - dt)
        g.heartCooldown = Math.max(0, g.heartCooldown - dt)
        const keyDir = (keysRef.current.right ? 1 : 0) - (keysRef.current.left ? 1 : 0)
        if (keyDir) g.aimX = Math.min(1, Math.max(0, g.aimX + keyDir * dt * 1.4))
        // 1:1 with the finger; keyboard input is already smoothed through aimX.
        g.sackX = g.aimX

        g.spawnIn -= sdt
        if (g.spawnIn <= 0) {
          spawn()
          g.spawnIn = (0.95 / (1 + difficulty() * 0.8)) * (0.75 + Math.random() * 0.5)
        }
      }

      const sackPx = g.sackX * width
      const magnetOn = playing && g.timers.magnet > 0
      if (magnetOn) {
        const pulse = (t * 1.6) % 1
        ctx.strokeStyle = `rgba(255,107,107,${0.45 * (1 - pulse)})`
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.ellipse(sackPx, sackTop + sackH * 0.3, sackW * (0.6 + pulse * 1.4), sackH * (0.3 + pulse * 0.7), 0, Math.PI, Math.PI * 2)
        ctx.stroke()
      }

      for (let i = g.items.length - 1; i >= 0; i--) {
        const it = g.items[i]
        const attracted = magnetOn && it.kind !== 'coal' && it.kind !== 'turbo'
        if (playing) {
          it.y += it.vy * sdt * (attracted ? 1.15 : 1)
          it.rot += it.vr * sdt
          if (attracted && it.y > height * 0.15) {
            // Pull harder the closer the item gets to the sack so nothing slips past.
            const pull = Math.min(1, dt * (3 + (it.y / height) * 9))
            it.x += (g.sackX - it.x) * pull
          }
        }
        const px = it.x * width
        if (attracted) {
          ctx.strokeStyle = 'rgba(255,107,107,0.22)'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(px, it.y + size / 2)
          ctx.lineTo(sackPx, sackTop + sackH * 0.2)
          ctx.stroke()
        }
        const reach = attracted ? sackW * 0.65 : sackW * 0.48
        const caught = playing && it.y + size * 0.7 >= sackTop + sackH * 0.12 && it.y + size * 0.5 <= sackTop + sackH * 0.6 && Math.abs(px - sackPx) < reach
        if (caught) {
          g.items.splice(i, 1)
          g.catchBounce = 1
          if (it.kind === 'coal') {
            g.popups.push({ text: 'Węgiel!', color: '#ff6a3a', x: px, y: sackTop, life: 1 })
            sound('coal')
            loseLife()
          } else if (isEffect(it.kind)) {
            activate(it.kind, px, sackTop)
          } else if (it.kind === 'heart' && g.lives < LIVES) {
            g.lives += 1
            setLives(g.lives)
            g.flash = { color: '#ff5a7a', life: 0.8 }
            g.popups.push({ text: '+1 życie', color: '#ff7a8a', x: px, y: sackTop, life: 1 })
            sound('heal')
          } else {
            g.score += SCORE[it.kind]
            setScore(g.score)
            g.popups.push({ text: `+${SCORE[it.kind]}`, color: it.kind === 'star' ? '#f1c572' : '#ffffff', x: px, y: sackTop, life: 1 })
            sound(it.kind === 'star' ? 'star' : 'catch')
          }
          continue
        }
        if (it.y > height + size) {
          g.items.splice(i, 1)
          if (playing && it.kind === 'gift') {
            g.popups.push({ text: 'Ups!', color: '#ff8a80', x: px, y: height - size, life: 1 })
            sound('miss')
            loseLife()
          }
          continue
        }
        const sprite = it.kind === 'gift' ? sprites.gifts[it.variant] : it.kind === 'star' ? sprites.star : it.kind === 'coal' ? sprites.coal : it.kind === 'heart' ? sprites.heart : sprites.effects[it.kind]
        const grow = isEffect(it.kind) ? 1.25 + Math.sin(t * 6) * 0.07 : it.kind === 'heart' ? 1.15 + Math.abs(Math.sin(t * 5)) * 0.12 : 1
        const ds = size * grow
        ctx.save()
        ctx.translate(px, it.y + size / 2)
        ctx.rotate(it.kind === 'star' ? t * 2 : isEffect(it.kind) ? Math.sin(t * 3) * 0.15 : Math.sin(it.rot) * 0.4)
        ctx.drawImage(sprite, -ds / 2, -ds / 2, ds, ds)
        ctx.restore()
      }

      const bounce = g.catchBounce * 0.12
      g.catchBounce = Math.max(0, g.catchBounce - dt * 5)
      ctx.drawImage(sprites.sack, sackPx - (sackW * (1 + bounce)) / 2, sackTop + sackH * bounce * 0.5, sackW * (1 + bounce), sackH * (1 - bounce * 0.5))

      ctx.textAlign = 'center'
      ctx.font = `900 italic ${Math.round(size * 0.55)}px ${g.font}`
      for (let i = g.popups.length - 1; i >= 0; i--) {
        const p = g.popups[i]
        p.life -= dt * 1.4
        if (p.life <= 0) { g.popups.splice(i, 1); continue }
        ctx.globalAlpha = p.life
        ctx.fillStyle = p.color
        ctx.fillText(p.text, p.x, p.y - (1 - p.life) * size * 1.2)
      }
      ctx.globalAlpha = 1

      ctx.drawImage(vignette, 0, 0, width, height)
      if (playing && g.timers.slow > 0) {
        ctx.fillStyle = `rgba(90,170,255,${Math.min(1, g.timers.slow) * 0.12})`
        ctx.fillRect(0, 0, width, height)
      }
      if (playing && g.timers.turbo > 0) {
        ctx.fillStyle = `rgba(255,140,20,${Math.min(1, g.timers.turbo) * (0.1 + Math.sin(t * 10) * 0.03)})`
        ctx.fillRect(0, 0, width, height)
        ctx.strokeStyle = 'rgba(255,210,120,0.25)'
        ctx.lineWidth = 2
        ctx.beginPath()
        for (let i = 0; i < 10; i++) {
          const lx = ((i * 97.3 + t * 40) % 1) * width
          const ly = ((i * 0.37 + t * 2.5) % 1) * height
          ctx.moveTo(lx, ly)
          ctx.lineTo(lx, ly + height * 0.08)
        }
        ctx.stroke()
      }
      if (g.flash.life > 0) {
        ctx.globalAlpha = g.flash.life * 0.35
        ctx.fillStyle = g.flash.color
        ctx.fillRect(0, 0, width, height)
        ctx.globalAlpha = 1
        g.flash.life = Math.max(0, g.flash.life - dt * 3)
      }
      if (g.hurt > 0) {
        ctx.fillStyle = `rgba(215,31,22,${g.hurt * 0.35})`
        ctx.fillRect(0, 0, width, height)
        g.hurt = Math.max(0, g.hurt - dt * 2.5)
      }
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
    }
  }, [onBest])

  useEffect(() => {
    const set = (e: KeyboardEvent, down: boolean) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keysRef.current.left = down
      else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keysRef.current.right = down
      else return
      e.preventDefault()
    }
    const onDown = (e: KeyboardEvent) => set(e, true)
    const onUp = (e: KeyboardEvent) => set(e, false)
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
    }
  }, [])

  useEffect(() => {
    finishRef.current = async (points) => {
      const pending = gameRef.current
      gameRef.current = null
      if (!pending) return
      setSubmitting(true)
      try {
        const id = await pending
        if (!id) return
        const outcome = await finishChristmasGame(id, points, 0)
        setSaved(outcome)
        if (outcome.flagged) toast.error('Ten wynik nie przeszedł weryfikacji i nie liczy się do zadań.')
        mutate(CHRISTMAS_STATE_KEY)
        mutate(CHRISTMAS_CHALLENGES_KEY)
        mutate(isGameBoardKey)
      } catch (error) {
        toast.error(christmasErrorMessage(error))
      } finally {
        setSubmitting(false)
      }
    }
  }, [mutate])

  const start = () => {
    audioRef.current?.unlock()
    audioRef.current?.play('start')
    setSaved(null)
    // The round starts instantly; the server-side game id is fetched in parallel and awaited on finish.
    gameRef.current = competitive
      ? startChristmasGame('gift').catch((error) => {
          toast.error(christmasErrorMessage(error))
          return null
        })
      : null
    resetRef.current()
    setScore(0)
    setLives(LIVES)
    phaseRef.current = 'playing'
    setPhase('playing')
  }

  const aim = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'playing') return
    // Predicted events (Chrome/Android) hide the last frame of touch latency.
    const predicted = e.nativeEvent.getPredictedEvents?.()
    const latest = predicted && predicted.length ? predicted[predicted.length - 1] : e
    aimRef.current(latest.clientX)
  }

  const grab = (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'playing') return
    e.currentTarget.setPointerCapture(e.pointerId)
    aimRef.current(e.clientX, true)
  }

  return (
    <div ref={wrapRef} onPointerDown={grab} onPointerMove={aim} className={cn(gameStageClass, 'bg-[#071226]')}>
      <canvas ref={canvasRef} className="absolute inset-0 block" role="img" aria-label="Plansza gry Łap Prezenty" />

      {phase === 'playing' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3 text-white">
          <span className="flex flex-col rounded-2xl bg-black/35 px-3 py-1.5" aria-live="polite">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">Punkty</span>
            <span className="text-2xl font-black italic tabular-nums leading-none">{score}</span>
          </span>
          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1 rounded-full bg-black/35 px-3 py-2" aria-label={`Pozostałe życia: ${lives}`}>
                {Array.from({ length: LIVES }, (_, i) => (
                  <Heart key={i} className={cn('size-4', i < lives ? 'fill-[#ff5a4a] text-[#ff5a4a]' : 'text-white/30')} aria-hidden="true" />
                ))}
              </span>
              <MuteButton muted={muted} onToggle={() => setMuted((m) => !m)} />
            </div>
            <EffectChips effects={effects} />
          </div>
        </div>
      )}
      {phase === 'idle' && (
        <GameIntro
          icon={<Gift className="size-10" aria-hidden="true" />}
          accent="#1f7a4a"
          title="Łap Prezenty"
          subtitle="Mikołaj gubi paczki!"
          meta={bestKnown > 0 ? `Twój rekord: ${bestKnown} ${plural(bestKnown, 'punkt', 'punkty', 'punktów')}` : undefined}
          sections={GIFT_RULES}
          ranking={<GameRankingPanel game="gift" />}
          onPlay={start}
        />
      )}

      {phase !== 'playing' && (
        <div className="absolute right-3 top-3 z-20">
          <MuteButton muted={muted} onToggle={() => setMuted((m) => !m)} />
        </div>
      )}

      {phase === 'over' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#071226]/70 p-6 text-center text-white">
          {(
            <>
              <span className="grid size-11 place-items-center rounded-2xl bg-[#f1c572] text-[#141110]"><Trophy className="size-5" aria-hidden="true" /></span>
              <div className="flex flex-col gap-1">
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-white/60">Złapane</p>
                <p className="text-5xl font-black italic tabular-nums leading-none">{result} <span className="text-2xl">{plural(result, 'punkt', 'punkty', 'punktów')}</span></p>
                {result > 0 && (saved ? saved.record : result >= bestKnown) ? (
                  <p className="font-script text-2xl text-[#f1c572]">Nowy rekord!</p>
                ) : (
                  <p className="text-sm text-white/60">Rekord: {bestKnown}</p>
                )}
                <p className="mt-1 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/85" aria-live="polite">
                  {competitive ? (submitting ? 'Zapisuję wynik…' : nextGoal(challenges?.items, Math.max(bestKnown, result))) : ended ? 'Ranking zakończony - gra dla zabawy' : 'Trening - zadania startują wraz z wydarzeniem'}
                </p>
              </div>
            </>
          )}
          <button
            type="button"
            onClick={start}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-[#1f7a4a] px-6 text-sm font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Zagraj jeszcze raz
          </button>
        </div>
      )}
    </div>
  )
}

/** Najbliższy próg zadania Łap Prezenty – motywuje do kolejnej rundy. */
function nextGoal(items: { verify: string; target: number; claimed: boolean; stars: number; reward_title: string | null }[] | undefined, best: number) {
  const goals = (items ?? []).filter((c) => c.verify === 'gift').sort((a, b) => a.target - b.target)
  const next = goals.find((c) => c.target > best)
  if (goals.some((c) => c.target <= best && !c.claimed)) return 'Zadanie wykonane – odbierz nagrodę w Zadaniach!'
  if (!next) return goals.length ? 'Wszystkie zadania z tej gry zaliczone!' : 'Wynik zapisany'
  return `Do nagrody (${next.reward_title ?? `${next.stars} Stars`}) brakuje ${next.target - best} pkt`
}

export function ChristmasGiftGame() {
  const [open, setOpen] = useState(false)
  const [localBest, setBest] = useState(0)
  const { data: event } = useSWR(CHRISTMAS_STATE_KEY, fetchChristmasState)
  const competitive = Boolean(event?.active)
  const ended = Boolean(event?.ended)
  const best = Math.max(localBest, event?.gift_best ?? 0)
  const close = useCallback(() => setOpen(false), [])
  const onBest = useCallback((score: number) => setBest((b) => Math.max(b, score)), [])

  return (
    <>
      <GameLauncherBar
        icon={<Gift className="size-6" aria-hidden="true" />}
        title="Łap Prezenty"
        tagline={ended ? 'Edycja świąteczna zakończona - zagraj dla zabawy.' : 'Łap paczki gubione przez Mikołaja - za punkty zgarniasz Stars i kupon.'}
        meta={best > 0 ? `Twój rekord: ${best} ${plural(best, 'punkt', 'punkty', 'punktów')}` : competitive ? 'Liczy się do zadań' : 'Tryb treningowy'}
        accent="#1f7a4a"
        image="/images/game-tile-gift.webp"
        onPlay={() => setOpen(true)}
      />
      <GameFullscreen open={open} title="Łap Prezenty" onClose={close}>
        <GiftGameStage competitive={competitive} ended={ended} bestKnown={best} onBest={onBest} />
      </GameFullscreen>
    </>
  )
}
