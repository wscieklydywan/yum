import 'server-only'
import { withDeliveryVatNames, withVatFloorNames, type FiscalReceipt } from './fiscal-receipt'
import type { createAdminClient } from './supabase/server'

type Admin = ReturnType<typeof createAdminClient>

/**
 * Renames receipt lines POSNET would reject with 2106 because the same name was already printed
 * at a lower rate. A failed lookup never blocks printing; the receipt is sent unchanged.
 */
export async function withPrinterSafeNames(admin: Admin, input: FiscalReceipt): Promise<{ receipt: FiscalReceipt; changed: boolean }> {
  const delivery = withDeliveryVatNames(input)
  const receipt = delivery.receipt
  if (receipt.kind !== 'receipt' || receipt.lines.length === 0) return delivery
  const names = [...new Set(receipt.lines.map((line) => line.name))]
  const { data, error } = await admin.rpc('posnet_vat_floor', { p_names: names })
  if (error || !Array.isArray(data)) {
    console.error('posnet_vat_floor failed', error?.message)
    return delivery
  }
  const floors = new Map<string, number>((data as { name: string; rate: number | string }[]).map((row) => [row.name, Number(row.rate)]))
  const renamed = withVatFloorNames(receipt, floors)
  return { receipt: renamed.receipt, changed: delivery.changed || renamed.changed }
}
