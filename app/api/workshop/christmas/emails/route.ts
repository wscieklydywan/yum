import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'
import { sendTransactionalEmail } from '@/lib/email'
import {
  renderChristmasPodiumEmail,
  renderChristmasRunnerUpEmail,
  type WinnerPrizeItem,
} from '@/lib/christmas-winner-emails'
import type { ChristmasGameKind } from '@/lib/christmas'

export type WorkshopWinnerRow = {
  game: ChristmasGameKind
  place: number
  user_id: string
  score: number
  prize: string
  stars: number
  code: string | null
  expires_at: string | null
  emailed_at: string | null
  full_name: string | null
  email: string | null
  items: WinnerPrizeItem[]
  prize_title: string
}

type SettingsPrize = {
  place?: number | string
  title?: string
  items?: WinnerPrizeItem[]
}

async function loadWinnersWithDetails() {
  const admin = createAdminClient()
  const [{ data: rows, error }, { data: settings, error: settingsError }] = await Promise.all([
    admin
      .from('christmas_winners')
      .select('game, place, user_id, score, prize, stars, code, expires_at, emailed_at, profiles(full_name, email)')
      .order('game', { ascending: false })
      .order('place', { ascending: true }),
    admin.from('christmas_settings').select('prizes, gift_prizes').eq('id', 1).single(),
  ])
  if (error || settingsError) throw new Error('Nie udało się wczytać listy zwycięzców.')

  const stackPrizes = (settings?.prizes ?? []) as SettingsPrize[]
  const giftPrizes = (settings?.gift_prizes ?? []) as SettingsPrize[]

  return (rows ?? []).map((row): WorkshopWinnerRow => {
    const profileRaw = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
    const profile = (profileRaw ?? null) as { full_name?: string | null; email?: string | null } | null
    const list = row.game === 'gift' ? giftPrizes : stackPrizes
    const prizeDef = list.find((p) => Number(p.place) === Number(row.place))
    return {
      game: row.game as ChristmasGameKind,
      place: Number(row.place),
      user_id: String(row.user_id),
      score: Number(row.score),
      prize: String(row.prize),
      stars: Number(row.stars),
      code: row.code ? String(row.code) : null,
      expires_at: row.expires_at ? String(row.expires_at) : null,
      emailed_at: row.emailed_at ? String(row.emailed_at) : null,
      full_name: profile?.full_name ?? null,
      email: profile?.email ?? null,
      items: prizeDef?.items ?? [],
      prize_title: prizeDef?.title ?? String(row.prize),
    }
  })
}

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response
  try {
    const winners = await loadWinnersWithDetails()
    return NextResponse.json({ winners }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Nie udało się wczytać zwycięzców.' },
      { status: 503 },
    )
  }
}

export async function POST(request: Request) {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const body = (await request.json().catch(() => null)) as { action?: 'send_test' | 'send_all'; testEmail?: string } | null
  if (!body?.action) {
    return NextResponse.json({ error: 'Wybierz akcję wysyłki.' }, { status: 400 })
  }

  try {
    const winners = await loadWinnersWithDetails()

    if (body.action === 'send_test') {
      const targetEmail = (body.testEmail ?? auth.user.email ?? '').trim()
      if (!targetEmail || !targetEmail.includes('@')) {
        return NextResponse.json({ error: 'Podaj poprawny adres e-mail do testu.' }, { status: 400 })
      }
      const podiumSample = winners.find((w) => w.place === 1 && w.game === 'stack') ?? winners.find((w) => w.place <= 3)
      const runnerSample = winners.find((w) => w.place >= 4 && w.place <= 10)
      if (!podiumSample || !runnerSample) {
        return NextResponse.json({ error: 'Brak rozliczonych zwycięzców do podglądu.' }, { status: 400 })
      }

      const podiumRendered = renderChristmasPodiumEmail({
        recipientName: podiumSample.full_name ?? 'Mateusz',
        game: podiumSample.game,
        place: podiumSample.place as 1 | 2 | 3,
        score: podiumSample.score,
        prizeTitle: podiumSample.prize_title,
        prizeItems: podiumSample.items,
        code: podiumSample.code ?? 'MIKOLAJ-TEST',
        expiresAt: podiumSample.expires_at ?? new Date(Date.now() + 30 * 86400_000).toISOString(),
      })
      const runnerRendered = renderChristmasRunnerUpEmail({
        recipientName: runnerSample.full_name ?? 'Mateusz',
        game: runnerSample.game,
        place: runnerSample.place,
        score: runnerSample.score,
        stars: runnerSample.stars,
      })

      const [r1, r2] = await Promise.all([
        sendTransactionalEmail({
          to: targetEmail,
          subject: `[TEST PODIUM] ${podiumRendered.subject}`,
          html: podiumRendered.html,
          text: podiumRendered.text,
        }),
        sendTransactionalEmail({
          to: targetEmail,
          subject: `[TEST 4-10] ${runnerRendered.subject}`,
          html: runnerRendered.html,
          text: runnerRendered.text,
        }),
      ])
      return NextResponse.json({ ok: true, sent: 2, to: targetEmail, results: [r1, r2] })
    }

    if (body.action === 'send_all') {
      const admin = createAdminClient()
      const pending = winners.filter((w) => !w.emailed_at && w.email)
      let sentCount = 0
      const failures: { game: string; place: number; email: string | null; error: string }[] = []

      for (const w of pending) {
        if (!w.email) continue
        try {
          const email = w.place <= 3 && w.code
            ? renderChristmasPodiumEmail({
                recipientName: w.full_name ?? 'Graczu',
                game: w.game,
                place: w.place as 1 | 2 | 3,
                score: w.score,
                prizeTitle: w.prize_title,
                prizeItems: w.items,
                code: w.code,
                expiresAt: w.expires_at ?? new Date(Date.now() + 30 * 86400_000).toISOString(),
              })
            : renderChristmasRunnerUpEmail({
                recipientName: w.full_name ?? 'Graczu',
                game: w.game,
                place: w.place,
                score: w.score,
                stars: w.stars,
              })

          await sendTransactionalEmail({
            to: w.email,
            subject: email.subject,
            html: email.html,
            text: email.text,
          })
          await admin
            .from('christmas_winners')
            .update({ emailed_at: new Date().toISOString() })
            .eq('game', w.game)
            .eq('place', w.place)
          sentCount++
        } catch (err) {
          failures.push({
            game: w.game,
            place: w.place,
            email: w.email,
            error: err instanceof Error ? err.message : 'Błąd wysyłki',
          })
        }
      }

      const updated = await loadWinnersWithDetails()
      return NextResponse.json({ ok: failures.length === 0, sent: sentCount, failures, winners: updated })
    }

    return NextResponse.json({ error: 'Nieznana akcja.' }, { status: 400 })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Nie udało się wysłać wiadomości.' },
      { status: 500 },
    )
  }
}
