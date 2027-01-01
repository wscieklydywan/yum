import { afterEach, describe, expect, it, vi } from 'vitest'
import { sumCampaignClicks } from '../lib/analytics'
import { captureUtm, trackCampaignClick } from '../lib/utm'

function mockBrowser(search = '') {
  const store = new Map<string, string>()
  const localStorageMock = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value) },
    removeItem: (key: string) => { store.delete(key) },
  }
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }))
  vi.stubGlobal('window', { location: { search } })
  vi.stubGlobal('localStorage', localStorageMock)
  vi.stubGlobal('fetch', fetchMock)
  return { store, fetchMock }
}

describe('campaign click tracking', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sums daily clicks strictly inside inclusive [fromDay, toDay] range', () => {
    const totals = sumCampaignClicks(
      [
        { campaign_id: 'c1', clicked_on: '2026-12-01', clicks: 5 },
        { campaign_id: 'c1', clicked_on: '2026-12-10', clicks: 7 },
        { campaign_id: 'c1', clicked_on: '2026-12-16', clicks: 3 },
        { campaign_id: 'c1', clicked_on: '2026-12-17', clicks: 9 },
        { campaign_id: 'c2', clicked_on: '2026-12-15', clicks: 4 },
      ],
      '2026-12-10',
      '2026-12-16',
    )
    expect(totals.get('c1')).toBe(10)
    expect(totals.get('c2')).toBe(4)
  })

  it('deduplicates clicks per campaign per day and normalizes campaign slug', () => {
    const { fetchMock } = mockBrowser()
    trackCampaignClick('Camp_Alpha-1')
    trackCampaignClick('camp_alpha-1')
    trackCampaignClick('invalid slug!')
    trackCampaignClick('')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/campaigns/click',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ campaign: 'camp_alpha-1' }),
      }),
    )
  })

  it('captureUtm stores UTM and records click once for utm_campaign visits', () => {
    const { store, fetchMock } = mockBrowser('?utm_source=google&utm_medium=cpc&utm_campaign=Test_Campaign_Two')
    captureUtm()
    captureUtm()

    expect(JSON.parse(store.get('yummy_utm') ?? '{}')).toMatchObject({
      source: 'google',
      medium: 'cpc',
      campaign: 'Test_Campaign_Two',
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/campaigns/click',
      expect.objectContaining({
        body: JSON.stringify({ campaign: 'test_campaign_two' }),
      }),
    )
  })
})
