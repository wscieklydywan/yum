'use server'

import { revalidatePath } from 'next/cache'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { DRIVER_ROLES, normalizeDriverName } from '@/lib/driver-profile'

export type DriverNameResult = { ok: true; name: string } | { ok: false; error: string }

export async function saveDriverName(rawName: string): Promise<DriverNameResult> {
  const name = normalizeDriverName(rawName)
  if (name.length < 2) return { ok: false, error: 'Wpisz imię (min. 2 znaki).' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'Zaloguj się ponownie.' }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle()
  if (!profile?.role || !(DRIVER_ROLES as readonly string[]).includes(profile.role)) return { ok: false, error: 'Brak uprawnień.' }

  const { error } = await createAdminClient().from('profiles').update({ full_name: name }).eq('id', user.id)
  if (error) return { ok: false, error: 'Nie udało się zapisać imienia. Spróbuj ponownie.' }

  revalidatePath('/kierowca')
  return { ok: true, name }
}
