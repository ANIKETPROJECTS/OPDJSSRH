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

export function planAppointmentInvoices(services, discountPaise) {
  const categories = ["consultation", "procedure"];
  const grouped = categories.map((category) => ({
    category,
    services: services.filter((service) => (service.category === "consultation" ? "consultation" : "procedure") === category),
  })).filter((group) => group.services.length > 0);
  const grossFor = (category) => grouped.find((group) => group.category === category)?.services.reduce((sum, service) => sum + service.feePaise, 0) ?? 0;
  const discounts = allocateAppointmentDiscount(grossFor("consultation"), grossFor("procedure"), discountPaise);
  return grouped.map((group) => {
    const grossPaise = group.services.reduce((sum, service) => sum + service.feePaise, 0);
    const groupDiscountPaise = discounts[group.category];
    return { ...group, grossPaise, discountPaise: groupDiscountPaise, totalPaise: grossPaise - groupDiscountPaise };
  });
}
