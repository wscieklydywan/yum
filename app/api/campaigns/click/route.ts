import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

const CAMPAIGN = /^[a-z0-9_-]{1,80}$/
const BOT_UA = /bot|crawl|spider|facebookexternalhit|facebot|meta-externalagent|whatsapp|telegrambot|slackbot|discordbot|linkedinbot|pinterest|preview|slurp|headless|curl|wget|python|node-fetch|lighthouse|pagespeed/i

export async function POST(request: Request) {
  const ua = request.headers.get('user-agent') ?? ''
  if (!ua || BOT_UA.test(ua)) return NextResponse.json({ ok: false }, { status: 202 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const campaign = typeof body?.campaign === 'string' ? body.campaign.trim().toLowerCase() : ''
  if (!CAMPAIGN.test(campaign)) return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })

  const { error } = await createAdminClient().rpc('record_campaign_click', { p_campaign: campaign })
  if (error) {
    console.error('[campaign-click]', error)
    return NextResponse.json({ ok: false }, { status: 202 })
  }

  return NextResponse.json({ ok: true })
}
