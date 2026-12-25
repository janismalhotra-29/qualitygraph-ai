const exact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** ₹1,232 */
export const rupees = (amount: number) => exact.format(amount);

/** ₹18.9 lakh, for headings where the exact amount is noise. */
export function roughRupees(amount: number): string {
  if (amount >= 1e7) return `₹${trim(amount / 1e7)} crore`;
  if (amount >= 1e5) return `₹${trim(amount / 1e5)} lakh`;
  return exact.format(amount);
}

const trim = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
