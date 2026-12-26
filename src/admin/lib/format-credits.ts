const CREDITS_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });

export function formatCredits(credits: number): string {
  return `${CREDITS_FORMAT.format(credits)} ${credits === 1 ? "credit" : "credits"}`;
}
