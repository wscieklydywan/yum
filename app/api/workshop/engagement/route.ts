import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { authorizeRoles, MANAGER_ROLES } from '@/lib/workshop-auth'

const count = async (query: PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
  const { count: value, error } = await query
  if (error) throw new Error(error.message)
  return value ?? 0
}

export async function GET() {
  const auth = await authorizeRoles(MANAGER_ROLES)
  if ('response' in auth) return auth.response

  const db = createAdminClient()
  const profiles = () => db.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'klient')
  const claims = (key: string) => db.from('christmas_challenge_claims').select('user_id', { count: 'exact', head: true }).eq('key', key)

  try {
    const [members, emailYes, emailNo, pushClubMembers, pushGuests, shares, installs, shareLinks, shareVisits] = await Promise.all([
      count(profiles()),
      count(profiles().eq('email_marketing_consent', true)),
      count(profiles().eq('email_marketing_consent', false)),
      count(db.from('public_push_subscriptions').select('endpoint', { count: 'exact', head: true }).not('user_id', 'is', null)),
      count(db.from('public_push_subscriptions').select('endpoint', { count: 'exact', head: true }).is('user_id', null)),
      count(claims('share')),
      count(claims('install')),
      count(db.from('christmas_share_links').select('user_id', { count: 'exact', head: true })),
      count(db.from('christmas_share_visits').select('id', { count: 'exact', head: true })),
    ])
    return NextResponse.json({
      members,
      email: { yes: emailYes, no: emailNo, unknown: Math.max(0, members - emailYes - emailNo) },
      push: { members: pushClubMembers, public: pushGuests },
      shares,
      shareLinks,
      shareVisits,
      installs,
    })
  } catch (cause) {
    console.error('Engagement stats failed', cause)
    return NextResponse.json({ error: 'Nie udało się wczytać statystyk.' }, { status: 503 })
  }
}
