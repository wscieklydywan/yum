'use client'

import { Suspense, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { captureUtm } from '@/lib/utm'

function Capture() {
  const params = useSearchParams()
  useEffect(() => {
    captureUtm()
  }, [params])
  return null
}

/** Re-runs on every in-app navigation too, so a campaign link opened without a full page load is still remembered. */
export function UtmCapture() {
  return (
    <Suspense fallback={null}>
      <Capture />
    </Suspense>
  )
}
