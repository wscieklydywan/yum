'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Bike, Loader2 } from 'lucide-react'
import { saveDriverName } from '@/app/kierowca/actions'
import { DRIVER_NAME_MAX } from '@/lib/driver-profile'
import { Logo } from '@/components/yummy/logo'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

type FormProps = { initialName?: string; submitLabel: string; onSaved?: (name: string) => void }

function NameForm({ initialName = '', submitLabel, onSaved }: FormProps) {
  const router = useRouter()
  const [name, setName] = useState(initialName)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function submit(event: React.FormEvent) {
    event.preventDefault()
    startTransition(async () => {
      const result = await saveDriverName(name)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setError(null)
      toast.success(`Zapisano: ${result.name}`)
      onSaved?.(result.name)
      router.refresh()
    })
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor="driver-name" className="text-sm font-semibold text-[#211e1b]">Twoje imię</label>
      <input
        id="driver-name"
        autoFocus
        autoComplete="given-name"
        enterKeyHint="done"
        maxLength={DRIVER_NAME_MAX}
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'driver-name-error' : 'driver-name-hint'}
        placeholder="np. Kuba"
        className="h-14 rounded-2xl border border-[#ddd5cc] bg-white px-4 text-lg font-semibold text-[#211e1b] outline-none placeholder:font-normal placeholder:text-[#b3aaa0] focus:border-[#211e1b] focus:ring-2 focus:ring-[#211e1b]/15"
      />
      {error
        ? <p id="driver-name-error" role="alert" className="text-sm font-medium text-red-700">{error}</p>
        : <p id="driver-name-hint" className="text-sm text-[#706961]">Bar zobaczy je przy zamówieniach, które wieziesz.</p>}
      <button type="submit" disabled={pending || name.trim().length < 2}
        className="mt-1 flex h-14 items-center justify-center gap-2 rounded-2xl bg-[#211e1b] text-base font-bold text-white disabled:opacity-50">
        {pending && <Loader2 className="size-5 animate-spin" aria-hidden="true" />}
        {submitLabel}
      </button>
    </form>
  )
}

/** Shown instead of the board until the driver sets a name – the bar needs to know who is on the road. */
export function DriverNameSetup() {
  return (
    <main className="flex min-h-dvh flex-col bg-[#f6f3ef] px-5 py-8 text-[#211e1b]">
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8">
        <div className="flex flex-col items-start gap-4">
          <Logo className="h-8 w-auto" />
          <span className="grid size-12 place-items-center rounded-2xl bg-sky-600 text-white">
            <Bike className="size-6" aria-hidden="true" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-black text-balance">Jak masz na imię?</h1>
            <p className="text-pretty text-[#706961]">Zanim zaczniesz rozwozić, podaj imię. Zmienisz je później w ustawieniach.</p>
          </div>
        </div>
        <NameForm submitLabel="Zaczynam" />
      </div>
    </main>
  )
}

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void; currentName: string }

export function DriverSettingsDialog({ open, onOpenChange, currentName }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Ustawienia kierowcy</DialogTitle>
          <DialogDescription>Imię widoczne dla baru przy zamówieniach w trasie.</DialogDescription>
        </DialogHeader>
        {open && <NameForm initialName={currentName} submitLabel="Zapisz" onSaved={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}
