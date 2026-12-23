'use client'

import { useEffect, type RefObject } from 'react'

/** Expands a textarea smoothly with its content up to `maxHeightPx`, enabling scroll only above the cap. */
export function resizeAutoTextarea(element: HTMLTextAreaElement | null, maxHeightPx: number) {
  if (!element) return
  element.style.height = 'auto'
  const full = element.scrollHeight
  if (full > maxHeightPx) {
    element.style.height = `${maxHeightPx}px`
    element.style.overflowY = 'auto'
  } else {
    element.style.height = `${full}px`
    element.style.overflowY = 'hidden'
  }
}

export function useAutoResizeTextarea(ref: RefObject<HTMLTextAreaElement | null>, value: string, maxHeightPx = 144) {
  useEffect(() => {
    resizeAutoTextarea(ref.current, maxHeightPx)
  }, [ref, value, maxHeightPx])
}
