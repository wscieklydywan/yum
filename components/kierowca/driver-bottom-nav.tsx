'use client'

import { useState } from 'react'
import { Bike, LogOut, RotateCw, UserRound } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { WorkshopChatInbox } from '@/components/warsztat/workshop-chat-inbox'
import { DriverChatPushButton, DriverInstallButton } from './driver-app-controls'
import { cn } from '@/lib/utils'

const tabClass = 'relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
const sheetRowClass = 'flex h-12 w-full items-center gap-3 rounded-xl border border-[#e8e1d9] bg-white px-4 text-left text-sm font-semibold text-[#211e1b] hover:bg-[#f5f2ee]'

type Props = { driverName: string; userEmail: string; onEditName: () => void; onSignOut: () => void }

export function DriverBottomNav({ driverName, userEmail, onEditName, onSignOut }: Props) {
  const [accountOpen, setAccountOpen] = useState(false)
  const [reloading, setReloading] = useState(false)

  return (
    <>
      <nav aria-label="Menu kierowcy" className="fixed inset-x-0 bottom-0 z-30 border-t border-[#e8e1d9] bg-[#fffdfa] pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 shadow-[0_-4px_20px_rgba(35,29,24,0.07)]">
        <div className="mx-auto grid max-w-2xl grid-cols-4 gap-1 px-2">
          <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-current="page" className={cn(tabClass, 'text-primary')}>
            <Bike className="size-[19px]" aria-hidden="true" />
            Kursy
          </button>
          <WorkshopChatInbox variant="tab" audience="driver" />
          <button
            type="button"
            disabled={reloading}
            onClick={() => { setReloading(true); window.location.reload() }}
            className={cn(tabClass, 'text-[#80786f] hover:bg-[#f5f2ee] disabled:opacity-60')}
          >
            <RotateCw className={cn('size-[19px]', reloading && 'animate-spin')} aria-hidden="true" />
            Odśwież
          </button>
          <button type="button" onClick={() => setAccountOpen(true)} className={cn(tabClass, accountOpen ? 'text-primary' : 'text-[#80786f] hover:bg-[#f5f2ee]')}>
            <UserRound className="size-[19px]" aria-hidden="true" />
            Konto
          </button>
        </div>
      </nav>

      <Sheet open={accountOpen} onOpenChange={setAccountOpen}>
        <SheetContent side="bottom" className="flex flex-col gap-0 rounded-t-3xl bg-[#faf8f5] p-0 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <SheetHeader className="px-5 pb-3 pt-5 text-left">
            <SheetTitle className="text-lg font-extrabold text-[#211e1b]">{driverName}</SheetTitle>
            <SheetDescription className="truncate text-xs text-[#7a736c]">{userEmail}</SheetDescription>
          </SheetHeader>
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-4 pb-2">
            <button type="button" className={sheetRowClass} onClick={() => { setAccountOpen(false); onEditName() }}>
              <UserRound className="size-4 text-[#706961]" aria-hidden="true" />
              Zmień imię
            </button>
            <DriverChatPushButton className={sheetRowClass} />
            <DriverInstallButton alwaysShow className={sheetRowClass} label="Zainstaluj aplikację" />
            <button type="button" className={cn(sheetRowClass, 'text-destructive')} onClick={onSignOut}>
              <LogOut className="size-4" aria-hidden="true" />
              Wyloguj
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
