'use client'

import { useEffect } from 'react'
import { mutate as globalMutate, type Arguments } from 'swr'
import { createClient } from '@/lib/supabase/client'
import { authorizeRealtime, releaseIdleSocket, removeChannelsForTopic } from '@/lib/realtime-mode'

type Topic = { keySets: Set<readonly Arguments[]>; teardown: (() => void) | null }
const topics = new Map<string, Topic>()

const HIDDEN_DISCONNECT_MS = 30_000

// One shared private Broadcast channel per topic; a DB trigger sends a bare "refresh" signal only when data changes.
// Several components may share a topic with different SWR keys; every subscriber's keys are revalidated.
function startRealtime(topic: string, entry: Topic) {
  const supabase = createClient()
  const revalidate = () => entry.keySets.forEach((keys) => keys.forEach((key) => void globalMutate(key)))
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
    const closing = channel
    channel = null
    if (closing) void supabase.removeChannel(closing).then(() => releaseIdleSocket(supabase))
  }
}

/**
 * Customer-facing variant: the socket lives only while the tab is visible, so a phone left with the page in
 * the background does not hold one of the plan's concurrent Realtime connections. On return, one refetch.
 */
function startVisibleRealtime(topic: string, entry: Topic) {
  let stop: (() => void) | null = document.visibilityState === 'visible' ? startRealtime(topic, entry) : null
  let hideTimer: number | undefined
  const onVisibilityChange = () => {
    window.clearTimeout(hideTimer)
    if (document.visibilityState === 'hidden') {
      hideTimer = window.setTimeout(() => {
        stop?.()
        stop = null
      }, HIDDEN_DISCONNECT_MS)
    } else if (!stop) {
      stop = startRealtime(topic, entry)
      entry.keySets.forEach((keys) => keys.forEach((key) => void globalMutate(key)))
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  return () => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.clearTimeout(hideTimer)
    stop?.()
  }
}

/**
 * Revalidates the given SWR keys whenever the private topic signals a change. `keys` must be a stable constant.
 * `pauseWhenHidden` is for customer screens; bar tablets keep listening in the background.
 */
export function useBroadcastRefresh(topic: string, keys: readonly Arguments[], enabled = true, pauseWhenHidden = false) {
  useEffect(() => {
    if (!enabled) return
    const entry = topics.get(topic) ?? { keySets: new Set(), teardown: null }
    topics.set(topic, entry)
    entry.keySets.add(keys)
    if (!entry.teardown) entry.teardown = pauseWhenHidden ? startVisibleRealtime(topic, entry) : startRealtime(topic, entry)
    return () => {
      entry.keySets.delete(keys)
      if (entry.keySets.size === 0) {
        entry.teardown?.()
        entry.teardown = null
      }
    }
  }, [topic, keys, enabled, pauseWhenHidden])
}
