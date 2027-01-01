import type { ChristmasGameKind } from './christmas'

const SITE_URL = 'https://www.yummyrybnik.pl'
const LOGO_URL = 'https://yummyrybnik.pl/images/yummy-logo-email.png'

const SOCIALS = {
  instagram: 'https://www.instagram.com/yummyrybnik/',
  facebook: 'https://www.facebook.com/yummypolska',
  tiktok: 'https://www.tiktok.com/@yummy.polska',
} as const

export type WinnerPrizeItem = { name: string; quantity: number; choice?: boolean }

export type ChristmasPodiumEmailInput = {
  recipientName: string
  game: ChristmasGameKind
  place: 1 | 2 | 3
  score: number
  prizeTitle: string
  prizeItems: WinnerPrizeItem[]
  code: string
  expiresAt: string
}

export type ChristmasRunnerUpEmailInput = {
  recipientName: string
  game: ChristmasGameKind
  place: number
  score: number
  stars: number
}

export type RenderedEmail = {
  subject: string
  html: string
  text: string
}

const GAME_META: Record<ChristmasGameKind, { label: string; unit: string }> = {
  stack: { label: 'Świąteczny Burger', unit: 'pięter' },
  gift: { label: 'Łap Prezenty', unit: 'pkt' },
}

const MEDAL_LABELS: Record<1 | 2 | 3, { badge: string; accent: string; headline: string }> = {
  1: { badge: '1. miejsce - Złoto', accent: '#c9972c', headline: 'Wielkie zwycięstwo!' },
  2: { badge: '2. miejsce - Srebro', accent: '#6d7780', headline: 'Świetny wynik na podium!' },
  3: { badge: '3. miejsce - Brąz', accent: '#a8693b', headline: 'Podium jest Twoje!' },
}

const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function firstNameOf(fullName: string) {
  const first = fullName.trim().split(/\s+/)[0]
  if (!first) return 'Graczu'
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
}

function formatItemLabel(item: WinnerPrizeItem) {
  const name = item.name.trim()
  const normalized = name.charAt(0).toUpperCase() + name.slice(1).toLowerCase()
  const qty = item.quantity > 1 ? `${item.quantity}x ` : '1x '
  const choice = item.choice ? ' (smak do wyboru)' : ''
  return `${qty}${normalized}${choice}`
}

