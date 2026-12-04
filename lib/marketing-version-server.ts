import 'server-only'
import { NextResponse } from 'next/server'
import type { createAdminClient } from '@/lib/supabase/server'

type Admin = ReturnType<typeof createAdminClient>

/** The browser always asks before reusing a response; an unchanged version answers 304 with no body. */
export const REVALIDATE_CACHE = { 'Cache-Control': 'private, no-cache' }

export const warsawDate = (now = new Date()) => now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' })
export const warsawHour = (now = new Date()) => `${warsawDate(now)}T${now.toLocaleString('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Warsaw' })}`

/** One tiny query: grows whenever any table read by the marketing panel or analytics changes. */
export async function marketingVersion(admin: Admin) {
  const { data, error } = await admin.rpc('marketing_version')
  if (error) throw new Error(error.message)
  return Number(data ?? 0)
}

export const versionEtag = (...parts: (string | number)[]) => `"${parts.join('|')}"`

export function notModified(request: Request, etag: string) {
  const sent = request.headers.get('if-none-match')
  if (!sent || !sent.split(',').some((tag) => tag.trim().replace(/^W\//, '') === etag)) return null
  return new NextResponse(null, { status: 304, headers: { ...REVALIDATE_CACHE, ETag: etag } })
}

export function versionedJson(body: unknown, etag: string) {
  return NextResponse.json(body, { headers: { ...REVALIDATE_CACHE, ETag: etag } })
}
