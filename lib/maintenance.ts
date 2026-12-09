import { NextResponse, type NextRequest } from 'next/server'

export const isMaintenanceMode = () => process.env.MAINTENANCE_MODE === '1'

const RETRY_AFTER_SECONDS = '600'

const page = `<!DOCTYPE html>
<html lang="pl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="60">
<title>Przerwa techniczna – Yummy Rybnik</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f7f1ea;color:#1a1513;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;box-sizing:border-box}
  main{max-width:440px;text-align:center;display:flex;flex-direction:column;gap:16px}
  .dot{width:56px;height:56px;border-radius:999px;background:#e2261c;margin:0 auto}
  h1{margin:0;font-size:28px;line-height:1.2}
  p{margin:0;color:#4a403b;font-size:17px;line-height:1.5}
  small{color:#7a6e67;font-size:14px}
</style>
</head>
<body>
<main>
  <div class="dot" aria-hidden="true"></div>
  <h1>Krótka przerwa techniczna</h1>
  <p>Przenosimy system na szybszy serwer. Za kilka minut wszystko wróci do normy, a Twoje konto, punkty i zamówienia zostaną bez zmian.</p>
  <small>Strona odświeży się sama.</small>
</main>
</body>
</html>`

export function maintenanceResponse(request: NextRequest) {
  const headers = { 'Retry-After': RETRY_AFTER_SECONDS, 'Cache-Control': 'no-store' }
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'maintenance', message: 'Przerwa techniczna, spróbuj za kilka minut.' }, { status: 503, headers })
  }
  return new NextResponse(page, { status: 503, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } })
}