function emailLayout({
  preheader,
  eyebrow,
  title,
  accentColor,
  bodyHtml,
}: {
  preheader: string
  eyebrow: string
  title: string
  accentColor: string
  bodyHtml: string
}) {
  return `<!DOCTYPE html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f7f1ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1513;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f7f1ea;">
    <tr>
      <td align="center" style="padding:28px 14px 36px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
          <tr>
            <td align="center" style="padding:0 0 22px;">
              <a href="${SITE_URL}" style="text-decoration:none;">
                <img src="${LOGO_URL}" width="160" height="96" alt="Yummy Rybnik" style="display:block;border:0;outline:none;width:160px;height:auto;">
              </a>
            </td>
          </tr>
          <tr>
            <td style="background-color:#ffffff;border-radius:24px;overflow:hidden;box-shadow:0 12px 30px rgba(26,21,19,0.06);">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="height:6px;background-color:${accentColor};font-size:0;line-height:0;">&nbsp;</td>
                </tr>
                <tr>
                  <td style="padding:34px 30px 10px;">
                    <p style="margin:0 0 10px;font-size:12px;font-weight:800;letter-spacing:1.8px;text-transform:uppercase;color:${accentColor};">
                      ${escapeHtml(eyebrow)}
                    </p>
                    <h1 style="margin:0 0 14px;font-size:28px;line-height:1.18;font-weight:900;color:#1a1513;">
                      ${escapeHtml(title)}
                    </h1>
                  </td>
                </tr>
                ${bodyHtml}
                <tr>
                  <td style="padding:24px 30px 32px;border-top:1px solid #f0e6dc;">
                    <p style="margin:0 0 12px;font-size:14px;font-weight:800;color:#1a1513;">
                      Śledź Yummy, żeby złapać kolejną edycję
                    </p>
                    <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#4a403b;">
                      Kolejne wyzwania, minigry i darmowe burgerowe nagrody startują wkrótce. Obserwuj nasze kanały i zaglądaj do Yummy Club, żeby od początku walczyć o TOP 3!
                    </p>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding-right:8px;padding-bottom:8px;">
                          <a href="${SOCIALS.instagram}" style="display:inline-block;padding:9px 14px;border-radius:999px;background-color:#f7f1ea;color:#1a1513;font-size:13px;font-weight:700;text-decoration:none;">Instagram</a>
                        </td>
                        <td style="padding-right:8px;padding-bottom:8px;">
                          <a href="${SOCIALS.facebook}" style="display:inline-block;padding:9px 14px;border-radius:999px;background-color:#f7f1ea;color:#1a1513;font-size:13px;font-weight:700;text-decoration:none;">Facebook</a>
                        </td>
                        <td style="padding-bottom:8px;">
                          <a href="${SOCIALS.tiktok}" style="display:inline-block;padding:9px 14px;border-radius:999px;background-color:#f7f1ea;color:#1a1513;font-size:13px;font-weight:700;text-decoration:none;">TikTok</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:20px 14px 0;font-size:12px;line-height:1.6;color:#7a6e67;">
              Wiadomość dotyczy wyników świątecznego konkursu w Yummy Club.<br>
              Yummy Rybnik &middot; ul. Gen. W. Andersa 7, Rybnik &middot; <a href="${SITE_URL}" style="color:#7a6e67;text-decoration:underline;">yummyrybnik.pl</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export function renderChristmasPodiumEmail(input: ChristmasPodiumEmailInput): RenderedEmail {
  const firstName = firstNameOf(input.recipientName)
  const game = GAME_META[input.game]
  const medal = MEDAL_LABELS[input.place]
  const expiresLabel = dateFormatter.format(new Date(input.expiresAt))
  const itemsText = input.prizeItems.map(formatItemLabel)

  const subject = `Gratulacje ${firstName}! ${input.place}. miejsce w grze ${game.label} - Twoja nagroda czeka`
  const preheader = `Wygrywasz: ${input.prizeTitle}. Kod kuponu ${input.code} czeka w Yummy Club.`
  const title = `Gratulacje, ${firstName}! Masz ${input.place}. miejsce!`

  const itemsHtml = itemsText
    .map(
      (line) =>
        `<tr><td style="padding:4px 0;font-size:14px;line-height:1.45;color:#1a1513;">&#8226; <strong>${escapeHtml(line)}</strong></td></tr>`,
    )
    .join('')

  const bodyHtml = `
    <tr>
      <td style="padding:0 30px 20px;">
        <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#4a403b;">
          ${escapeHtml(medal.headline)} W świątecznym rankingu gry <strong>${escapeHtml(game.label)}</strong> zdobyłeś wynik <strong>${input.score} ${game.unit}</strong> i stajesz na podium na <strong>${input.place}. miejscu</strong>!
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f7f1ea;border:1px solid #eadcc9;border-radius:18px;">
          <tr>
            <td style="padding:22px 22px 18px;">
              <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#f1c572;color:#23190b;font-size:11px;font-weight:900;letter-spacing:1.2px;text-transform:uppercase;">
                ${escapeHtml(medal.badge)}
              </span>
              <h2 style="margin:12px 0 8px;font-size:20px;line-height:1.25;font-weight:900;color:#1a1513;">
                ${escapeHtml(input.prizeTitle)}
              </h2>
              ${itemsHtml ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 14px;">${itemsHtml}</table>` : ''}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff;border:2px dashed #e2261c;border-radius:14px;">
                <tr>
                  <td align="center" style="padding:14px 16px;">
                    <span style="display:block;font-size:11px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;color:#7a6e67;">
                      Twój kod nagrody
                    </span>
                    <span style="display:block;margin-top:4px;font-family:'Courier New',Courier,monospace;font-size:26px;font-weight:900;letter-spacing:3px;color:#e2261c;">
                      ${escapeHtml(input.code)}
                    </span>
                    <span style="display:block;margin-top:4px;font-size:12px;color:#4a403b;">
                      Ważny do ${escapeHtml(expiresLabel)}
                    </span>
                  </td>
                </tr>
              </table>
              <p style="margin:14px 0 0;font-size:13px;line-height:1.55;color:#4a403b;">
                Kupon jest już zapisany na Twoim koncie w Yummy Club. Pokaż kod na barze w lokalu (ul. Gen. W. Andersa 7, Rybnik) albo użyj go przy zamówieniu online!
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:6px 30px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td align="center" style="border-radius:999px;background-color:#e2261c;">
              <a href="${SITE_URL}/yummy-club?zakladka=kupony" style="display:inline-block;padding:15px 32px;font-size:15px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:999px;">
                Odbierz kupon w Yummy Club
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>`

  const html = emailLayout({
    preheader,
    eyebrow: `Świąteczne gierki · ${game.label}`,
    title,
    accentColor: '#e2261c',
    bodyHtml,
  })

  const text = [
    `Gratulacje, ${firstName}!`,
    ``,
    `W świątecznym rankingu gry ${game.label} zajmujesz ${input.place}. miejsce z wynikiem ${input.score} ${game.unit}.`,
    `Twoja nagroda: ${input.prizeTitle}`,
    ...itemsText.map((item) => `- ${item}`),
    ``,
    `Kod kuponu: ${input.code}`,
    `Ważny do: ${expiresLabel}`,
    `Kupon jest już w Twoim Yummy Club (${SITE_URL}/yummy-club?zakladka=kupony). Pokaż kod w lokalu przy ul. Gen. W. Andersa 7 w Rybniku lub podaj go przy zamówieniu online.`,
    ``,
    `Śledź nasze serwisy, bo kolejna edycja gier i nagród ruszy wkrótce:`,
    `- Instagram: ${SOCIALS.instagram}`,
    `- Facebook: ${SOCIALS.facebook}`,
    `- TikTok: ${SOCIALS.tiktok}`,
  ].join('\n')

  return { subject, html, text }
}

export function renderChristmasRunnerUpEmail(input: ChristmasRunnerUpEmailInput): RenderedEmail {
  const firstName = firstNameOf(input.recipientName)
  const game = GAME_META[input.game]

  const subject = `Świetna próba, ${firstName}! ${input.place}. miejsce w grze ${game.label} i +${input.stars} Stars`
  const preheader = `Wchodzisz do TOP 10 i zgarniasz +${input.stars} Stars w Yummy Club. Zobacz co dalej!`
  const title = `Świetna gra, ${firstName}! Masz TOP 10!`

  const bodyHtml = `
    <tr>
      <td style="padding:0 30px 20px;">
        <p style="margin:0 0 14px;font-size:16px;line-height:1.6;color:#4a403b;">
          Gratulujemy świetnego wyniku! W grze <strong>${escapeHtml(game.label)}</strong> zdobyłeś <strong>${input.score} ${game.unit}</strong> i kończysz świąteczny ranking na mocnym <strong>${input.place}. miejscu</strong>. Do podium zabrakło naprawdę niewiele!
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f7f1ea;border:1px solid #eadcc9;border-radius:18px;">
          <tr>
            <td style="padding:22px;">
              <span style="display:inline-block;padding:5px 12px;border-radius:999px;background-color:#203a31;color:#f1c572;font-size:11px;font-weight:900;letter-spacing:1.2px;text-transform:uppercase;">
                Nagroda za miejsca 4-10
              </span>
              <p style="margin:12px 0 6px;font-size:28px;line-height:1.1;font-weight:900;color:#1a1513;">
                +${input.stars} Stars
              </p>
              <p style="margin:0;font-size:14px;line-height:1.55;color:#4a403b;">
                Dziękujemy za udział w zabawie! Punkty trafiły już automatycznie na Twoje konto w Yummy Club - możesz wymienić je na zniżkę przy kolejnym burgerze albo darmowy dodatek.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:6px 30px 28px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td align="center" style="border-radius:999px;background-color:#203a31;">
              <a href="${SITE_URL}/yummy-club?zakladka=gry" style="display:inline-block;padding:15px 32px;font-size:15px;font-weight:800;color:#f1c572;text-decoration:none;border-radius:999px;">
                Sprawdź wynik i swoje Stars
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>`

  const html = emailLayout({
    preheader,
    eyebrow: `Świąteczne gierki · ${game.label}`,
    title,
    accentColor: '#203a31',
    bodyHtml,
  })

  const text = [
    `Świetna gra, ${firstName}!`,
    ``,
    `W świątecznym rankingu gry ${game.label} zajmujesz ${input.place}. miejsce z wynikiem ${input.score} ${game.unit}. Do podium zabrakło niewiele - gratulujemy wejścia do TOP 10!`,
    ``,
    `W podziękowaniu za udział dopisaliśmy do Twojego konta Yummy Club +${input.stars} Stars.`,
    `Sprawdź swój wynik i saldo w Yummy Club: ${SITE_URL}/yummy-club?zakladka=gry`,
    ``,
    `Śledź nasze serwisy, żeby nie przegapić kolejnej gry i walki o podium:`,
    `- Instagram: ${SOCIALS.instagram}`,
    `- Facebook: ${SOCIALS.facebook}`,
    `- TikTok: ${SOCIALS.tiktok}`,
  ].join('\n')

  return { subject, html, text }
}
