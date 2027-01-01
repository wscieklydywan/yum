const CUSTOMER_PAYMENT_LABELS: Record<string, string> = {
  cash: 'Gotówka',
  card: 'Karta',
  transfer: 'Przelew / BLIK',
  online: 'Online',
}

/** Settled payment if known, otherwise what the customer chose at checkout. */
export function customerPaymentLabel(order: { payment_method: string | null; preferred_payment: 'cash' | 'card' | null }) {
  if (order.payment_method) return CUSTOMER_PAYMENT_LABELS[order.payment_method] ?? order.payment_method
  return order.preferred_payment ? `${CUSTOMER_PAYMENT_LABELS[order.preferred_payment]} przy odbiorze` : null
}
