export type TimedPayment = { amountPaise: number; mode: string; paidAt?: Date };

export function paymentsInRange(payments: TimedPayment[], from: string, to: string): TimedPayment[] {
  const first = new Date(`${from}T00:00:00+05:30`).getTime();
  const last = new Date(`${to}T23:59:59.999+05:30`).getTime();
  return payments.filter((payment) => {
    const time = payment.paidAt ? new Date(payment.paidAt).getTime() : NaN;
    return time >= first && time <= last;
  });
}
