'use client'

import { useEffect, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const field = document.createElement('textarea')
    field.value = text
    field.setAttribute('readonly', '')
    field.style.position = 'fixed'
    field.style.opacity = '0'
    document.body.appendChild(field)
    field.select()
    const ok = document.execCommand('copy')
    field.remove()
    return ok
  }
}

export function CopyCodeButton({ code, className, iconClassName }: { code: string; className?: string; iconClassName?: string }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const handleCopy = async () => {
    if (!(await copyText(code))) {
      toast.error('Nie udało się skopiować kodu')
      return
    }
    setCopied(true)
    toast.success(`Skopiowano kod ${code}`, { description: 'Wklej go w koszyku przy zamówieniu.' })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }

  const Icon = copied ? Check : Copy
  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? `Skopiowano kod ${code}` : `Skopiuj kod ${code}`}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-mono transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        className,
      )}
    >
      <span>{code}</span>
      <Icon className={cn('size-4 shrink-0', iconClassName)} aria-hidden="true" />
    </button>
  )
}
