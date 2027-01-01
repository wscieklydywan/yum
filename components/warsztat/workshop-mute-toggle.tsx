'use client'

import { Volume2, VolumeX } from 'lucide-react'
import { toast } from 'sonner'
import { setWorkshopMuted, useWorkshopMuted } from '@/lib/workshop-mute'
import { unlockNotificationSound } from '@/lib/notification-sound'
import { cn } from '@/lib/utils'

/** Global "Mute" for the workshop on this device: silences every chime, alarm, vibration and notification sound. */
export function WorkshopMuteToggle() {
  const muted = useWorkshopMuted()

  const toggle = () => {
    const next = !muted
    setWorkshopMuted(next)
    if (!next) unlockNotificationSound()
    toast[next ? 'warning' : 'success'](next ? 'Wyciszono powiadomienia' : 'Dźwięk powiadomień włączony', {
      description: next ? 'Na tym urządzeniu nie zagra żaden dźwięk: zamówienia, alarmy i wiadomości przychodzą po cichu.' : undefined,
    })
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={muted}
      aria-label={muted ? 'Włącz dźwięk powiadomień' : 'Wycisz wszystkie powiadomienia'}
      title={muted ? 'Wyciszone – stuknij, aby włączyć dźwięk' : 'Wycisz wszystkie powiadomienia'}
      className={cn(
        'grid size-9 place-items-center rounded-xl border transition-colors active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        muted ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'border-[#e8e3dd] bg-white text-[#36312d] hover:bg-[#f7f3ef]',
      )}
    >
      {muted ? <VolumeX className="size-[17px]" aria-hidden="true" /> : <Volume2 className="size-[17px]" aria-hidden="true" />}
    </button>
  )
}
