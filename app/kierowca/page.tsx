import type { Metadata, Viewport } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { WorkshopSignIn } from '@/components/warsztat/workshop-access'
import { WorkshopInstallGuard } from '@/components/warsztat/workshop-pwa-controls'
import { DriverBoard } from '@/components/kierowca/driver-board'
import { StaffShellMarker } from '@/components/warsztat/staff-shell'
import { DriverNameSetup } from '@/components/kierowca/driver-name-form'
import { DRIVER_ROLES, normalizeDriverName } from '@/lib/driver-profile'

export const metadata: Metadata = {
  title: 'Kierowca – Yummy',
  description: 'Dowozy Yummy: zamówienia gotowe do wyjazdu i w trasie.',
  robots: { index: false, follow: false, nocache: true },
  manifest: '/kierowca/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Kierowca', statusBarStyle: 'default' },
}

export const viewport: Viewport = { themeColor: '#f6f3ef', width: 'device-width', initialScale: 1 }

const driverRoles: readonly string[] = DRIVER_ROLES

export default async function DriverPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return <><WorkshopInstallGuard /><WorkshopSignIn redirectTo="/kierowca" /></>

  const { data: profile } = await supabase.from('profiles').select('role, full_name').eq('id', user.id).maybeSingle()
  const role = profile?.role ?? 'klient'
  if (!driverRoles.includes(role)) redirect('/')

  const driverName = normalizeDriverName(profile?.full_name)
  if (driverName.length < 2) return <><WorkshopInstallGuard /><DriverNameSetup /></>

  return <><StaffShellMarker /><DriverBoard userId={user.id} userEmail={user.email ?? ''} role={role} driverName={driverName} /></>
}
