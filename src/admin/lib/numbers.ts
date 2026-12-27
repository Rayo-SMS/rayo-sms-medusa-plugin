/** Whether it is a mobile number with `+` and the country code. The store checks the same. */
export function isFullNumber(number: string): boolean {
  return /^\+[1-9][\d\s().\-/]{6,}$/.test(number.trim());
}
