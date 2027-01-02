export const MAX_OPENS = 10_000;

export const UNITS = {
  m: { label: 'min', name: 'minute', minutes: 1 },
  h: { label: 'hours', name: 'hour', minutes: 60 },
  d: { label: 'days', name: 'day', minutes: 24 * 60 },
};
export type Unit = keyof typeof UNITS;

// The server accepts from 5 minutes to 30 days.
const MIN_MINUTES = 5;
const MAX_MINUTES = 30 * 24 * 60;

/** Names a number of opens, where 0 means no limit. */
export function nameOpens(opens: number): string {
  if (opens === 0) return 'No limit';
  return opens === 1 ? 'Once' : `${opens.toLocaleString('en')} times`;
}

/** Names an expiry such as "24h". */
export function nameExpiry(expiry: string): string {
  const amount = Number.parseInt(expiry, 10);
  const { name } = UNITS[expiry.slice(-1) as Unit];
  return `${amount.toLocaleString('en')} ${name}${amount === 1 ? '' : 's'}`;
}

export function isValidOpens(amount: string): boolean {
  return Number(amount) >= 1 && Number(amount) <= MAX_OPENS;
}

export function isValidExpiry(amount: string, unit: Unit): boolean {
  const minutes = Number(amount) * UNITS[unit].minutes;
  return minutes >= MIN_MINUTES && minutes <= MAX_MINUTES;
}
