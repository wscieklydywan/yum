import type { KitchenOrder } from './order-data'

const KEY = 'workshop-board-snapshot'
// Only a short gap is bridged: older boards would show long-finished orders until the first sync replaces them.
const MAX_AGE_MS = 30 * 60_000

type Snapshot = { userId: string; savedAt: number; orders: KitchenOrder[] }

/** Last board seen on this device, so a page the phone discarded in the background comes back filled, not empty. */
export function readBoardSnapshot(userId: string): KitchenOrder[] | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const snapshot = JSON.parse(raw) as Snapshot
    if (snapshot.userId !== userId || Date.now() - snapshot.savedAt > MAX_AGE_MS || !Array.isArray(snapshot.orders)) return null
    return snapshot.orders
  } catch {
    return null
  }
}

export function saveBoardSnapshot(userId: string, orders: KitchenOrder[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ userId, savedAt: Date.now(), orders } satisfies Snapshot))
  } catch {
    // Storage full or blocked: the board still loads live, just without the instant restore.
  }
}

export function clearBoardSnapshot() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}
