'use client'
import { useEffect, useRef } from 'react'
import { drawTopBun } from '@/components/club/christmas/christmas-stack-game'
export default function P() {
  const r = useRef<HTMLCanvasElement>(null)
  useEffect(() => { const c = r.current!; const ctx = c.getContext('2d')!; ctx.fillStyle = '#123'; ctx.fillRect(0,0,800,300); drawTopBun(ctx, 40, 180, 300, 24); drawTopBun(ctx, 420, 180, 120, 24); drawTopBun(ctx, 600, 180, 180, 20) }, [])
  return <canvas ref={r} width={800} height={300} />
}
