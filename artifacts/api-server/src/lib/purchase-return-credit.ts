/**
 * Allocate the original discounted, tax-inclusive line value across all
 * purchased units, including free units. Cumulative rounding prevents
 * multiple partial returns from exceeding the original line total.
 */
export function purchaseReturnCredit(total: number, units: number, returned: number, previousCredit: number, quantity: number): number {
  if (units <= 0 || quantity <= 0 || returned < 0 || returned + quantity > units) {
    throw new Error("Invalid purchase return quantity.");
  }
  const cumulativeCredit = Math.round(total * (returned + quantity) / units);
  return Math.max(0, Math.min(total - previousCredit, cumulativeCredit - previousCredit));
}
