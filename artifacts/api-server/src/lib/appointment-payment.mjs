export function allocateAppointmentDiscount(consultationPaise, procedurePaise, discountPaise) {
  const amounts = [consultationPaise, procedurePaise, discountPaise];
  if (amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) {
    throw new Error("Amounts must be non-negative whole paise.");
  }
  const gross = consultationPaise + procedurePaise;
  if (!Number.isSafeInteger(gross) || discountPaise > gross) {
    throw new Error("Discount cannot exceed the service total.");
  }
  if (gross === 0) return { consultation: 0, procedure: 0 };
  const consultation = procedurePaise === 0
    ? discountPaise
    : Math.floor(discountPaise * (consultationPaise / gross));
  return { consultation, procedure: discountPaise - consultation };
}
