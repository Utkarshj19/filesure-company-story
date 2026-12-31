const lakhFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const amount = (lakh: number) => lakhFormat.format(lakh);
export const rupeesLakh = (lakh: number) => `₹${amount(lakh)} lakh`;
export const percent = (value: number | null) => (value === null ? 'n/a' : `${value.toFixed(2)}%`);
export const signedPercent = (value: number | null) =>
  value === null ? 'n/a' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
export const date = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));
