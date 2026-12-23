'use client'
import { DriverDeliveredDialog } from '@/components/kierowca/driver-delivered-dialog'
import type { KitchenOrder } from '@/components/warsztat/order-data'
const order = { id: '#124', databaseId: 'x', customer: 'Anna Kowalska', type: 'Dostawa', status: 'ready', total: 87.5, preferredPayment: 'cash', items: [], phone: '', eta: '', created: '' } as unknown as KitchenOrder
export default function Page() { return <DriverDeliveredDialog order={order} onClose={() => {}} onConfirm={() => {}} /> }
