import { createHmac } from 'node:crypto'
import { NextResponse, type NextRequest } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'

const BOT_UA = /bot|crawl|spider|facebookexternalhit|facebot|meta-externalagent|preview|slurp|headless|curl|wget|python|node-fetch/i
const TARGET = '/?utm_source=facebook&utm_medium=social&utm_campaign=swieta'

function visitorHash(request: NextRequest) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || ''
  if (!ip) return null
  return createHmac('sha256', process.env.YUMMY_SUPABASE_SECRET_KEY ?? 'yummy').update(ip).digest('hex')
}

const SHARE_CRAWLER = /facebookexternalhit|facebot|meta-externalagent|twitterbot|whatsapp|telegrambot|slackbot|discordbot|linkedinbot/i
const OG_TITLE = 'Yummy Rybnik – burgery, które rozgrzewają'
const OG_DESCRIPTION = 'Soczyste smash burgery, chrupiące frytki i świąteczny klimat. Wpadnij do Yummy w Rybniku albo zamów online – a w aplikacji zgarnij kupony na jedzenie!'

function sharePreview(request: NextRequest) {
  const origin = new URL(request.url).origin
  const url = new URL(TARGET, origin).toString()
  const image = `${origin}/images/og-yummy-zaproszenie.png`
  const html = `<!doctype html><html lang="pl"><head><meta charset="utf-8">
<title>${OG_TITLE}</title>
<meta name="description" content="${OG_DESCRIPTION}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Yummy Rybnik">
<meta property="og:locale" content="pl_PL">
<meta property="og:url" content="${new URL(request.url).toString()}">
<meta property="og:title" content="${OG_TITLE}">
<meta property="og:description" content="${OG_DESCRIPTION}">
<meta property="og:image" content="${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${url}">
</head><body><a href="${url}">Yummy Rybnik</a></body></html>`
  return new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const ua = request.headers.get('user-agent') ?? ''
  if (SHARE_CRAWLER.test(ua)) return sharePreview(request)
  const redirect = NextResponse.redirect(new URL(TARGET, request.url))
  const visitor = visitorHash(request)
  if (!/^[a-f0-9]{8}$/.test(code) || !visitor || !ua || BOT_UA.test(ua)) return redirect

  try {
    const { data } = await (await createClient()).auth.getUser()
    await createAdminClient().rpc('christmas_record_share_visit', {
      p_code: code,
      p_visitor: visitor,
      p_viewer: data.user?.id ?? null,
    })
  } catch {}
  return redirect
}
