'use client'

import { useState } from 'react'
import { Bike, ChevronRight, LogOut, RotateCw, UserRound, X } from 'lucide-react'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { WorkshopChatInbox } from '@/components/warsztat/workshop-chat-inbox'
import { DriverChatPushButton, DriverInstallButton } from './driver-app-controls'
import { cn } from '@/lib/utils'

const tabClass = 'relative flex h-12 flex-col items-center justify-center gap-1 rounded-xl text-[10.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900/20'
const rowClass = 'flex h-12 w-full items-center gap-3 px-4 text-left text-sm text-zinc-800 hover:bg-zinc-50'

type Props = {
  driverName: string
  userEmail: string
  accountOpen: boolean
  onAccountOpenChange: (open: boolean) => void
  onEditName: () => void
  onSignOut: () => void
}

export function DriverBottomNav({ driverName, userEmail, accountOpen, onAccountOpenChange, onEditName, onSignOut }: Props) {
  const [reloading, setReloading] = useState(false)

  return (
    <>
      <nav aria-label="Menu kierowcy" className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/70 bg-white/90 pb-[max(env(safe-area-inset-bottom),0.4rem)] pt-1.5 backdrop-blur-xl">
        <div className="mx-auto grid max-w-xl grid-cols-4 px-2">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-current="page"
            className={cn(tabClass, 'font-medium text-zinc-900')}
          >
            <Bike className="size-[20px]" strokeWidth={2.2} aria-hidden="true" />
            Kursy
          </button>

          <WorkshopChatInbox
            variant="tab"
            audience="driver"
            className="h-12 min-h-0 gap-1 rounded-xl text-[10.5px] font-normal text-zinc-400 hover:bg-transparent hover:text-zinc-700 [&>svg]:size-[20px]"
          />

          <button
            type="button"
            disabled={reloading}
            onClick={() => { setReloading(true); window.location.reload() }}
            className={cn(tabClass, 'text-zinc-400 hover:text-zinc-700 disabled:opacity-60')}
          >
            <RotateCw className={cn('size-[20px]', reloading && 'animate-spin')} strokeWidth={1.8} aria-hidden="true" />
            Odśwież
          </button>

          <button
            type="button"
            onClick={() => onAccountOpenChange(true)}
            className={cn(tabClass, accountOpen ? 'font-medium text-zinc-900' : 'text-zinc-400 hover:text-zinc-700')}
          >
            <UserRound className="size-[20px]" strokeWidth={accountOpen ? 2.2 : 1.8} aria-hidden="true" />
            Konto
          </button>
        </div>
      </nav>

      <Sheet open={accountOpen} onOpenChange={onAccountOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="mx-auto flex max-h-[92dvh] w-full max-w-md flex-col gap-0 overflow-hidden rounded-t-[22px] border-t border-zinc-200/80 bg-white p-0 shadow-2xl sm:bottom-6 sm:rounded-[22px] sm:border"
        >
          <div className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-zinc-200 sm:hidden" />
          <SheetHeader className="flex-row items-center gap-3 px-5 pb-4 pt-4 text-left">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-zinc-900 text-[15px] font-medium text-white">
              {driverName.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[15px] font-semibold text-zinc-900">{driverName}</SheetTitle>
              <SheetDescription className="truncate text-xs text-zinc-500">{userEmail}</SheetDescription>
            </div>
            <button
              type="button"
              onClick={() => onAccountOpenChange(false)}
              aria-label="Zamknij"
              className="-mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </SheetHeader>

          <div className="flex flex-col gap-3 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <div className="overflow-hidden rounded-2xl border border-zinc-200/80 [&>*+*]:border-t [&>*+*]:border-zinc-100">
              <button
                type="button"
                className={rowClass}
                onClick={() => { onAccountOpenChange(false); onEditName() }}
              >
                <UserRound className="size-4 text-zinc-400" aria-hidden="true" />
                Zmień imię
                <ChevronRight className="ml-auto size-4 text-zinc-300" aria-hidden="true" />
              </button>
              <DriverChatPushButton className={cn(rowClass, 'font-normal [&>svg]:text-zinc-400')} />
              <DriverInstallButton alwaysShow className={cn(rowClass, 'font-normal [&>svg]:text-zinc-400')} label="Zainstaluj aplikację" />
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-zinc-200/80 text-sm font-medium text-red-600 transition hover:bg-red-50 active:scale-[0.98]"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Wyloguj
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
