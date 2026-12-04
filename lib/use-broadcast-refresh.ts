'use client'

import { useEffect } from 'react'
import { mutate as globalMutate } from 'swr'
import { createClient } from '@/lib/supabase/client'
import { authorizeRealtime, removeChannelsForTopic } from '@/lib/realtime-mode'

type Topic = { subscribers: number; teardown: (() => void) | null }
const topics = new Map<string, Topic>()

// One shared private Broadcast channel per topic; a DB trigger sends a bare "refresh" signal only when data changes.
function startRealtime(topic: string, keys: readonly string[]) {
  const supabase = createClient()
  const revalidate = () => keys.forEach((key) => void globalMutate(key))
  let channel: ReturnType<typeof supabase.channel> | null = null
  let retryTimer: number | undefined
  let stopped = false
  let everSubscribed = false

  const connect = async () => {
    if (stopped) return
    await authorizeRealtime(supabase)
    await removeChannelsForTopic(supabase, topic)
    if (stopped || channel) return
    const next = supabase.channel(topic, { config: { private: true } }).on('broadcast', { event: 'refresh' }, revalidate)
    channel = next.subscribe((status) => {
      if (channel !== next) return
      // Only a reconnect can have missed a signal; the first subscribe follows SWR's initial fetch.
      if (status === 'SUBSCRIBED') {
        if (everSubscribed) revalidate()
        everSubscribed = true
      }
      if ((status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') && !stopped) {
        const failed = channel
        channel = null
        if (failed) void supabase.removeChannel(failed)
        window.clearTimeout(retryTimer)
        retryTimer = window.setTimeout(() => void connect(), 3000)
      }
    })
  }

  void connect()
  window.addEventListener('online', revalidate)
  return () => {
    stopped = true
    window.clearTimeout(retryTimer)
    window.removeEventListener('online', revalidate)
    if (channel) void supabase.removeChannel(channel)
  }
}

/** Revalidates the given SWR keys whenever the private workshop topic signals a change. `keys` must be a stable constant. */
export function useBroadcastRefresh(topic: string, keys: readonly string[], enabled = true) {
  useEffect(() => {
    if (!enabled) return
    const entry = topics.get(topic) ?? { subscribers: 0, teardown: null }
    topics.set(topic, entry)
    entry.subscribers += 1
    if (entry.subscribers === 1) entry.teardown = startRealtime(topic, keys)
    return () => {
      entry.subscribers -= 1
      if (entry.subscribers === 0) {
        entry.teardown?.()
        entry.teardown = null
      }
    }
  }, [topic, keys, enabled])
}
