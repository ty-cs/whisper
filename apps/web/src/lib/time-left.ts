const UNITS = [
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
  ['second', 1],
] as const;

/**
 * Describes the time until `expiresAt` (Unix seconds) in its largest unit,
 * such as "23 hours". Returns null once the time has passed.
 */
export function describeTimeLeft(expiresAt: number): string | null {
  const seconds = expiresAt - Math.floor(Date.now() / 1000);
  if (seconds <= 0) return null;
  const [name, size] = UNITS.find(([, s]) => seconds >= s) ?? UNITS[3];
  const count = Math.floor(seconds / size);
  return `${count} ${name}${count === 1 ? '' : 's'}`;
}
