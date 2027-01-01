'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { toast } from 'sonner'
import { Layers, MousePointerClick, MoveHorizontal, RotateCcw, Scissors, Sparkles, Trophy } from 'lucide-react'
import { createGameAudio } from './game-audio'
import { cn } from '@/lib/utils'
import {
  CHRISTMAS_CHALLENGES_KEY,
  CHRISTMAS_LEADERBOARD_KEY,
  CHRISTMAS_STATE_KEY,
  christmasDate,
  christmasErrorMessage,
  fetchChristmasState,
  finishChristmasGame,
  startChristmasGame,
  type ChristmasFinishResult,
  isGameBoardKey,
} from '@/lib/christmas'
import { GameRankingPanel } from './christmas-ranking'
import { GameFullscreen, GameIntro, GameLauncherBar, MuteButton, cancelIdle, type RuleSection, fitCanvas, gameStageClass, plural, scheduleIdle, sizeKey } from './game-shell'
import { drawBoard, drawBottomBun, drawLayer, drawTopBun, type Kind } from './stack-draw'
import {
  SCENES,
  SNOW_BY_SCENE,
  drawSceneFx,
  drawStackLight,
  makeCanvas,
  makeSprites,
  renderScene,
  renderSpotlight,
  renderVignette,
  sceneFor,
  type Sprites,
} from './stack-scenes'

export { drawTopBun }

type Sprite = { canvas: HTMLCanvasElement; ox: number; oy: number; w: number; h: number; v: number }
type Layer = { x: number; w: number; kind: Kind; sprite?: Sprite }
type Debris = { x: number; y: number; w: number; kind: Kind; vy: number; vx: number; rot: number; vr: number; sprite?: Sprite; crop?: { sprite: Sprite; offset: number } }
type Flake = { x: number; y: number; r: number; vy: number; drift: number }
type Phase = 'idle' | 'playing' | 'over'

const SEQUENCE: Kind[] = ['patty', 'cheese', 'lettuce', 'tomato', 'bacon', 'patty', 'cheese', 'onion']
const PERFECT_TOLERANCE = 0.012
const GROW_EVERY = 3
const SHADOW_PAD = 10
const SCENE_FADE_SECONDS = 1.2
const MAX_FLAKES = Math.max(...SNOW_BY_SCENE)

/**
 * Bakes a shape (plus rim light and drop shadow) into an offscreen canvas once,
 * so every frame only blits images instead of re-running gradients and shadowBlur.
 */
function bakeSprite(w: number, h: number, padTop: number, dpr: number, v: number, lit: boolean, paint: (ctx: CanvasRenderingContext2D, x: number, y: number) => void): Sprite {
  const cw = Math.ceil(w + SHADOW_PAD * 2)
  const ch = Math.ceil(h + padTop + SHADOW_PAD)
  const base = makeCanvas(cw, ch, dpr)
  paint(base.ctx, SHADOW_PAD, padTop)
  if (lit) drawStackLight(base.ctx, SHADOW_PAD, 0, w, ch)
  const out = makeCanvas(cw, ch, dpr)
  out.ctx.shadowColor = 'rgba(0,0,0,0.38)'
  out.ctx.shadowBlur = 6 * dpr
  out.ctx.shadowOffsetY = 3 * dpr
  out.ctx.drawImage(base.canvas, 0, 0, cw, ch)
  return { canvas: out.canvas, ox: SHADOW_PAD, oy: padTop, w: cw, h: ch, v }
}

function blit(ctx: CanvasRenderingContext2D, s: Sprite, x: number, y: number) {
  ctx.drawImage(s.canvas, x - s.ox, y - s.oy, s.w, s.h)
}

