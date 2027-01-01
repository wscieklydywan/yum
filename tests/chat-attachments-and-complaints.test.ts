import { describe, expect, it } from 'vitest'
import { chatImageUrl, chatPreviewText, encodeChatImages, extractChatImages } from '../lib/order-chat'
import { describeCompensation } from '../lib/order-complaints'
import { splitOrderNote } from '../components/warsztat/order-data'

describe('chat image markers and auto-closed complaints', () => {
  const file1 = '550e8400-e29b-41d4-a716-446655440000.webp'
  const file2 = '660e8400-e29b-41d4-a716-446655440001.webp'
  const file3 = '770e8400-e29b-41d4-a716-446655440002.webp'

  it('encodes and extracts single and multi-image markers cleanly', () => {
    const single = encodeChatImages('Brakuje sosu', [file1])
    expect(single).toBe(`Brakuje sosu\n[img:${file1}]`)
    expect(extractChatImages(single)).toEqual({ text: 'Brakuje sosu', imageFiles: [file1] })
    expect(chatPreviewText(single)).toBe('📷 Brakuje sosu')

    const multi = encodeChatImages('Oto zdjęcia', [file1, file2, file3])
    expect(multi).toBe(`Oto zdjęcia\n[img:${file1},${file2},${file3}]`)
    expect(extractChatImages(multi)).toEqual({ text: 'Oto zdjęcia', imageFiles: [file1, file2, file3] })
  })

  it('supports image-only messages with pluralized preview labels', () => {
    const one = encodeChatImages('', [file1])
    expect(chatPreviewText(one)).toBe('📷 Zdjęcie')

    const three = encodeChatImages('', [file1, file2, file3])
    expect(chatPreviewText(three)).toBe('📷 3 zdjęcia')

    const sixFiles = Array.from({ length: 7 }, (_, i) => `550e8400-e29b-41d4-a716-44665544000${i}.webp`)
    const capped = encodeChatImages('', sixFiles)
    expect(extractChatImages(capped).imageFiles).toHaveLength(6)
    expect(chatPreviewText(capped)).toBe('📷 6 zdjęć')
  })

  it('builds private image URLs with optional guest token', () => {
    expect(chatImageUrl('order-1', file1)).toBe(`/api/chat/order-1/image/${file1}`)
    expect(chatImageUrl('order-1', file1, 'order-1.sig')).toBe(`/api/chat/order-1/image/${file1}?t=order-1.sig`)
  })

  it('formats auto-closed 48h complaint status copy', () => {
    expect(describeCompensation('reply', { autoClosed: true })).toBe('Zgłoszenie rozwiązane automatycznie po 48 h')
  })

  it('excludes points payment info from bar/kitchen remarks', () => {
    expect(splitOrderNote('Uwagi: bez cebuli · Płatność Stars: 150 Stars (-15,00 zł) · Kod ABC: -10%')).toEqual({
      remarks: 'bez cebuli',
      perks: ['Kod ABC: -10%'],
      externalNumber: null,
      external: null,
    })
    expect(splitOrderNote('Płatność punktami: 100')).toEqual({
      remarks: '',
      perks: [],
      externalNumber: null,
      external: null,
    })
  })
})
