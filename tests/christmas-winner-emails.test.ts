import { describe, expect, it } from 'vitest'
import { renderChristmasPodiumEmail, renderChristmasRunnerUpEmail } from '../lib/christmas-winner-emails'

describe('christmas winner emails', () => {
  it('renders a personalized podium email without long dashes', () => {
    const email = renderChristmasPodiumEmail({
      recipientName: 'Kamil Kowalski',
      game: 'stack',
      place: 1,
      score: 129,
      prizeTitle: 'Świąteczna uczta dla dwóch',
      prizeItems: [
        { name: 'Baca Boy', quantity: 2, choice: false },
        { name: 'PEPSI', quantity: 2, choice: true },
      ],
      code: 'MIKOLAJ-1A2B',
      expiresAt: '2027-01-26T21:21:57.093Z',
    })

    expect(email.subject).toContain('1. miejsce')
    expect(email.subject).toContain('Świąteczny Burger')
    expect(email.html).toContain('MIKOLAJ-1A2B')
    expect(email.html).toContain('2x Baca boy')
    expect(email.html).toContain('2x Pepsi (smak do wyboru)')
    expect(email.text).toContain('https://www.instagram.com/yummyrybnik/')
    expect(email.subject).not.toMatch(/[—–]/)
    expect(email.html).not.toMatch(/[—–]/)
    expect(email.text).not.toMatch(/[—–]/)
  })

  it('renders a personalized 4-10 runner-up email with stars and socials', () => {
    const email = renderChristmasRunnerUpEmail({
      recipientName: 'Martyna',
      game: 'gift',
      place: 7,
      score: 389,
      stars: 30,
    })

    expect(email.subject).toContain('7. miejsce')
    expect(email.subject).toContain('+30 Stars')
    expect(email.html).toContain('+30 Stars')
    expect(email.html).toContain('389 pkt')
    expect(email.html).toContain('https://www.facebook.com/yummypolska')
    expect(email.html).toContain('https://www.tiktok.com/@yummy.polska')
    expect(email.subject).not.toMatch(/[—–]/)
    expect(email.html).not.toMatch(/[—–]/)
    expect(email.text).not.toMatch(/[—–]/)
  })
})