const ruleIcon = 'size-6 text-white'
const STACK_RULES: RuleSection[] = [
  {
    heading: 'Jak grać',
    items: [{ icon: <MousePointerClick className={ruleIcon} aria-hidden="true" />, text: 'Stuknij albo wciśnij spację, żeby upuścić składnik' }],
  },
  {
    heading: 'Dobrze',
    items: [
      { icon: <Layers className={ruleIcon} aria-hidden="true" />, text: 'Każda trafiona warstwa', badge: '+1', tone: 'good' },
      { icon: <Sparkles className="size-6 text-[#f1c572]" aria-hidden="true" />, text: 'Idealne trafienie', badge: 'Idealnie!', tone: 'good' },
      { icon: <MoveHorizontal className="size-6 text-[#8ef0b8]" aria-hidden="true" />, text: '3 idealne z rzędu', badge: 'Szerzej', tone: 'good' },
    ],
  },
  {
    heading: 'Źle',
    items: [
      { icon: <Scissors className="size-6 text-[#ffb3ab]" aria-hidden="true" />, text: 'Krzywo – nadmiar się ucina', badge: 'Węziej', tone: 'bad' },
      { icon: <Trophy className="size-6 text-[#ffb3ab]" aria-hidden="true" />, text: 'Pudło', badge: 'Koniec', tone: 'bad' },
    ],
  },
]

