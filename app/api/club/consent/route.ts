import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'

async function currentUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

export async function GET() {
  const user = await currentUser()
  if (!user) return NextResponse.json({ loggedIn: false, email: null })
  const { data } = await createAdminClient().from('profiles').select('email_marketing_consent').eq('id', user.id).maybeSingle()
  return NextResponse.json({ loggedIn: true, email: data?.email_marketing_consent ?? null })
}

export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return NextResponse.json({ error: 'Zaloguj się ponownie.' }, { status: 401 })
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null
  if (typeof body?.email !== 'boolean') return NextResponse.json({ error: 'Nieprawidłowe dane.' }, { status: 400 })

  const { error } = await createAdminClient()
    .from('profiles')
    .update({ email_marketing_consent: body.email, email_marketing_consent_at: new Date().toISOString() })
    .eq('id', user.id)
  if (error) return NextResponse.json({ error: 'Nie udało się zapisać zgody.' }, { status: 503 })
  return NextResponse.json({ loggedIn: true, email: body.email })
}
