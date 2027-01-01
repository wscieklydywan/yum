'use client'

import { useState } from 'react'
import { OrderChatDialog } from '@/components/chat/order-chat'
import { ComplaintStatusCard, ReportProblemButton } from '@/components/complaints/report-problem'
import { canReportProblem, isComplaintActive, type CustomerComplaint } from '@/lib/order-complaints'

type CareOrder = { id: string; number: number | string; status: string; handed_off_at?: string | null; complaint?: CustomerComplaint | null }

/** After delivery: the "something wrong?" entry point, or the compact report status once a report exists. */
export function OrderProblemCare({ order, guest = false, asCustomer = false, unread = 0, onChanged, className }: {
  order: CareOrder
  guest?: boolean
  asCustomer?: boolean
  unread?: number
  onChanged?: () => void
  className?: string
}) {
  const [chatOpen, setChatOpen] = useState(false)
  const [reported, setReported] = useState<CustomerComplaint | null>(null)
  const complaint = order.complaint ?? reported

  if (complaint && isComplaintActive(complaint)) {
    return (
      <div className={className}>
        <ComplaintStatusCard number={order.number} complaint={complaint} unread={unread} onOpenChat={() => setChatOpen(true)} />
        <OrderChatDialog orderId={order.id} open={chatOpen} onOpenChange={(open) => { setChatOpen(open); if (!open) onChanged?.() }} />
      </div>
    )
  }

  if (complaint || !canReportProblem(order)) return null

  return (
    <ReportProblemButton
      orderId={order.id}
      number={order.number}
      guest={guest}
      asCustomer={asCustomer}
      unread={unread}
      className={className}
      onReported={(next) => { setReported(next); onChanged?.() }}
      onChatClosed={onChanged}
    />
  )
}