function StackGameStage({ competitive, ended, startsAt, bestKnown, onBest }: {
  competitive: boolean
  ended: boolean
  startsAt?: string
  bestKnown: number
  onBest: (layers: number) => void
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  const [score, setScore] = useState(0)
  const [perfects, setPerfects] = useState(0)
  const [result, setResult] = useState({ layers: 0, perfects: 0 })
  const [ranked, setRanked] = useState<ChristmasFinishResult | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { mutate } = useSWRConfig()
  const gameRef = useRef<Promise<string | null> | null>(null)
  const finishRef = useRef<(layers: number, perfects: number) => void>(() => {})
  const phaseRef = useRef<Phase>('idle')
  const dropRef = useRef<() => void>(() => {})
  const resetRef = useRef<() => void>(() => {})
  const [muted, setMuted] = useState(false)
  const audioRef = useRef<ReturnType<typeof createGameAudio> | null>(null)
  if (!audioRef.current && typeof window !== 'undefined') audioRef.current = createGameAudio()

  useEffect(() => {
    audioRef.current?.setMuted(muted)
  }, [muted])

  useEffect(() => () => audioRef.current?.dispose(), [])

  useEffect(() => {
    const sound = (name: Parameters<NonNullable<typeof audioRef.current>['play']>[0], pitch?: number) => audioRef.current?.play(name, pitch)
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    let width = 0
    let height = 0
    let dpr = 1
    let version = 0
    let lastSize = ''
    let idleTask = 0
    let backgrounds: (HTMLCanvasElement | null)[] = []
    const background = (i: number) => (backgrounds[i] ??= renderScene(i, width, height, dpr))
    const prebakeNext = () => {
      const next = backgrounds.findIndex((b) => !b)
      if (next < 0) return
      background(next)
      idleTask = scheduleIdle(prebakeNext)
    }
    let spotlight: HTMLCanvasElement | null = null
    let vignette: HTMLCanvasElement | null = null
    let fx: Sprites | null = null
    let board: Sprite | null = null
    let bottomBun: Sprite | null = null
    let topBun: Sprite | null = null

    const layerH = () => Math.max(16, Math.min(26, width * 0.055))

    const resize = () => {
      const key = sizeKey(wrap)
      if (key === lastSize) return
      lastSize = key
      ;({ width, height, dpr } = fitCanvas(canvas, wrap))
      if (width < 2 || height < 2) return
      version++
      // Only the opening scene is baked up front; the rest are baked in idle time before they are needed.
      backgrounds = SCENES.map(() => null)
      background(0)
      cancelIdle(idleTask)
      idleTask = scheduleIdle(prebakeNext)
      spotlight = renderSpotlight(width, height, dpr)
      vignette = renderVignette(width, height, dpr)
      fx = makeSprites(width, height)
      const h = layerH()
      board = bakeSprite(width - SHADOW_PAD * 2, h * 13, h, dpr, version, false, (c, _x, y) => drawBoard(c, width, y, h, 0))
      board.ox = 0
      bottomBun = bakeSprite(width * 0.6, h * 1.15, SHADOW_PAD, dpr, version, true, (c, x, y) => drawBottomBun(c, x, y, width * 0.6, h * 1.15))
      topBun = null
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(wrap)

    const flakes: Flake[] = Array.from({ length: MAX_FLAKES }, () => ({
      x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 2, vy: 0.015 + Math.random() * 0.04, drift: Math.random() * 6,
    }))

    // Positions and widths are fractions of the canvas width so the game scales with any screen.
    const g = {
      stack: [] as Layer[],
      current: { x: 0, w: 0.56, kind: 'patty' as Kind } as Layer,
      dir: 1,
      speed: 0.45,
      debris: [] as Debris[],
      camera: 0,
      streak: 0,
      perfects: 0,
      perfectFlash: 0,
      finished: false,
      scene: 0,
      prevScene: 0,
      blend: 1,
      font: getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif',
    }

    const spriteFor = (item: { w: number; kind: Kind; sprite?: Sprite }) => {
      if (!item.sprite || item.sprite.v !== version) {
        const h = layerH()
        const w = Math.max(1, item.w * width)
        item.sprite = bakeSprite(w, h, SHADOW_PAD, dpr, version, true, (c, x, y) => drawLayer(c, item.kind, x, y, w, h))
      }
      return item.sprite
    }

    const spawn = () => {
      const top = g.stack[g.stack.length - 1]
      const level = g.stack.length
      g.current = { x: g.dir > 0 ? -top.w * 0.2 : 1 - top.w * 0.8, w: top.w, kind: SEQUENCE[(level - 1) % SEQUENCE.length] }
      g.speed = Math.min(1.25, 0.42 + level * 0.035)
    }

    const reset = () => {
      g.stack = [{ x: 0.22, w: 0.56, kind: 'patty' }]
      g.debris = []
      g.camera = 0
      g.streak = 0
      g.perfects = 0
      g.finished = false
      g.dir = 1
      g.scene = 0
      g.prevScene = 0
      g.blend = 1
      topBun = null
      spawn()
    }
    reset()
    resetRef.current = reset

    dropRef.current = () => {
      if (phaseRef.current !== 'playing' || g.finished) return
      const top = g.stack[g.stack.length - 1]
      const cur = g.current
      const left = Math.max(cur.x, top.x)
      const right = Math.min(cur.x + cur.w, top.x + top.w)
      const overlap = right - left
      const h = layerH()
      const y = g.stack.length * h

      if (overlap <= 0) {
        g.debris.push({ x: cur.x, y, w: cur.w, kind: cur.kind, vy: 0, vx: g.dir * 0.1, rot: 0, vr: g.dir * 2, sprite: cur.sprite })
        g.finished = true
        sound('fall')
        setTimeout(() => {
          sound('over')
          const layers = g.stack.length - 1
          setResult({ layers, perfects: g.perfects })
          onBest(layers)
          finishRef.current(layers, g.perfects)
          phaseRef.current = 'over'
          setPhase('over')
        }, 900)
        return
      }

      if (Math.abs(cur.x - top.x) <= PERFECT_TOLERANCE) {
        g.streak += 1
        g.perfects += 1
        g.perfectFlash = 1
        const grow = g.streak % GROW_EVERY === 0 ? 0.03 : 0
        const w = Math.min(0.56, top.w + grow)
        g.stack.push({ x: top.x - (w - top.w) / 2, w, kind: cur.kind, sprite: grow ? undefined : cur.sprite })
        setPerfects(g.perfects)
        sound('drop')
        // Each perfect in a row climbs a semitone so streaks feel rewarding.
        sound('perfect', Math.pow(2, Math.min(g.streak - 1, 12) / 12))
        if (grow) sound('grow')
      } else {
        g.streak = 0
        sound('drop')
        sound('miss')
        const cutX = cur.x < top.x ? cur.x : right
        const cutW = cur.w - overlap
        const side = cur.x < top.x ? -1 : 1
        g.debris.push({
          x: cutX, y, w: cutW, kind: cur.kind, vy: 0, vx: side * 0.08, rot: 0, vr: side * 3,
          crop: cur.sprite ? { sprite: cur.sprite, offset: (cutX - cur.x) * width } : undefined,
        })
        g.stack.push({ x: left, w: overlap, kind: cur.kind })
      }
      g.dir *= -1
      const layers = g.stack.length - 1
      setScore(layers)
      const next = sceneFor(layers)
      if (next !== g.scene) {
        g.prevScene = g.scene
        g.scene = next
        g.blend = 0
      }
      spawn()
    }

    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!fx || !board || !bottomBun || !spotlight || !vignette) return
      const t = now / 1000
      const h = layerH()
      const baseY = height - h * 3

      g.blend = Math.min(1, g.blend + dt / SCENE_FADE_SECONDS)
      const fading = g.blend < 1
      if (fading) {
        ctx.drawImage(background(g.prevScene), 0, 0, width, height)
        ctx.globalAlpha = g.blend
      }
      ctx.drawImage(background(g.scene), 0, 0, width, height)
      ctx.globalAlpha = 1
      if (fading) drawSceneFx(ctx, g.prevScene, width, height, t, 1 - g.blend, fx)
      drawSceneFx(ctx, g.scene, width, height, t, g.blend, fx)

      const snow = Math.round(SNOW_BY_SCENE[g.prevScene] + (SNOW_BY_SCENE[g.scene] - SNOW_BY_SCENE[g.prevScene]) * g.blend)
      ctx.fillStyle = 'rgba(255,255,255,0.7)'
      ctx.beginPath()
      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i]
        f.y += f.vy * dt * 3
        f.drift += dt
        if (f.y > 1) { f.y = -0.02; f.x = Math.random() }
        if (i >= snow) continue
        const fx2 = f.x * width + Math.sin(f.drift) * 5
        const fy = f.y * height
        ctx.moveTo(fx2 + f.r, fy)
        ctx.arc(fx2, fy, f.r, 0, Math.PI * 2)
      }
      ctx.fill()

      ctx.globalAlpha = g.scene === 0 ? 1 : 0.55
      ctx.drawImage(spotlight, 0, 0, width, height)
      ctx.globalAlpha = 1

      const playing = phaseRef.current === 'playing' && !g.finished
      if (playing) {
        g.current.x += g.dir * g.speed * dt
        if (g.current.x + g.current.w > 1.08) { g.current.x = 1.08 - g.current.w; g.dir = -1 }
        if (g.current.x < -0.08) { g.current.x = -0.08; g.dir = 1 }
      }

      const targetCam = Math.max(0, g.stack.length * h - height * 0.45)
      g.camera += (targetCam - g.camera) * Math.min(1, dt * 6)

      ctx.save()
      ctx.translate(0, g.camera)

      if (baseY + h * 0.95 - h + g.camera < height) blit(ctx, board, 0, baseY + h * 0.95)
      blit(ctx, bottomBun, width * 0.2, baseY)

      const minI = Math.max(1, Math.floor((g.camera - h * 4) / h))
      const maxI = Math.ceil((baseY + g.camera + h * 6) / h)
      for (let i = minI; i < g.stack.length && i <= maxI; i++) {
        const layer = g.stack[i]
        blit(ctx, spriteFor(layer), layer.x * width, baseY - i * h)
      }

      // Also drawn under the start overlay so its sprite is baked and on the GPU before the first move.
      if (!g.finished && phaseRef.current !== 'over') blit(ctx, spriteFor(g.current), g.current.x * width, baseY - g.stack.length * h)

      if ((phaseRef.current === 'over' || g.finished) && g.stack.length > 1) {
        const top = g.stack[g.stack.length - 1]
        const bunW = Math.max(top.w, 0.3) * width + 6
        if (!topBun || topBun.v !== version) {
          const pad = Math.min(h * 2.4, bunW * 0.42) + Math.min(bunW * 0.5, 110) * 1.2 + SHADOW_PAD
          topBun = bakeSprite(bunW, h, pad, dpr, version, false, (c, x, y) => drawTopBun(c, x, y, bunW, h))
        }
        blit(ctx, topBun, (top.x + top.w / 2) * width - bunW / 2, baseY - g.stack.length * h)
      }

      for (let i = g.debris.length - 1; i >= 0; i--) {
        const d = g.debris[i]
        d.vy += 900 * dt
        d.y -= d.vy * dt
        d.x += d.vx * dt
        d.rot += d.vr * dt
        const py = baseY - d.y
        if (py + g.camera > height + 200) { g.debris.splice(i, 1); continue }
        const w = d.w * width
        ctx.save()
        ctx.translate(d.x * width + w / 2, py + h / 2)
        ctx.rotate(d.rot)
        if (d.crop && d.crop.sprite.v === version) {
          const src = d.crop.sprite
          const k = src.canvas.width / src.w
          ctx.drawImage(src.canvas, (src.ox + d.crop.offset) * k, 0, w * k, src.h * k, -w / 2, -h / 2 - src.oy, w, src.h)
        } else {
          blit(ctx, spriteFor(d), -w / 2, -h / 2)
        }
        ctx.restore()
      }
      ctx.restore()
      ctx.drawImage(vignette, 0, 0, width, height)

      ctx.textAlign = 'center'
      if (g.perfectFlash > 0) {
        ctx.globalAlpha = Math.min(1, g.perfectFlash * 1.5)
        ctx.fillStyle = '#f1c572'
        ctx.font = `900 italic ${Math.round(width * 0.07)}px ${g.font}`
        ctx.fillText(g.streak > 1 ? `Idealnie! x${g.streak}` : 'Idealnie!', width / 2, height * 0.28 - (1 - g.perfectFlash) * 20)
        g.perfectFlash = Math.max(0, g.perfectFlash - dt * 1.4)
      }
      ctx.globalAlpha = 1
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      cancelIdle(idleTask)
      observer.disconnect()
    }
  }, [onBest])

  useEffect(() => {
    if (phase !== 'playing') return
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || (e.code !== 'Space' && e.key !== 'Enter' && e.key !== 'ArrowDown')) return
      e.preventDefault()
      dropRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase])

  useEffect(() => {
    finishRef.current = async (layers, perfectCount) => {
      const pending = gameRef.current
      gameRef.current = null
      if (!pending) return
      setSubmitting(true)
      try {
        const id = await pending
        if (!id) return
        const outcome = await finishChristmasGame(id, layers, perfectCount)
        setRanked(outcome)
        if (outcome.flagged) toast.error('Ten wynik nie przeszedł weryfikacji i nie trafił do rankingu.')
        mutate(CHRISTMAS_STATE_KEY)
        mutate(CHRISTMAS_LEADERBOARD_KEY)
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
    setRanked(null)
    // The round starts instantly; the server-side game id is fetched in parallel and awaited on finish.
    gameRef.current = competitive
      ? startChristmasGame().catch((error) => {
          toast.error(christmasErrorMessage(error))
          return null
        })
      : null
    resetRef.current()
    setScore(0)
    setPerfects(0)
    phaseRef.current = 'playing'
    setPhase('playing')
  }

  return (
    <div
      ref={wrapRef}
      onPointerDown={(e) => { if (phase === 'playing') { e.preventDefault(); dropRef.current() } }}
      className={cn(gameStageClass, 'bg-[#0f1a2b]', phase === 'playing' && 'cursor-pointer')}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block" role="img" aria-label="Plansza gry Świąteczny Burger" />

      {phase === 'playing' && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3 text-white">
          <span className="flex flex-col rounded-2xl bg-black/35 px-3 py-1.5" aria-live="polite">
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">Warstwy</span>
            <span className="text-2xl font-black italic tabular-nums leading-none">{score}</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1.5 text-xs font-bold">
              <Sparkles className="size-3.5 text-[#f1c572]" aria-hidden="true" />
              {perfects} {plural(perfects, 'idealne', 'idealne', 'idealnych')}
            </span>
            <MuteButton muted={muted} onToggle={() => setMuted((m) => !m)} />
          </div>
        </div>
      )}

      {phase === 'idle' && (
        <GameIntro
          icon={<Layers className="size-10" aria-hidden="true" />}
          accent="#d71f16"
          title="Świąteczny Burger"
          subtitle="Zbuduj najwyższego!"
          meta={competitive ? 'Ranking trwa - wynik się liczy' : ended ? 'Wydarzenie zakończone - tryb treningowy' : `Trening - ranking startuje ${startsAt ? christmasDate(startsAt) : 'wkrótce'}`}
          sections={STACK_RULES}
          ranking={<GameRankingPanel game="stack" />}
          onPlay={start}
        />
      )}

      {phase !== 'playing' && (
        <div className="absolute right-3 top-3 z-20">
          <MuteButton muted={muted} onToggle={() => setMuted((m) => !m)} />
        </div>
      )}

      {phase === 'over' && (
        <div className="absolute inset-0 flex flex-col items-center justify-start gap-4 bg-[linear-gradient(to_bottom,#0f1a2b_0%,rgba(15,26,43,0.85)_38%,transparent_58%)] p-6 pt-8 text-center text-white">
          {(
            <>
              <span className="grid size-11 place-items-center rounded-2xl bg-[#f1c572] text-[#141110]"><Trophy className="size-5" aria-hidden="true" /></span>
              <div className="flex flex-col gap-1">
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-white/60">Twój burger</p>
                <p className="text-5xl font-black italic tabular-nums leading-none">{result.layers} <span className="text-2xl">{plural(result.layers, 'warstwa', 'warstwy', 'warstw')}</span></p>
                <p className="text-sm text-white/70">{result.perfects} {plural(result.perfects, 'idealne trafienie', 'idealne trafienia', 'idealnych trafień')}</p>
                {result.layers > 0 && (ranked ? ranked.record : result.layers >= bestKnown) ? (
                  <p className="font-script text-2xl text-[#f1c572]">Nowy rekord!</p>
                ) : (
                  <p className="text-sm text-white/60">Rekord: {bestKnown}</p>
                )}
                {competitive ? (
                  <p className="mt-1 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/85" aria-live="polite">
                    {submitting ? 'Zapisuję wynik…' : ranked?.rank ? `Jesteś ${ranked.rank}. w rankingu` : 'Wynik zapisany'}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-white/60">
                    {ended ? 'Ranking zakończony - gra dla zabawy' : `Trening - ranking startuje ${startsAt ? christmasDate(startsAt) : 'wkrótce'}`}
                  </p>
                )}
              </div>
            </>
          )}
          <button
            type="button"
            onClick={start}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-[#d71f16] px-6 text-sm font-black uppercase tracking-wide text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Zagraj jeszcze raz
          </button>
        </div>
      )}
    </div>
  )
}

export function ChristmasStackGame() {
  const [open, setOpen] = useState(false)
  const [best, setBest] = useState(0)
  const { data: event } = useSWR(CHRISTMAS_STATE_KEY, fetchChristmasState)
  const competitive = Boolean(event?.active)
  const ended = Boolean(event?.ended)
  const bestScore = Math.max(best, event?.best_score ?? 0)
  const close = useCallback(() => setOpen(false), [])
  const onBest = useCallback((layers: number) => setBest((b) => Math.max(b, layers)), [])

  return (
    <>
      <GameLauncherBar
        icon={<Layers className="size-6" aria-hidden="true" />}
        title="Świąteczny Burger"
        tagline={ended ? 'Edycja świąteczna zakończona - zagraj dla zabawy.' : 'Układaj składniki jak najwyżej - liczy się do rankingu.'}
        meta={bestScore > 0 ? `Twój rekord: ${bestScore} ${plural(bestScore, 'warstwa', 'warstwy', 'warstw')}` : competitive ? 'Ranking trwa' : 'Tryb treningowy'}
        accent="#d71f16"
        image="/images/game-tile-stack.webp"
        onPlay={() => setOpen(true)}
      />
      <GameFullscreen open={open} title="Świąteczny Burger" onClose={close}>
        <StackGameStage competitive={competitive} ended={ended} startsAt={event?.starts_at} bestKnown={bestScore} onBest={onBest} />
      </GameFullscreen>
    </>
  )
}
